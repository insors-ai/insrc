/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Unknown-model check — the sc4 contract (Epic ce99b72065d03b1b, Story s4).
 *
 * models.check runs a Claude or Codex model the definitions do not list through
 * the family's own installed CLI (never a provider web API) and reports, for each
 * effort level the user claims, a verdict with the CLI's evidence:
 *   - Codex: `codex debug models` is the authority for a model's levels (a run
 *     at an unlisted level still succeeds, so a run proves nothing about it);
 *     one `codex exec` run decides whether the model runs.
 *   - Claude: no CLI output shows whether a model supports a level, so a level
 *     `claude --help` lists is only 'recognised-unconfirmed' (the user's approval
 *     admits it); one `claude --print` run decides whether the model runs, and
 *     its modelUsage gives the input limit.
 *
 * Every CLI call goes through one module-level chain, so at most one CLI child
 * of any check runs daemon-wide. Nothing is written: the result waits in a
 * bounded in-memory table until models.approve / models.reject decide it.
 *
 * A decision appends an ApprovedProfile to the approved-model store (the only
 * writer of PATHS.approvedModels): the whole document is written to
 * `<store>.tmp` and renamed over the store, and the decision is acknowledged
 * only after the rename. A store that is not a { version: 1, profiles[] }
 * document is never overwritten. The registry reads the store per thread, so
 * a decision applies at the next daemon restart.
 */

import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { getLogger } from '../shared/logger.js';
import { PATHS } from '../shared/paths.js';
import { runInProcessGroup, type ProcessGroupOpts, type ProcessGroupResult } from '../shared/process-group.js';
import type { CliFamilyId, EffortLevel, InputLimit } from './model-catalog.js';
import { getModelRegistry, profileProblem, type ApprovedProfile, type ModelRegistry } from './model-registry.js';

const log = getLogger('daemon:model-check');

export type EffortVerdict = 'accepted' | 'rejected' | 'recognised-unconfirmed';

export interface EffortCheck {
	readonly effort:   EffortLevel;
	readonly verdict:  EffortVerdict;
	readonly evidence: string;
}

export interface ModelCheckResult {
	readonly checkId:     string;
	readonly family:      CliFamilyId;
	readonly modelId:     string;
	readonly runs:        boolean;
	readonly inputLimit?: InputLimit | undefined;
	readonly efforts:     readonly EffortCheck[];
	/** The CLI could not be reached, refused the model, or gave unreadable output. */
	readonly error?:      string | undefined;
}

export type DecisionResult =
	| { readonly ok: true; readonly restartRequired: true }
	| { readonly ok: false; readonly reason: 'unknown-check' | 'model-did-not-run' | 'invalid-efforts' | 'write-failed'; readonly detail: string };

export interface InvalidParams { readonly error: string; readonly recoverable: false }

type CliKind = 'claude' | 'codex' | 'vibe';
type Run = (command: string, args: readonly string[], opts: ProcessGroupOpts) => Promise<ProcessGroupResult>;

/** Test seams; production uses the defaults. */
export interface ModelCheckDeps {
	readonly run?:       Run | undefined;
	/** Binary per CLI kind (default: the kind's name on PATH). */
	readonly bins?:      Partial<Record<CliKind, string>> | undefined;
	/** Per-call limit (default 120 s). */
	readonly timeoutMs?: number | undefined;
	/** Working directory of every call (default: the OS temp directory). */
	readonly cwd?:       string | undefined;
	readonly registry?:  ModelRegistry | undefined;
	/** The approved-model store (default: PATHS.approvedModels). */
	readonly storePath?: string | undefined;
	/** Replaces the store with the written temp file (default: renameSync). */
	readonly rename?:    ((from: string, to: string) => void) | undefined;
}

/** The fixed prompt a check's run sends on stdin. */
export const PROBE_PROMPT = 'Reply with the single word OK.';

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_PENDING = 32;

// ── one CLI call at a time, daemon-wide ─────────────────────────────────────

let chain: Promise<unknown> = Promise.resolve();

function serial<T>(fn: () => Promise<T>): Promise<T> {
	const next = chain.then(fn);
	chain = next.catch(() => undefined);
	return next;
}

// ── pending checks ──────────────────────────────────────────────────────────

interface PendingCheck { readonly result: ModelCheckResult; readonly cliVersion: string }

const pending = new Map<string, PendingCheck>();

function remember(result: ModelCheckResult, cliVersion: string): void {
	pending.set(result.checkId, { result, cliVersion });
	while (pending.size > MAX_PENDING) {
		const oldest = pending.keys().next().value;
		if (oldest === undefined) break;
		pending.delete(oldest);
	}
}

/** Drop every pending check. Tests only. */
export function _resetModelChecksForTests(): void { pending.clear(); }

// ── calls and their classification ──────────────────────────────────────────

interface Context {
	readonly kind:      CliKind;
	readonly bin:       string;
	readonly run:       Run;
	readonly timeoutMs: number;
	readonly cwd:       string;
	readonly family:    CliFamilyId;
	readonly modelId:   string;
}

/** `deadline`, when given, bounds this call's OWN subprocess timeout to
 *  whatever remains of a shared budget by the time this call actually
 *  starts running -- not when it was merely enqueued behind this module's
 *  one-at-a-time serialization. A budget already exhausted by the time the
 *  serial slot is acquired never spawns at all. */
async function call(ctx: Context, args: readonly string[], stdin?: string, env?: NodeJS.ProcessEnv, deadline?: number): Promise<ProcessGroupResult> {
	const r = await serial(() => {
		if (deadline === undefined) return ctx.run(ctx.bin, args, { timeoutMs: ctx.timeoutMs, cwd: ctx.cwd, ...(stdin !== undefined ? { stdin } : {}), ...(env !== undefined ? { env } : {}) });
		const remainingMs = deadline - Date.now();
		if (remainingMs <= 0) return Promise.resolve({ stdout: '', stderr: '', exitCode: -1, timedOut: true, durationMs: 0, spawnError: 'the shared check deadline was exhausted while this call was still queued behind this module\'s one-at-a-time serialization, before it could even be spawned' });
		return ctx.run(ctx.bin, args, { timeoutMs: Math.min(ctx.timeoutMs, remainingMs), cwd: ctx.cwd, ...(stdin !== undefined ? { stdin } : {}), ...(env !== undefined ? { env } : {}) });
	});
	log.info({ family: ctx.family, modelId: ctx.modelId, cli: ctx.kind, args, exitCode: r.exitCode, timedOut: r.timedOut, spawnError: r.spawnError, durationMs: r.durationMs }, 'model check: CLI call');
	return r;
}

/** Why the CLI could not be reached, or undefined when the call ran. */
function unreachable(ctx: Context, r: ProcessGroupResult): string | undefined {
	if (r.spawnError !== undefined) return `the ${ctx.kind} CLI could not be reached: ${r.spawnError}`;
	if (r.timedOut) return `the ${ctx.kind} CLI could not be reached: timed out after ${Math.round(ctx.timeoutMs / 1000)} s`;
	return undefined;
}

function unreadable(ctx: Context, r: ProcessGroupResult): string {
	const out = (r.stdout.trim().length > 0 ? r.stdout : r.stderr).trim().slice(0, 500);
	return `the ${ctx.kind} CLI gave unreadable output: exit ${r.exitCode}: ${out}`;
}

function parseJson(text: string): unknown {
	try { return JSON.parse(text); } catch { return undefined; }
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}

// ── the Codex procedure ─────────────────────────────────────────────────────

interface Procedure {
	readonly cliVersion: string;
	readonly runs:       boolean;
	readonly efforts:    readonly EffortCheck[];
	readonly inputLimit?: InputLimit | undefined;
	readonly error?:     string | undefined;
}

/** The supported levels `codex debug models` lists for the model; undefined when the list is unreadable, null when it lacks the model. */
function codexLevels(r: ProcessGroupResult, modelId: string): string[] | null | undefined {
	if (r.exitCode !== 0) return undefined;
	const doc = parseJson(r.stdout);
	if (!isRecord(doc) || !Array.isArray(doc['models'])) return undefined;
	const entry = (doc['models'] as unknown[]).find(m => isRecord(m) && m['slug'] === modelId);
	if (!isRecord(entry)) return null;
	const levels = entry['supported_reasoning_levels'];
	if (!Array.isArray(levels)) return [];
	return levels.flatMap(l => (isRecord(l) && typeof l['effort'] === 'string' ? [l['effort']] : []));
}

/** The message of a refusal event in a `codex exec --json` stream, or undefined. */
function codexRefusal(events: readonly Record<string, unknown>[]): string | undefined {
	const e = events.find(x => x['type'] === 'error' || x['type'] === 'turn.failed');
	if (e === undefined) return undefined;
	const nested = isRecord(e['error']) ? e['error']['message'] : undefined;
	const message = typeof e['message'] === 'string' ? e['message'] : typeof nested === 'string' ? nested : JSON.stringify(e);
	return message;
}

/** The steps every procedure starts with: `--version`, then the call that
 *  discovers the effort levels. Either one failing to reach the CLI ends the
 *  check with every claimed level not checked. */
async function preflight(ctx: Context, claimed: readonly EffortLevel[], discoveryArgs: readonly string[]):
	Promise<{ readonly cliVersion: string; readonly discovery: ProcessGroupResult } | { readonly failed: Procedure }> {
	const notChecked = (cliVersion: string, error: string): { readonly failed: Procedure } => ({
		failed: { cliVersion, runs: false, efforts: claimed.map(effort => ({ effort, verdict: 'rejected', evidence: 'not checked: the CLI could not be reached' })), error },
	});
	const version = await call(ctx, ['--version']);
	const down = unreachable(ctx, version);
	if (down !== undefined) return notChecked('', down);
	const cliVersion = version.exitCode === 0 ? version.stdout.trim() : '';
	const discovery = await call(ctx, discoveryArgs);
	const discoveryDown = unreachable(ctx, discovery);
	return discoveryDown !== undefined ? notChecked(cliVersion, discoveryDown) : { cliVersion, discovery };
}

async function checkCodex(ctx: Context, claimed: readonly EffortLevel[]): Promise<Procedure> {
	const pre = await preflight(ctx, claimed, ['debug', 'models']);
	if ('failed' in pre) return pre.failed;
	const { cliVersion, discovery: list } = pre;
	const levels = codexLevels(list, ctx.modelId);
	const efforts: EffortCheck[] = claimed.map(effort => {
		if (levels === undefined) return { effort, verdict: 'rejected', evidence: "the CLI's model list could not be read" };
		if (levels === null) return { effort, verdict: 'rejected', evidence: `the CLI's model list does not include ${ctx.modelId}` };
		const listed = `\`codex debug models\` lists ${ctx.modelId} with levels: ${levels.length > 0 ? levels.join(', ') : '(none)'}`;
		return levels.includes(effort) ? { effort, verdict: 'accepted', evidence: listed } : { effort, verdict: 'rejected', evidence: listed };
	});

	const run = await call(ctx, ['exec', '--json', '--skip-git-repo-check', '--sandbox', 'read-only', '-C', ctx.cwd, '-m', ctx.modelId], PROBE_PROMPT);
	const runDown = unreachable(ctx, run);
	if (runDown !== undefined) return { cliVersion, runs: false, efforts, error: runDown };
	// codex exec --json writes only JSON event lines to stdout (its notices go to
	// stderr), so a line that is not a JSON object makes the run unreadable.
	const lines = run.stdout.split('\n').map(l => l.trim()).filter(l => l.length > 0);
	const events = lines.flatMap(line => { const v = parseJson(line); return isRecord(v) ? [v] : []; });
	const refusal = codexRefusal(events);
	if (refusal !== undefined) return { cliVersion, runs: false, efforts, error: `the ${ctx.kind} CLI refused the model: ${refusal}` };
	if (run.exitCode !== 0 || events.length !== lines.length || !events.some(e => e['type'] === 'turn.completed')) return { cliVersion, runs: false, efforts, error: unreadable(ctx, run) };
	return { cliVersion, runs: true, efforts };
}

// ── the Claude procedure ────────────────────────────────────────────────────

/** The --effort values `claude --help` lists, or undefined when they cannot be read.
 *  The parenthesised list may wrap onto the description's next line, but not
 *  past the start of the next option. */
function claudeEffortNames(r: ProcessGroupResult): string[] | undefined {
	if (r.exitCode !== 0) return undefined;
	const m = /--effort\b([^(]*)\(([^)]*)\)/.exec(r.stdout);
	if (m === null || /\n\s*-/.test(m[1] ?? '')) return undefined;
	const names = (m[2] ?? '').split(',').map(x => x.trim()).filter(x => x.length > 0);
	return names.length > 0 ? names : undefined;
}

/** The JSON envelopes of a `claude --print --output-format json` run: the whole
 *  stdout, else every line that is a JSON object (a notice line may precede the
 *  envelope). More than one envelope is ambiguous output. */
function claudeEnvelopes(stdout: string): Record<string, unknown>[] {
	const whole = parseJson(stdout.trim());
	if (isRecord(whole)) return [whole];
	return stdout.split('\n').flatMap(line => { const v = parseJson(line.trim()); return isRecord(v) ? [v] : []; });
}

/** The input limit from modelUsage, and the model the CLI says it ran: entries
 *  are keyed by the canonical id, which can differ from the requested alias. One
 *  entry is used whatever its key; with several, only the one keyed by the
 *  requested id. */
function claudeUsage(ctx: Context, envelope: Record<string, unknown>): { readonly inputLimit?: InputLimit | undefined; readonly ranAs?: string | undefined } {
	const usage = envelope['modelUsage'];
	// Every key counts toward "one entry": a stray non-object entry makes the output ambiguous too.
	const entries = isRecord(usage) ? Object.entries(usage) : [];
	const chosen = entries.length === 1 ? entries[0] : entries.find(([k]) => k === ctx.modelId);
	const max = chosen !== undefined && isRecord(chosen[1]) ? chosen[1]['contextWindow'] : undefined;
	const ranAs = chosen?.[0];
	if (typeof max === 'number' && Number.isInteger(max) && max > 0) return { inputLimit: { unit: 'tokens', max }, ranAs };
	log.warn({ family: ctx.family, modelId: ctx.modelId, usageKeys: entries.map(([k]) => k) }, 'model check: no input limit in the CLI output');
	return { ranAs };
}

async function checkClaude(ctx: Context, claimed: readonly EffortLevel[]): Promise<Procedure> {
	const pre = await preflight(ctx, claimed, ['--help']);
	if ('failed' in pre) return pre.failed;
	const { cliVersion, discovery: help } = pre;
	const names = claudeEffortNames(help);
	const efforts: EffortCheck[] = claimed.map(effort => {
		if (names === undefined) return { effort, verdict: 'rejected', evidence: "the CLI's --effort values could not be read" };
		const listed = `\`claude --help\` lists --effort values: ${names.join(', ')}`;
		return names.includes(effort)
			? { effort, verdict: 'recognised-unconfirmed', evidence: `${listed}; no Claude CLI output shows whether ${ctx.modelId} supports ${effort}, so only your approval admits it` }
			: { effort, verdict: 'rejected', evidence: `${listed}; ${effort} is not one of them` };
	});

	const run = await call(ctx, ['--print', '--output-format', 'json', '--model', ctx.modelId], PROBE_PROMPT);
	const runDown = unreachable(ctx, run);
	if (runDown !== undefined) return { cliVersion, runs: false, efforts, error: runDown };
	const envelopes = claudeEnvelopes(run.stdout);
	const refusal = envelopes.find(e => e['is_error'] === true);
	if (refusal !== undefined) {
		const result = refusal['result'];
		const message = typeof result === 'string' && result.length > 0 ? result : `api error ${String(refusal['api_error_status'] ?? refusal['subtype'] ?? 'unknown')}`;
		return { cliVersion, runs: false, efforts, error: `the ${ctx.kind} CLI refused the model: ${message}` };
	}
	const envelope = envelopes.length === 1 ? envelopes[0] : undefined;
	const result = envelope?.['result'];
	if (envelope === undefined || run.exitCode !== 0 || envelope['is_error'] !== false || envelope['subtype'] !== 'success' || typeof result !== 'string' || result.length === 0) {
		return { cliVersion, runs: false, efforts, error: unreadable(ctx, run) };
	}
	const { inputLimit, ranAs } = claudeUsage(ctx, envelope);
	// Say which model the CLI actually ran when it is not the requested id (an alias).
	const reported = ranAs !== undefined && ranAs !== ctx.modelId
		? efforts.map(e => ({ ...e, evidence: `${e.evidence}; the CLI ran ${ctx.modelId} as ${ranAs}` }))
		: efforts;
	return { cliVersion, runs: true, efforts: reported, ...(inputLimit !== undefined ? { inputLimit } : {}) };
}

// ── the Vibe procedure ──────────────────────────────────────────────────────

/** The only run-level `outcome` value the installed vibe binary writes for a
 *  genuinely successful completion (the same live-confirmed convention
 *  vscode-plugin's own VIBE_SUCCESSFUL_OUTCOME / classifyVibeOutcome use,
 *  independently defined here since this module cannot import across the
 *  daemon/plugin boundary) -- every other value ('infrastructure_failure',
 *  'deadline', or one this codebase hasn't seen yet) is never assumed safe. */
const VIBE_SUCCESSFUL_OUTCOME = 'finished';

/** One `[[mcp_servers]]`-probe's `export.json` (--output-dir), read via the
 *  injected `readFile` seam: the active model the run actually used, the
 *  run's own outcome string, its `stop_reason` (live-confirmed: `null` on a
 *  clean completion, a string otherwise -- the same field production's own
 *  `readExitEvidence` in `shared/vibe-adapter.ts` reads), and an error
 *  message when the export itself carries one. A missing file, invalid
 *  JSON, or a non-object shape yields every field undefined -- never a
 *  fabricated value, and never a thrown error for any of these cases.
 *  `error` may be a plain string or an object carrying its own `message`
 *  string; EITHER shape is read, but review r3 (979e48be8) found a THIRD
 *  case this used to mishandle: an `error` field present but in neither
 *  shape (e.g. `{}`, or a non-string/non-object value) was silently
 *  projected to the same undefined `errorMessage` as no error at all --
 *  genuine error presence must never be discarded just because its shape
 *  isn't the one or two this reads a message out of, so that case now
 *  yields a placeholder `errorMessage` instead, preserving presence.
 *  Review r4 (236ad2b6a) found a FOURTH case: `stop_reason` present but
 *  neither a string nor the live-confirmed `null` (e.g. a stray number) was
 *  coerced to the SAME undefined `stopReason` as an explicit, confirmed-
 *  clean `null` -- conflating "confirmed no stop reason" with "this export
 *  doesn't even match the shape we know how to read". A first fix (r4's own
 *  earlier attempt) distrusted the WHOLE export on this condition, mirroring
 *  `readExitEvidence`'s own discipline for the field in isolation -- but the
 *  gate's OWN validate pass on that fix then found this discarded OTHER
 *  perfectly readable fields too (outcome, activeModel, errorMessage),
 *  losing a genuine case-1 refusal or a liveness model-mismatch report that
 *  happened to co-occur with the bad stop_reason. The SAME placeholder
 *  pattern already used for an unrecognized-shape `error` is used here
 *  instead: an invalid stop_reason yields a non-null/non-undefined
 *  PLACEHOLDER `stopReason`, while every OTHER field is read normally from
 *  the same export. Review r5 found a further gap this still had: `null`
 *  (the field present and explicitly confirmed absent -- the ONLY
 *  live-confirmed shape of a clean completion) and the field being MISSING
 *  ENTIRELY were both being coerced to the same undefined `stopReason`,
 *  letting an export that merely OMITS `stop_reason` pass as confirmed-clean
 *  even though nothing actually confirmed that. `stopReason` is now
 *  three-state (`string | null | undefined`): `null` means "present and
 *  explicitly confirmed absent" (the only value `vibeRunSucceeded` accepts);
 *  `undefined` means "the field is missing -- never confirmed either way";
 *  a defined string is an actual reported reason or the unrecognized-shape
 *  placeholder, same as before. */
export async function readVibeExportEvidence(
	exportDir: string,
	readFile: (path: string) => Promise<string>,
): Promise<{ readonly activeModel?: string | undefined; readonly outcome?: string | undefined; readonly stopReason?: string | null | undefined; readonly errorMessage?: string | undefined }> {
	let raw: string;
	try { raw = await readFile(join(exportDir, 'export.json')); } catch { return {}; }
	let parsed: unknown;
	try { parsed = JSON.parse(raw); } catch { return {}; }
	if (!isRecord(parsed)) return {};
	const outcome = typeof parsed['outcome'] === 'string' ? parsed['outcome'] : undefined;
	const config = parsed['config'];
	const activeModel = isRecord(config) && typeof config['active_model'] === 'string' ? config['active_model'] : undefined;
	const rawStopReason = parsed['stop_reason'];
	const stopReason: string | null | undefined = rawStopReason === undefined
		? undefined
		: rawStopReason === null
			? null
			: typeof rawStopReason === 'string'
				? rawStopReason
				: 'an unrecognized stop_reason value';
	const rawError = parsed['error'];
	const errorPresent = rawError !== undefined && rawError !== null;
	const errorMessage = !errorPresent
		? undefined
		: typeof rawError === 'string'
			? rawError
			: isRecord(rawError) && typeof rawError['message'] === 'string'
				? rawError['message']
				: 'the export reported an error of an unrecognized shape';
	return {
		...(activeModel !== undefined ? { activeModel } : {}),
		...(outcome !== undefined ? { outcome } : {}),
		...(stopReason !== undefined ? { stopReason } : {}),
		...(errorMessage !== undefined ? { errorMessage } : {}),
	};
}

/** The ONE success-evidence rule shared by both the model-liveness gate and
 *  the per-effort case-3 check (and, in the live sweep test, both launch
 *  paths) -- mirrors vscode-plugin's own `classifyVibeOutcome` exactly:
 *  outcome:'finished', an EXPLICIT `stop_reason: null` (review r5: not
 *  merely the field's absence -- every real export.json this Story has
 *  captured carries the key explicitly, so a `stop_reason` that is simply
 *  MISSING is not the live-confirmed shape, and is never treated the same
 *  as a confirmed-clean `null`), and no export error. A probe that fails
 *  this is never treated as a confirmed, affirmative success, regardless of
 *  which specific field made it fail. */
export function vibeRunSucceeded(evidence: Awaited<ReturnType<typeof readVibeExportEvidence>>): boolean {
	return evidence.outcome === VIBE_SUCCESSFUL_OUTCOME && evidence.stopReason === null && evidence.errorMessage === undefined;
}

/** Whether `stderr` carries the installed Vibe CLI's own live-confirmed
 *  silent-downgrade warning naming exactly `effort` -- live-confirmed against
 *  vibe 3.1.4 (2026-11-29): a `--thinking` value the client's own enum does
 *  not recognize (any value outside off/low/medium/high/xhigh/max/minimal)
 *  makes the run proceed WITHOUT a thinking level at all, exit 0, and
 *  export.json reports a clean `outcome: 'finished'` with no error --
 *  nothing in the export distinguishes this from a genuine, intentional
 *  no-thinking run. The ONLY observable signal is this stderr line:
 *  `Model '<modelId>': the Mistral client cannot send thinking '<effort>',
 *  so its requests go without a thinking level (it sends off, low, medium,
 *  high, xhigh, max, minimal). Pick another thinking level.` -- matched by
 *  the quoted effort value alone (never the model id, which this function
 *  is not given), so a claim for a DIFFERENT effort's own warning text
 *  never false-matches. */
export function vibeThinkingDowngradeWarning(stderr: string, effort: string): boolean {
	const escaped = effort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`cannot send thinking '${escaped}'`).test(stderr);
}

/** Whether `observedActiveModel` (export.json's `config.active_model`, the
 *  model the run actually used) is the SAME cli-vibe model `requestedId`
 *  (the id or alias actually sent as `--model`) names -- directly, or via
 *  the registry's own alias resolution (ModelRegistry.find, model-registry
 *  .ts's own public lookup -- its nameMatches helper implements the same
 *  id-or-alias rule model-catalog.ts's resolveName does, independently),
 *  so a rename that retains the old id/alias as a declared alias (t1) is
 *  recognized as the same model, never a substitution. `undefined`
 *  (export.json carried no active_model at all) can never match anything.
 *  can never match anything. */
export function vibeActiveModelMatches(requestedId: string, observedActiveModel: string | undefined, registry: ModelRegistry): boolean {
	if (observedActiveModel === undefined) return false;
	if (requestedId === observedActiveModel) return true;
	const requested = registry.find('cli-vibe', requestedId);
	const observed = registry.find('cli-vibe', observedActiveModel);
	return requested !== undefined && observed !== undefined && requested.id === observed.id;
}

/** vibe exposes no CLI surface listing a model's thinking levels (they live
 *  per-model in config.toml), so each claimed effort needs its own probe --
 *  unlike claude/codex, which classify every claimed effort from ONE shared
 *  call. A model-liveness gate runs first (one probe, no --thinking
 *  override): it requires readVibeExportEvidence to report a success-class
 *  outcome with no error AND vibeActiveModelMatches true against the
 *  observed active_model; any failure there reports every claimed effort
 *  'rejected' via the existing notChecked-style wording, and NO effort
 *  probes run at all. Once live, each claimed effort is probed in turn,
 *  sharing ONE overall deadline (ctx.timeoutMs, from the liveness probe's
 *  own completion) across every remaining effort -- an effort whose turn
 *  comes after the shared budget is exhausted is never probed at all, and is
 *  classified 'rejected' the same as a probe that genuinely ran and found no
 *  usable evidence (case 2): neither is distinguishable from "no affirmative
 *  basis", so both route through ONE centralized verdict-normalization
 *  point. Case (1), a deterministic refusal (vibeThinkingDowngradeWarning's
 *  own live-confirmed stderr signal, or the export's own outcome/error
 *  naming the effort), is checked BEFORE case (2) and always wins -- a
 *  probe that ran and was unambiguously refused is never miscategorized as
 *  merely "no evidence". Case (3), 'recognised-unconfirmed', is reserved
 *  strictly for a probe that completed with the model confirmed and neither
 *  refusal signal present; it is the ONLY path that produces that verdict,
 *  never 'accepted'. */
async function checkVibe(ctx: Context, claimed: readonly EffortLevel[], registry: ModelRegistry): Promise<Procedure> {
	const notChecked = (cliVersion: string, error: string): Procedure => ({
		cliVersion, runs: false,
		efforts: claimed.map(effort => ({ effort, verdict: 'rejected', evidence: 'not checked: the CLI could not be reached' })),
		error,
	});
	const version = await call(ctx, ['--version']);
	const down = unreachable(ctx, version);
	if (down !== undefined) return notChecked('', down);
	const cliVersion = version.exitCode === 0 ? version.stdout.trim() : '';

	/** One headless probe, --output-dir'd into its own fresh temp dir (removed
	 *  in a finally, AFTER the export is read -- never before). `effort`
	 *  overrides `--thinking`; omitted for the model-liveness probe itself.
	 *  `deadline`, when given, bounds the underlying subprocess call's own
	 *  timeout to whatever remains of the shared per-effort budget by the
	 *  time it actually starts running (see `call`'s own doc comment). */
	const probe = async (effort: string | undefined, deadline?: number): Promise<{ readonly run: ProcessGroupResult; readonly evidence: Awaited<ReturnType<typeof readVibeExportEvidence>> }> => {
		const exportDir = mkdtempSync(join(tmpdir(), 'insrc-vibe-check-'));
		try {
			const args = ['-p', '--output', 'text', '--output-dir', exportDir, ...(effort !== undefined ? ['--thinking', effort] : [])];
			const run = await call(ctx, args, PROBE_PROMPT, { ...process.env, VIBE_ACTIVE_MODEL: ctx.modelId }, deadline);
			const evidence = await readVibeExportEvidence(exportDir, p => readFile(p, 'utf8'));
			return { run, evidence };
		} finally {
			rmSync(exportDir, { recursive: true, force: true });
		}
	};

	const live = await probe(undefined);
	const liveDown = unreachable(ctx, live.run);
	const liveMatches = vibeActiveModelMatches(ctx.modelId, live.evidence.activeModel, registry);
	// A nonzero exit code is disqualifying on its own -- a liveness subprocess
	// that exits nonzero never counts as affirmative evidence, even alongside
	// an export.json that otherwise looks like a finished, error-free run (a
	// crash AFTER the export was flushed but BEFORE a clean exit is still a
	// failed run, not a confirmed one).
	const liveOk = liveDown === undefined
		&& live.run.exitCode === 0
		&& vibeRunSucceeded(live.evidence)
		&& liveMatches;
	if (!liveOk) {
		// Every applicable reason is collected, regardless of whether the run
		// itself was also unreachable -- a timed-out or otherwise-unreachable
		// probe can still have flushed a readable export.json before being
		// killed, and a mismatch found in THAT export is never swallowed just
		// because the run also failed to complete cleanly.
		const reasons: string[] = [];
		if (liveDown !== undefined) reasons.push(liveDown);
		if (liveDown === undefined && live.run.exitCode !== 0) reasons.push(`the vibe CLI's model-liveness run exited ${live.run.exitCode}`);
		if (live.evidence.outcome !== undefined && live.evidence.outcome !== VIBE_SUCCESSFUL_OUTCOME) reasons.push(`the vibe CLI's model-liveness run did not finish successfully (outcome: ${live.evidence.outcome})`);
		if (live.evidence.stopReason !== undefined && live.evidence.stopReason !== null) reasons.push(`the vibe CLI's model-liveness run reported stop_reason '${live.evidence.stopReason}'`);
		if (live.evidence.stopReason === undefined && live.evidence.outcome !== undefined) reasons.push('the vibe CLI\'s model-liveness run never confirmed stop_reason was absent (the field was missing, not the live-confirmed explicit null)');
		if (live.evidence.errorMessage !== undefined) reasons.push(`the vibe CLI's model-liveness run failed: ${live.evidence.errorMessage}`);
		if (live.evidence.activeModel !== undefined && !liveMatches) reasons.push(`the vibe CLI ran ${live.evidence.activeModel}, not ${ctx.modelId}`);
		if (reasons.length === 0) reasons.push('the vibe CLI\'s model-liveness run did not finish successfully (outcome: none reported)');
		return notChecked(cliVersion, reasons.join('; '));
	}

	// Case (2)'s one centralized verdict-normalization point: EVERY no-usable-
	// run condition (deadline exhaustion, unreachable/timeout, or a completed
	// probe whose outcome isn't the live-confirmed success value) routes
	// through this single constructor, reusing checkClaude's/notChecked's own
	// 'no affirmative basis' meaning for 'rejected' -- never a separately
	// invented wording per condition.
	const noUsableRun = (effort: string, reason: string): EffortCheck =>
		({ effort, verdict: 'rejected', evidence: `rejected: no usable run for '${effort}' -- ${reason}` });

	const deadline = Date.now() + ctx.timeoutMs;
	const efforts: EffortCheck[] = [];
	for (const effort of claimed) {
		if (Date.now() >= deadline) {
			efforts.push(noUsableRun(effort, 'the shared check deadline was exhausted before this effort could be probed'));
			continue;
		}
		const { run, evidence } = await probe(effort, deadline);
		// Case (1), checked first and always wins over case (2): a deterministic
		// refusal signal, independent of whatever the export otherwise shows.
		if (vibeThinkingDowngradeWarning(run.stderr, effort)) {
			efforts.push({ effort, verdict: 'rejected', evidence: `rejected: the CLI silently downgraded '${effort}' (no thinking level was actually sent): ${run.stderr.trim().slice(0, 300)}` });
			continue;
		}
		const namesEffort = (text: string | undefined): boolean => text !== undefined && text.includes(effort);
		if (namesEffort(evidence.outcome) || namesEffort(evidence.errorMessage)) {
			efforts.push({ effort, verdict: 'rejected', evidence: `rejected: the run refused '${effort}': ${evidence.errorMessage ?? evidence.outcome}` });
			continue;
		}
		// Case (2): unreachable, a nonzero exit, OR a completed run that fails
		// `vibeRunSucceeded` -- the ONE success-evidence rule shared with the
		// liveness gate (not the live-confirmed outcome 'finished', or an
		// explicit `stop_reason`, or an export error the effort-naming check
		// above didn't catch: a generic, effort-agnostic backend error, or a
		// non-null stop_reason, alongside outcome:'finished' is a
		// contradictory, never-affirmative state).
		const effortDown = unreachable(ctx, run);
		if (effortDown !== undefined) { efforts.push(noUsableRun(effort, effortDown)); continue; }
		if (run.exitCode !== 0) { efforts.push(noUsableRun(effort, `the run exited ${run.exitCode}`)); continue; }
		if (!vibeRunSucceeded(evidence)) {
			efforts.push(noUsableRun(effort, evidence.outcome === undefined && evidence.errorMessage === undefined && evidence.stopReason === undefined
				? 'the export carried no completion evidence at all'
				: evidence.errorMessage !== undefined
					? `the export reported an error: ${evidence.errorMessage}`
					: evidence.stopReason === undefined
						? "the export never confirmed stop_reason was absent (the field was missing, not the live-confirmed explicit null)"
						: evidence.stopReason !== null
							? `the export reported stop_reason '${evidence.stopReason}'`
							: `the export's own outcome (${evidence.outcome ?? 'none'}) was not a confirmed success`));
			continue;
		}
		// The model-liveness gate proved vibeActiveModelMatches ONCE, for the
		// liveness probe's own run -- a DIFFERENT, later effort probe reporting
		// a different active_model is a fresh substitution this specific probe
		// must reconfirm against, never inherited from the earlier gate.
		if (!vibeActiveModelMatches(ctx.modelId, evidence.activeModel, registry)) {
			efforts.push(noUsableRun(effort, `the run reported active_model ${evidence.activeModel ?? 'none'}, not ${ctx.modelId} -- a model substitution, not a confirmed run of the requested model`));
			continue;
		}
		// Positive (case 3) evidence that only arrives AFTER the shared
		// deadline has since passed (this probe's own run consumed the rest
		// of the budget, even though it started before the deadline) is
		// never accepted -- the deadline bounds the whole phase's RESULTS,
		// not merely which probes get to start.
		if (Date.now() >= deadline) {
			efforts.push(noUsableRun(effort, "the shared check deadline was exhausted before this effort's own result arrived"));
			continue;
		}
		// Case (3), the ONLY path that can ever produce 'recognised-unconfirmed':
		// the probe genuinely completed with the live-confirmed success outcome,
		// the model was positively confirmed for THIS SPECIFIC probe, and
		// neither refusal signal fired for this specific effort.
		efforts.push({ effort, verdict: 'recognised-unconfirmed', evidence: `the model ran and was confirmed, but '${effort}'s effective application is unverifiable; only your approval admits it` });
	}
	return { cliVersion, runs: true, efforts };
}

// ── models.check ────────────────────────────────────────────────────────────

function invalid(what: string): InvalidParams {
	return { error: `invalid-params: ${what}`, recoverable: false };
}

/** models.check: check `modelId` through its family's CLI. Writes nothing. */
export async function checkModel(params: unknown, deps: ModelCheckDeps = {}): Promise<ModelCheckResult | InvalidParams> {
	const registry = deps.registry ?? getModelRegistry();
	const p = isRecord(params) ? params : {};
	const family = p['family'];
	// Only a vendor CLI family is open to unlisted ids; an Ollama-hosted family runs only what it declares.
	const known = typeof family === 'string' && registry.families().some(f => f.id === family);
	const kind = known && registry.host(family as CliFamilyId) === undefined ? registry.cliKind(family as CliFamilyId) : undefined;
	if (kind === undefined) return invalid('family must be a vendor CLI family of the model definitions');
	const modelId = p['modelId'];
	if (typeof modelId !== 'string' || modelId.trim().length === 0) return invalid('modelId must be a non-empty string');
	const claimedRaw = p['claimedEfforts'];
	if (!Array.isArray(claimedRaw) || !claimedRaw.every(e => typeof e === 'string' && e.length > 0)) return invalid('claimedEfforts must be an array of non-empty strings');
	const cliFamily = family as CliFamilyId;
	if (registry.find(cliFamily, modelId) !== undefined) return invalid(`${modelId} is already a model or alias of ${cliFamily}`);

	const claimed = [...new Set(claimedRaw as string[])];
	const ctx: Context = {
		kind, family: cliFamily, modelId,
		bin:       deps.bins?.[kind] ?? kind,
		run:       deps.run ?? runInProcessGroup,
		timeoutMs: deps.timeoutMs ?? DEFAULT_TIMEOUT_MS,
		cwd:       deps.cwd ?? tmpdir(),
	};
	const outcome = kind === 'codex' ? await checkCodex(ctx, claimed)
		: kind === 'vibe' ? await checkVibe(ctx, claimed, registry)
		: await checkClaude(ctx, claimed);
	const result: ModelCheckResult = {
		checkId: randomUUID(), family: cliFamily, modelId, runs: outcome.runs,
		...(outcome.inputLimit !== undefined ? { inputLimit: outcome.inputLimit } : {}),
		efforts: outcome.efforts,
		...(outcome.error !== undefined ? { error: outcome.error } : {}),
	};
	remember(result, outcome.cliVersion);
	log.info({ checkId: result.checkId, family: cliFamily, modelId, runs: result.runs, efforts: result.efforts.map(e => `${e.effort}:${e.verdict}`), error: result.error }, 'model check: verdict');
	return result;
}

// ── models.approve / models.reject ──────────────────────────────────────────

/** Append `profile` to the store at `path`, atomically; the reason it failed, or undefined. */
function appendProfile(path: string, profile: ApprovedProfile, rename: (from: string, to: string) => void): string | undefined {
	let doc: Record<string, unknown> = { version: 1, profiles: [] };
	let raw: string | undefined;
	try {
		raw = readFileSync(path, 'utf8');
	} catch (err) {
		const e = err as NodeJS.ErrnoException;
		if (e.code !== 'ENOENT') return `the approved-model store could not be read: ${e.message}`;
	}
	if (raw !== undefined) {
		const parsed = parseJson(raw);
		if (!isRecord(parsed) || !Array.isArray(parsed['profiles'])) return 'the approved-model store is not a { version, profiles[] } document';
		if (parsed['version'] !== 1) return `the approved-model store has unsupported version ${JSON.stringify(parsed['version'] ?? null)}`;
		doc = parsed;
	}
	const problem = profileProblem(profile);
	if (problem !== undefined) return `the decision is not a valid profile: ${problem}`;
	const next = { ...doc, profiles: [...(doc['profiles'] as unknown[]), profile] };
	const tmp = `${path}.tmp`;
	try {
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`);
		rename(tmp, path);
	} catch (err) {
		try { rmSync(tmp, { force: true }); } catch { /* nothing to remove */ }
		return `the approved-model store could not be written: ${(err as Error).message}`;
	}
	return undefined;
}

function pendingCheck(params: unknown): { readonly id: string; readonly check: PendingCheck } | DecisionResult {
	const id = isRecord(params) ? params['checkId'] : undefined;
	const check = typeof id === 'string' ? pending.get(id) : undefined;
	if (typeof id !== 'string' || check === undefined) {
		return { ok: false, reason: 'unknown-check', detail: `no pending check ${typeof id === 'string' ? id : '(missing checkId)'}; run models.check again` };
	}
	return { id, check };
}

function decide(id: string, check: PendingCheck, profile: ApprovedProfile, deps: ModelCheckDeps): DecisionResult {
	const failed = appendProfile(deps.storePath ?? PATHS.approvedModels, profile, deps.rename ?? renameSync);
	if (failed !== undefined) {
		log.warn({ checkId: id, family: profile.family, modelId: profile.modelId, status: profile.status, reason: failed }, 'model check: decision not recorded');
		return { ok: false, reason: 'write-failed', detail: failed };
	}
	pending.delete(id);
	log.info({ checkId: id, family: profile.family, modelId: profile.modelId, status: profile.status, efforts: profile.efforts, cliVersion: check.cliVersion }, 'model check: decision recorded (applies after a daemon restart)');
	return { ok: true, restartRequired: true };
}

/** models.approve: record the user's approval of a checked model with the levels they allow. */
export async function approveCheck(params: unknown, deps: ModelCheckDeps = {}): Promise<DecisionResult> {
	const found = pendingCheck(params);
	if ('ok' in found) return found;
	const { id, check } = found;
	const { result } = check;
	if (!result.runs) return { ok: false, reason: 'model-did-not-run', detail: result.error ?? `${result.modelId} did not run in its check` };
	const requested = isRecord(params) ? params['efforts'] : undefined;
	if (!Array.isArray(requested) || !requested.every(e => typeof e === 'string')) {
		return { ok: false, reason: 'invalid-efforts', detail: 'efforts must be an array of effort names' };
	}
	const efforts = [...new Set(requested as string[])];
	const refused = efforts.flatMap(effort => {
		const verdict = result.efforts.find(e => e.effort === effort);
		if (verdict === undefined) return [`${effort} was not claimed in check ${id}`];
		return verdict.verdict === 'rejected' ? [`${effort} was rejected: ${verdict.evidence}`] : [];
	});
	if (refused.length > 0) return { ok: false, reason: 'invalid-efforts', detail: refused.join('; ') };
	return decide(id, check, {
		family: result.family, modelId: result.modelId, status: 'approved', efforts,
		...(result.inputLimit !== undefined ? { inputLimit: result.inputLimit } : {}),
		decidedAt: new Date().toISOString(), cliVersion: check.cliVersion,
	}, deps);
}

/** models.reject: record that the user rejected a checked model. */
export async function rejectCheck(params: unknown, deps: ModelCheckDeps = {}): Promise<DecisionResult> {
	const found = pendingCheck(params);
	if ('ok' in found) return found;
	const { id, check } = found;
	return decide(id, check, {
		family: check.result.family, modelId: check.result.modelId, status: 'rejected', efforts: [],
		decidedAt: new Date().toISOString(), cliVersion: check.cliVersion,
	}, deps);
}
