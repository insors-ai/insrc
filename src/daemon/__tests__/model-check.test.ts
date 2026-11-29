/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Unknown-model check (Epic ce99b72065d03b1b, Story s4): models.check against
 * fake CLI binaries. Each fake reads its behaviour from the JSON file named by
 * FAKE_CLI_CONFIG and appends one line per call (args, stdin, cwd, start, end)
 * to the config's log.
 *
 * Run: npx tsx --test src/daemon/__tests__/model-check.test.ts
 */

import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { _setModelCatalogDirForTests, type ModelDefinitionsFile } from '../model-catalog.js';
import { buildModelRegistry, getModelRegistry, profileProblem, _resetModelRegistryForTests, _setApprovedModelsPathForTests, type ApprovedProfile } from '../model-registry.js';
import { approveCheck, checkModel, readVibeExportEvidence, rejectCheck, vibeActiveModelMatches, vibeThinkingDowngradeWarning, PROBE_PROMPT, _resetModelChecksForTests, type DecisionResult, type ModelCheckDeps, type ModelCheckResult } from '../model-check.js';

const FIXTURE = {
	version: 1,
	defaultFamily: 'cli-claude',
	families: [
		{ id: 'cli-claude', cliKind: 'claude', displayName: 'Claude', models: [{ id: 'claude-a', aliases: ['ca'], efforts: ['high'] }], tierDefaults: { core: { model: 'claude-a' }, mid: { model: 'claude-a' }, cheap: { model: 'claude-a' } }, summariserModel: 'claude-a' },
		{ id: 'cli-codex', cliKind: 'codex', displayName: 'Codex', models: [{ id: 'gpt-a', aliases: ['ay'], efforts: ['low'] }], tierDefaults: { core: { model: 'gpt-a' }, mid: { model: 'gpt-a' }, cheap: { model: 'gpt-a' } }, summariserModel: 'gpt-a' },
		{ id: 'ollama', displayName: 'Ollama', models: [{ id: 'o:1', efforts: [], inputLimit: { unit: 'tokens', max: 4096 } }], toolLoopModel: 'o:1' },
		{ id: 'ollama-claude', cliKind: 'claude', host: 'ollama', displayName: 'Claude on Ollama', models: [{ id: 'glm:cloud', efforts: [], hosting: 'cloud' }] },
		{ id: 'cli-vibe', cliKind: 'vibe', displayName: 'Vibe', models: [{ id: 'vibe-a', aliases: ['va'], efforts: ['high'] }], tierDefaults: { core: { model: 'vibe-a' }, mid: { model: 'vibe-a' }, cheap: { model: 'vibe-a' } }, summariserModel: 'vibe-a' },
	],
} as unknown as ModelDefinitionsFile;

const registry = buildModelRegistry(FIXTURE, []);

const FAKE = `#!/usr/bin/env node
const fs = require('fs');
const cfg = JSON.parse(fs.readFileSync(process.env.FAKE_CLI_CONFIG, 'utf8'));
const args = process.argv.slice(2);
let stdin = '';
process.stdin.on('data', d => { stdin += d; });
process.stdin.on('end', async () => {
	const start = Date.now();
	if (cfg.lock) { if (fs.existsSync(cfg.lock)) fs.appendFileSync(cfg.log + '.overlap', 'x'); fs.writeFileSync(cfg.lock, ''); }
	if (!cfg.sleepOn || cfg.sleepOn === args[0]) await new Promise(r => setTimeout(r, cfg.sleepMs || 0));
	if (cfg.lock) fs.rmSync(cfg.lock, { force: true });
	fs.appendFileSync(cfg.log, JSON.stringify({ args, stdin, cwd: process.cwd(), start, end: Date.now() }) + '\\n');
	let out = { exit: 0, stdout: '' };
	if (args[0] === '--version') out = { exit: 0, stdout: cfg.version || 'codex-cli 9.9.9\\n' };
	else if (args[0] === 'debug') out = { exit: cfg.modelsExit || 0, stdout: typeof cfg.models === 'string' ? cfg.models : JSON.stringify(cfg.models) };
	else if (args[0] === 'exec') {
		const m = args[args.indexOf('-m') + 1];
		const e = (cfg.exec || {})[m] || cfg.execDefault;
		out = { exit: e.exit, stdout: e.lines.map(l => typeof l === 'string' ? l : JSON.stringify(l)).join('\\n') + '\\n' };
	}
	process.stdout.write(out.stdout);
	process.exitCode = out.exit;
});
`;

const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require('fs');
const cfg = JSON.parse(fs.readFileSync(process.env.FAKE_CLI_CONFIG, 'utf8'));
const args = process.argv.slice(2);
let stdin = '';
process.stdin.on('data', d => { stdin += d; });
process.stdin.on('end', () => {
	fs.appendFileSync(cfg.log, JSON.stringify({ args, stdin, cwd: process.cwd(), start: Date.now(), end: Date.now() }) + '\\n');
	let out = { exit: 0, stdout: '' };
	if (args[0] === '--version') out = { exit: 0, stdout: '2.1.310 (Claude Code)\\n' };
	else if (args[0] === '--help') out = { exit: cfg.helpExit || 0, stdout: cfg.help };
	else if (args[0] === '--print') {
		const m = args[args.indexOf('--model') + 1];
		out = (cfg.run || {})[m] || cfg.runDefault;
	}
	process.stdout.write(out.stdout);
	process.exitCode = out.exit;
});
`;

const HELP = 'Usage: claude [options] [command] [prompt]\n\nOptions:\n  --model <model>   Model for the current session\n  --effort <level>  Effort level for the current session (low, medium, high, xhigh, max)\n  -h, --help        Display help\n';
const envelope = (extra: Record<string, unknown> = {}): string => JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'OK', modelUsage: { 'claude-new-1': { contextWindow: 200000 } }, ...extra });

const LIST = { models: [
	{ slug: 'gpt-new', display_name: 'New', supported_reasoning_levels: [{ effort: 'low', description: '' }, { effort: 'medium', description: '' }, { effort: 'high', description: '' }] },
] };
const OK_STREAM = { exit: 0, lines: [{ type: 'thread.started' }, { type: 'item.completed', item: { type: 'agent_message', text: 'OK' } }, { type: 'turn.completed' }] };

let dir: string;
let bin: string;
let claudeBin: string;
let cwd: string;
let logFile: string;
let storeFile: string;

before(() => {
	dir = mkdtempSync(join(tmpdir(), 'model-check-'));
	bin = join(dir, 'codex');
	writeFileSync(bin, FAKE);
	chmodSync(bin, 0o755);
	claudeBin = join(dir, 'claude');
	writeFileSync(claudeBin, FAKE_CLAUDE);
	chmodSync(claudeBin, 0o755);
	cwd = mkdtempSync(join(tmpdir(), 'model-check-cwd-'));
	storeFile = join(dir, 'approved-models.json');
	_setApprovedModelsPathForTests(storeFile);
	const catalogDir = join(dir, 'definitions');
	mkdirSync(catalogDir);
	writeFileSync(join(catalogDir, 'cloud-model-catalog.json'), JSON.stringify(FIXTURE));
	_setModelCatalogDirForTests(catalogDir);
});
after(() => {
	_setApprovedModelsPathForTests(undefined);
	_setModelCatalogDirForTests(undefined);
	_resetModelRegistryForTests();
	delete process.env['FAKE_CLI_CONFIG'];
	rmSync(dir, { recursive: true, force: true });
	rmSync(cwd, { recursive: true, force: true });
});
afterEach(() => {
	_resetModelChecksForTests();
	rmSync(storeFile, { force: true });
	rmSync(`${storeFile}.tmp`, { force: true });
});

let configN = 0;
/** Point the fake at a fresh config; returns the call-log reader. */
function fake(cfg: Record<string, unknown>): () => Array<{ args: string[]; stdin: string; cwd: string; start: number; end: number }> {
	logFile = join(dir, `calls-${++configN}.jsonl`);
	const file = join(dir, `config-${configN}.json`);
	writeFileSync(file, JSON.stringify({ log: logFile, models: LIST, execDefault: OK_STREAM, help: HELP, runDefault: { exit: 0, stdout: envelope() }, ...cfg }));
	process.env['FAKE_CLI_CONFIG'] = file;
	return () => (existsSync(logFile) ? readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
}

const deps = (extra: Partial<ModelCheckDeps> = {}): ModelCheckDeps => ({ registry, bins: { codex: bin, claude: claudeBin }, cwd, timeoutMs: 20_000, storePath: storeFile, ...extra });

async function check(modelId: string, claimedEfforts: unknown, extra: Partial<ModelCheckDeps> = {}, family = 'cli-codex'): Promise<ModelCheckResult> {
	const r = await checkModel({ family, modelId, claimedEfforts }, deps(extra));
	assert.ok('checkId' in r, JSON.stringify(r));
	return r;
}

test('model-check.test.ts: Codex check — efforts from `debug models`, ultra rejected despite a successful run, unlisted model rejects every effort, no inputLimit', async () => {
	const calls = fake({});
	const r = await check('gpt-new', ['high', 'ultra', 'high']);
	assert.equal(r.runs, true);
	assert.equal(r.error, undefined);
	assert.equal(r.inputLimit, undefined);
	assert.deepEqual(r.efforts.map(e => [e.effort, e.verdict]), [['high', 'accepted'], ['ultra', 'rejected']]);
	for (const e of r.efforts) assert.match(e.evidence, /`codex debug models` lists gpt-new with levels: low, medium, high/);
	// The fake's exec succeeds whatever the level: the run is made without any effort and never decides one.
	assert.deepEqual(calls().map(c => c.args[0]), ['--version', 'debug', 'exec']);
	assert.ok(!calls().some(c => c.args.some(a => a.includes('reasoning_effort'))));

	fake({});
	const unlisted = await check('gpt-other', ['low', 'high']);
	assert.equal(unlisted.runs, true);
	assert.deepEqual(unlisted.efforts.map(e => e.verdict), ['rejected', 'rejected']);
	for (const e of unlisted.efforts) assert.equal(e.evidence, "the CLI's model list does not include gpt-other");
});

test("model-check.test.ts: unreachable vs refusing (Codex) — ENOENT and timeout give 'could not be reached', turn.failed gives 'refused the model'", async () => {
	fake({});
	const missing = await check('gpt-new', ['high'], { bins: { codex: join(dir, 'no-such-codex') } });
	assert.equal(missing.runs, false);
	assert.match(missing.error ?? '', /^the codex CLI could not be reached: .*ENOENT/);
	assert.deepEqual(missing.efforts, [{ effort: 'high', verdict: 'rejected', evidence: 'not checked: the CLI could not be reached' }]);

	fake({ sleepOn: 'exec', sleepMs: 5_000 });
	const slow = await check('gpt-new', ['high'], { timeoutMs: 1_000 });
	assert.equal(slow.runs, false);
	assert.equal(slow.error, 'the codex CLI could not be reached: timed out after 1 s');
	assert.equal(slow.efforts[0]?.verdict, 'accepted', 'the model list was read before the run timed out');

	fake({ exec: { 'gpt-gone': { exit: 1, lines: [{ type: 'error', message: 'model_not_found: gpt-gone' }, { type: 'turn.failed', error: { message: 'model_not_found: gpt-gone' } }] } } });
	const refused = await check('gpt-gone', ['high']);
	assert.equal(refused.runs, false);
	assert.equal(refused.error, 'the codex CLI refused the model: model_not_found: gpt-gone');
	assert.equal(refused.efforts[0]?.evidence, "the CLI's model list does not include gpt-gone");

	fake({ exec: { 'gpt-new': { exit: 0, lines: [{ type: 'turn.failed', error: { message: 'quota' } }] } } });
	assert.equal((await check('gpt-new', [])).error, 'the codex CLI refused the model: quota', 'a refusal decides even with exit 0');
});

test("model-check.test.ts: run protocol (Codex) — probe prompt on stdin, temp cwd; no turn.completed or nonzero exit without refusal give 'gave unreadable output'", async () => {
	const calls = fake({});
	await check('gpt-new', []);
	const exec = calls().find(c => c.args[0] === 'exec')!;
	assert.equal(exec.stdin, PROBE_PROMPT);
	assert.deepEqual(exec.args, ['exec', '--json', '--skip-git-repo-check', '--sandbox', 'read-only', '-C', cwd, '-m', 'gpt-new']);
	for (const c of calls()) assert.equal(realpathSync(c.cwd), realpathSync(cwd));

	fake({ exec: { 'gpt-new': { exit: 0, lines: [{ type: 'thread.started' }, { type: 'item.completed' }] } } });
	const incomplete = await check('gpt-new', []);
	assert.equal(incomplete.runs, false);
	assert.match(incomplete.error ?? '', /^the codex CLI gave unreadable output: exit 0: /);

	fake({ exec: { 'gpt-new': { exit: 1, lines: ['panic: something broke'] } } });
	const crashed = await check('gpt-new', []);
	assert.equal(crashed.runs, false);
	assert.equal(crashed.error, 'the codex CLI gave unreadable output: exit 1: panic: something broke');

	fake({ exec: { 'gpt-new': { exit: 0, lines: [{ type: 'thread.started' }, '{"type": "item.compl', { type: 'turn.completed' }] } } });
	assert.match((await check('gpt-new', [])).error ?? '', /gave unreadable output: exit 0/, 'a malformed line beside turn.completed is not a run');

	fake({ exec: { 'gpt-new': { exit: 1, lines: [{ type: 'thread.started' }, { type: 'turn.completed' }] } } });
	assert.match((await check('gpt-new', [])).error ?? '', /gave unreadable output: exit 1/, 'turn.completed with a nonzero exit is not a run');
});

test('model-check.test.ts: one at a time — concurrent checks never overlap CLI children; a failing first check does not stop the second', async () => {
	const calls = fake({ sleepMs: 150, lock: join(dir, 'cli.lock') });
	const [a, b] = await Promise.all([check('gpt-new', ['high']), check('gpt-new', ['low'])]);
	assert.equal(a.runs && b.runs, true);
	assert.notEqual(a.checkId, b.checkId);
	assert.equal(existsSync(`${logFile}.overlap`), false, 'a CLI child started while another ran');
	const spans = calls().sort((x, y) => x.start - y.start);
	assert.equal(spans.length, 6);
	for (let i = 1; i < spans.length; i++) assert.ok(spans[i]!.start >= spans[i - 1]!.end, `call ${i} overlaps call ${i - 1}`);

	fake({ sleepMs: 50 });
	const [failed, ok] = await Promise.all([
		check('gpt-new', ['high'], { bins: { codex: join(dir, 'no-such-codex') } }),
		check('gpt-new', ['high']),
	]);
	assert.equal(failed.runs, false);
	assert.equal(ok.runs, true);
});

test('model-check.test.ts: invalid params refused with no CLI call', async () => {
	const seen: string[][] = [];
	const run: NonNullable<ModelCheckDeps['run']> = async (_c, args) => { seen.push([...args]); return { stdout: '', stderr: '', exitCode: 0, timedOut: false, durationMs: 0 }; };
	const cases: Array<[unknown, RegExp]> = [
		[{ family: 'ollama', modelId: 'm', claimedEfforts: [] }, /family must be a vendor CLI family/],
		[{ family: 'cli-gemini', modelId: 'm', claimedEfforts: [] }, /family must be a vendor CLI family/],
		[{ family: 'cli-codex', modelId: '', claimedEfforts: [] }, /modelId must be a non-empty string/],
		[{ family: 'cli-codex', modelId: 7, claimedEfforts: [] }, /modelId must be a non-empty string/],
		[{ family: 'cli-codex', modelId: 'm', claimedEfforts: 'high' }, /claimedEfforts must be an array of non-empty strings/],
		[{ family: 'cli-codex', modelId: 'm', claimedEfforts: [''] }, /claimedEfforts must be an array/],
		[{ family: 'cli-codex', modelId: 'gpt-a', claimedEfforts: [] }, /gpt-a is already a model or alias of cli-codex/],
		[{ family: 'cli-codex', modelId: 'ay', claimedEfforts: [] }, /ay is already a model or alias of cli-codex/],
		[null, /family must be a vendor CLI family/],
	];
	for (const [params, reason] of cases) {
		const r = await checkModel(params, deps({ run }));
		assert.ok('error' in r && !('checkId' in r), JSON.stringify(params));
		assert.match((r as { error: string }).error, /^invalid-params: /);
		assert.match((r as { error: string }).error, reason);
		assert.equal((r as { recoverable: boolean }).recoverable, false);
	}
	assert.deepEqual(seen, []);
});

test('model-check.test.ts: the unknown-model check refuses a host family', async () => {
	const seen: string[][] = [];
	const run: NonNullable<ModelCheckDeps['run']> = async (_c, args) => { seen.push([...args]); return { stdout: '', stderr: '', exitCode: 0, timedOut: false, durationMs: 0 }; };
	// ollama-claude runs the claude CLI, but only the models it declares: no check of an unlisted id.
	assert.equal(registry.cliKind('ollama-claude'), 'claude');
	for (const modelId of ['kimi-k9:cloud', 'claude-new-1']) {
		const r = await checkModel({ family: 'ollama-claude', modelId, claimedEfforts: [] }, deps({ run }));
		assert.deepEqual(r, { error: 'invalid-params: family must be a vendor CLI family of the model definitions', recoverable: false }, modelId);
	}
	assert.deepEqual(seen, [], 'no CLI call');
});

test('model-check.test.ts: unreadable `codex debug models` with a successful run gives runs:true and every effort rejected', async () => {
	for (const cfg of [{ models: 'not json at all' }, { models: { data: [] } }, { models: LIST, modelsExit: 2 }]) {
		fake(cfg);
		const r = await check('gpt-new', ['high', 'low']);
		assert.equal(r.runs, true, JSON.stringify(cfg));
		assert.deepEqual(r.efforts.map(e => [e.verdict, e.evidence]), [['rejected', "the CLI's model list could not be read"], ['rejected', "the CLI's model list could not be read"]]);
	}
});

test('model-check.test.ts: ModelCheckResult carries exactly the sc4 fields', async () => {
	const allowed = new Set(['checkId', 'family', 'modelId', 'runs', 'inputLimit', 'efforts', 'error']);
	fake({ exec: { 'gpt-gone': { exit: 1, lines: [{ type: 'turn.failed', error: { message: 'no' } }] } } });
	const results = [await check('gpt-new', ['high', 'ultra']), await check('gpt-gone', ['low'])];
	for (const r of results) {
		for (const k of Object.keys(r)) assert.ok(allowed.has(k), `unexpected field ${k}`);
		assert.equal(typeof r.checkId, 'string');
		assert.equal(r.family, 'cli-codex');
		assert.equal(typeof r.runs, 'boolean');
		for (const e of r.efforts) {
			assert.deepEqual(Object.keys(e).sort(), ['effort', 'evidence', 'verdict']);
			assert.ok(['accepted', 'rejected', 'recognised-unconfirmed'].includes(e.verdict));
		}
	}
	assert.equal('error' in results[0]!, false);
	assert.equal(typeof results[1]!.error, 'string');
	// models.check writes nothing: the approved-model store does not exist.
	assert.equal(existsSync(storeFile), false);
});

const claude = (modelId: string, claimedEfforts: unknown, extra: Partial<ModelCheckDeps> = {}): Promise<ModelCheckResult> => check(modelId, claimedEfforts, extra, 'cli-claude');

test('model-check.test.ts: Claude check — recognised-unconfirmed / rejected, never accepted; inputLimit from modelUsage including the alias-vs-canonical key and ambiguous cases', async () => {
	const calls = fake({});
	const r = await claude('claude-new-1', ['xhigh', 'ultra', 'low']);
	assert.equal(r.runs, true);
	assert.equal(r.error, undefined);
	assert.deepEqual(r.inputLimit, { unit: 'tokens', max: 200000 });
	assert.deepEqual(r.efforts.map(e => [e.effort, e.verdict]), [['xhigh', 'recognised-unconfirmed'], ['ultra', 'rejected'], ['low', 'recognised-unconfirmed']]);
	assert.ok(!r.efforts.some(e => e.verdict === 'accepted'), 'no Claude effort is ever accepted');
	assert.equal(r.efforts[0]!.evidence, '`claude --help` lists --effort values: low, medium, high, xhigh, max; no Claude CLI output shows whether claude-new-1 supports xhigh, so only your approval admits it');
	assert.equal(r.efforts[1]!.evidence, '`claude --help` lists --effort values: low, medium, high, xhigh, max; ultra is not one of them');
	assert.deepEqual(calls().map(c => c.args[0]), ['--version', '--help', '--print']);

	// An alias is answered under the canonical id: the single entry is used whatever its key.
	fake({ run: { haiku: { exit: 0, stdout: envelope({ modelUsage: { 'claude-haiku-5-5': { contextWindow: 1000000 } } }) } } });
	const alias = await claude('haiku', ['high']);
	assert.deepEqual(alias.inputLimit, { unit: 'tokens', max: 1000000 });
	assert.match(alias.efforts[0]!.evidence, /; the CLI ran haiku as claude-haiku-5-5$/, 'the evidence names the model the CLI actually ran');
	assert.ok(!r.efforts[0]!.evidence.includes('the CLI ran'), 'no note when the CLI ran the requested id');

	// Several entries: only the one keyed by the requested id counts.
	fake({ run: { 'claude-new-1': { exit: 0, stdout: envelope({ modelUsage: { 'claude-new-1': { contextWindow: 300000 }, 'claude-helper': { contextWindow: 100000 } } }) } } });
	assert.deepEqual((await claude('claude-new-1', [])).inputLimit, { unit: 'tokens', max: 300000 });
	fake({ run: { haiku: { exit: 0, stdout: envelope({ modelUsage: { 'claude-haiku-5-5': { contextWindow: 1000000 }, 'claude-helper': { contextWindow: 100000 } } }) } } });
	const ambiguous = await claude('haiku', []);
	assert.equal(ambiguous.runs, true);
	assert.equal(ambiguous.inputLimit, undefined);

	// A stray non-object entry still makes an alias's usage ambiguous.
	fake({ run: { haiku: { exit: 0, stdout: envelope({ modelUsage: { 'claude-haiku-5-5': { contextWindow: 1000000 }, 'claude-helper': null } }) } } });
	assert.equal((await claude('haiku', [])).inputLimit, undefined);

	for (const modelUsage of [undefined, {}, { 'claude-new-1': {} }, { 'claude-new-1': { contextWindow: 0 } }, { 'claude-new-1': null }]) {
		fake({ run: { 'claude-new-1': { exit: 0, stdout: envelope({ modelUsage }) } } });
		const r2 = await claude('claude-new-1', []);
		assert.equal(r2.runs, true, JSON.stringify(modelUsage));
		assert.equal(r2.inputLimit, undefined, JSON.stringify(modelUsage));
	}

	// The real help wraps the value list onto the description's next line.
	fake({ help: 'Options:\n  --effort <level>                      Effort level for the current session\n                                        (low, medium, high, xhigh, max)\n  --environment <id>   Create a session (in the cloud)\n' });
	assert.deepEqual((await claude('claude-new-1', ['xhigh', 'ultra'])).efforts.map(e => e.verdict), ['recognised-unconfirmed', 'rejected']);

	// A notice line before the envelope does not hide it.
	fake({ run: { 'claude-new-1': { exit: 0, stdout: `[claude-code:notice] something\n${envelope()}\n` } } });
	assert.equal((await claude('claude-new-1', [])).runs, true);
});

test("model-check.test.ts: run protocol (Claude) — is_error with exit 1 refuses; subtype error_max_turns and exit 1 with a success envelope give 'gave unreadable output'", async () => {
	const calls = fake({});
	await claude('claude-new-1', []);
	const run = calls().find(c => c.args[0] === '--print')!;
	assert.deepEqual(run.args, ['--print', '--output-format', 'json', '--model', 'claude-new-1']);
	assert.equal(run.stdin, PROBE_PROMPT);
	for (const c of calls()) assert.equal(realpathSync(c.cwd), realpathSync(cwd));

	fake({ run: { 'claude-gone': { exit: 1, stdout: `[claude-code:unrecognized_model]\n${JSON.stringify({ type: 'result', subtype: 'success', is_error: true, api_error_status: 404, result: 'There is an issue with the selected model (claude-gone).' })}\n` } } });
	const refused = await claude('claude-gone', ['high']);
	assert.equal(refused.runs, false);
	assert.equal(refused.error, 'the claude CLI refused the model: There is an issue with the selected model (claude-gone).');
	assert.equal(refused.efforts[0]?.verdict, 'recognised-unconfirmed', 'effort verdicts are still reported');

	fake({ run: { 'claude-new-1': { exit: 0, stdout: envelope({ subtype: 'error_max_turns' }) } } });
	const maxTurns = await claude('claude-new-1', []);
	assert.equal(maxTurns.runs, false);
	assert.match(maxTurns.error ?? '', /^the claude CLI gave unreadable output: exit 0: /);

	fake({ run: { 'claude-new-1': { exit: 1, stdout: envelope() } } });
	const exit1 = await claude('claude-new-1', []);
	assert.equal(exit1.runs, false);
	assert.match(exit1.error ?? '', /^the claude CLI gave unreadable output: exit 1: /);

	fake({ run: { 'claude-new-1': { exit: 0, stdout: envelope({ result: '' }) } } });
	assert.match((await claude('claude-new-1', [])).error ?? '', /gave unreadable output/, 'an empty result is not a completed run');

	// Several envelopes are ambiguous: a refusal in any of them refuses, otherwise the output is unreadable.
	fake({ run: { 'claude-new-1': { exit: 0, stdout: `${JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: 'model not available' })}\n${envelope()}\n` } } });
	assert.equal((await claude('claude-new-1', [])).error, 'the claude CLI refused the model: model not available');
	fake({ run: { 'claude-new-1': { exit: 0, stdout: `${envelope()}\n${envelope()}\n` } } });
	const twice = await claude('claude-new-1', []);
	assert.equal(twice.runs, false);
	assert.match(twice.error ?? '', /gave unreadable output/);

	fake({ run: { 'claude-new-1': { exit: 0, stdout: 'not json' } } });
	assert.match((await claude('claude-new-1', [])).error ?? '', /gave unreadable output: exit 0: not json/);

	fake({});
	const missing = await claude('claude-new-1', ['high'], { bins: { claude: join(dir, 'no-such-claude') } });
	assert.match(missing.error ?? '', /^the claude CLI could not be reached: .*ENOENT/);
});

test('model-check.test.ts: unreadable `claude --help` with a successful run gives runs:true and every effort rejected', async () => {
	const listOfNextOption = 'Options:\n  --effort <level>   Effort level\n  --mode <m>         Mode (fast, slow)\n';
	for (const cfg of [{ help: 'Usage: claude [options]\n  --model <model>\n' }, { help: HELP, helpExit: 1 }, { help: '' }, { help: listOfNextOption }]) {
		fake(cfg);
		const r = await claude('claude-new-1', ['high', 'max']);
		assert.equal(r.runs, true, JSON.stringify(cfg));
		assert.deepEqual(r.efforts.map(e => [e.verdict, e.evidence]), [['rejected', "the CLI's --effort values could not be read"], ['rejected', "the CLI's --effort values could not be read"]]);
	}
});

// ── decisions ───────────────────────────────────────────────────────────────

const storeDoc = (): { version: number; profiles: ApprovedProfile[] } => JSON.parse(readFileSync(storeFile, 'utf8'));

/** A run stub answering like the fake codex, without spawning. */
const stubRun: NonNullable<ModelCheckDeps['run']> = async (_c, args) => ({
	stdout: args[0] === '--version' ? 'codex-cli 9.9.9\n' : args[0] === 'debug' ? JSON.stringify(LIST) : OK_STREAM.lines.map(l => JSON.stringify(l)).join('\n'),
	stderr: '', exitCode: 0, timedOut: false, durationMs: 0,
});

test('model-check.test.ts: decisions — guards, approved/rejected profiles, consumed and evicted checks', async () => {
	fake({ exec: { 'gpt-gone': { exit: 1, lines: [{ type: 'turn.failed', error: { message: 'model_not_found' } }] } } });
	assert.deepEqual(await approveCheck({ checkId: 'nope', efforts: [] }, deps()), { ok: false, reason: 'unknown-check', detail: 'no pending check nope; run models.check again' });
	assert.equal((await rejectCheck({}, deps()) as { reason: string }).reason, 'unknown-check');

	const r = await check('gpt-new', ['high', 'ultra']);
	const refusedEfforts: Array<[unknown, RegExp]> = [
		[['ultra'], /ultra was rejected: `codex debug models` lists gpt-new/],
		[['medium'], /medium was not claimed in check/],
		['high', /efforts must be an array/],
		[[1], /efforts must be an array/],
		[undefined, /efforts must be an array/],
	];
	for (const [efforts, detail] of refusedEfforts) {
		const d = await approveCheck({ checkId: r.checkId, efforts }, deps());
		assert.equal(d.ok, false);
		assert.equal((d as { reason: string }).reason, 'invalid-efforts', JSON.stringify(efforts));
		assert.match((d as { detail: string }).detail, detail);
	}
	assert.equal(existsSync(storeFile), false, 'refused decisions write nothing');

	const gone = await check('gpt-gone', ['high']);
	assert.deepEqual(await approveCheck({ checkId: gone.checkId, efforts: [] }, deps()), { ok: false, reason: 'model-did-not-run', detail: 'the codex CLI refused the model: model_not_found' });
	assert.equal(existsSync(storeFile), false);

	assert.deepEqual(await approveCheck({ checkId: r.checkId, efforts: ['high', 'high'] }, deps()), { ok: true, restartRequired: true });
	const approved = storeDoc().profiles[0]!;
	assert.deepEqual({ ...approved, decidedAt: '' }, { family: 'cli-codex', modelId: 'gpt-new', status: 'approved', efforts: ['high'], decidedAt: '', cliVersion: 'codex-cli 9.9.9' });
	assert.ok(!Number.isNaN(Date.parse(approved.decidedAt)));
	assert.equal((await approveCheck({ checkId: r.checkId, efforts: ['high'] }, deps()) as { reason: string }).reason, 'unknown-check', 'a decided check is consumed');

	// A check whose model did not run can still be rejected.
	assert.deepEqual(await rejectCheck({ checkId: gone.checkId }, deps()), { ok: true, restartRequired: true });
	assert.deepEqual({ ...storeDoc().profiles[1]!, decidedAt: '' }, { family: 'cli-codex', modelId: 'gpt-gone', status: 'rejected', efforts: [], decidedAt: '', cliVersion: 'codex-cli 9.9.9' });
	assert.equal((await rejectCheck({ checkId: gone.checkId }, deps()) as { reason: string }).reason, 'unknown-check');

	// A Claude approval carries the check's input limit and CLI version.
	fake({});
	const c = await check('claude-new-1', ['xhigh', 'ultra'], {}, 'cli-claude');
	assert.equal((await approveCheck({ checkId: c.checkId, efforts: ['ultra'] }, deps()) as { reason: string }).reason, 'invalid-efforts');
	assert.deepEqual(await approveCheck({ checkId: c.checkId, efforts: ['xhigh'] }, deps()), { ok: true, restartRequired: true });
	assert.deepEqual({ ...storeDoc().profiles[2]!, decidedAt: '' }, { family: 'cli-claude', modelId: 'claude-new-1', status: 'approved', efforts: ['xhigh'], inputLimit: { unit: 'tokens', max: 200000 }, decidedAt: '', cliVersion: '2.1.310 (Claude Code)' });

	// The 33rd check evicts the oldest.
	const ids: string[] = [];
	for (let i = 0; i < 33; i++) ids.push((await check(`gpt-n${i}`, [], { run: stubRun })).checkId);
	assert.equal((await rejectCheck({ checkId: ids[0] }, deps()) as { reason: string }).reason, 'unknown-check');
	assert.deepEqual(await rejectCheck({ checkId: ids[1] }, deps()), { ok: true, restartRequired: true });
	assert.deepEqual(await rejectCheck({ checkId: ids[32] }, deps()), { ok: true, restartRequired: true });
});

test('model-check.test.ts: store write — created, appended verbatim, write-failed for malformed / versionless / string / version-2 stores and a failing rename', async () => {
	// A missing store and directory are created.
	const nested = join(dir, 'home', '.insrc', 'approved-models.json');
	const a = await check('gpt-a1', [], { run: stubRun });
	assert.deepEqual(await rejectCheck({ checkId: a.checkId }, deps({ storePath: nested })), { ok: true, restartRequired: true });
	assert.equal(JSON.parse(readFileSync(nested, 'utf8')).profiles.length, 1);
	assert.equal(existsSync(`${nested}.tmp`), false);
	rmSync(join(dir, 'home'), { recursive: true, force: true });

	// Existing entries, including ones the reader skips, and other top-level keys are kept.
	const existing = { version: 1, note: 'kept', profiles: [
		{ family: 'cli-codex', modelId: 'gpt-old', status: 'approved', efforts: ['low'], decidedAt: '2026-01-01T00:00:00Z', cliVersion: '1' },
		{ family: 'cli-codex', modelId: '', status: 'bogus' },
		'not even an object',
	] };
	writeFileSync(storeFile, JSON.stringify(existing));
	const b = await check('gpt-b1', [], { run: stubRun });
	assert.equal((await approveCheck({ checkId: b.checkId, efforts: [] }, deps())).ok, true);
	const after = storeDoc() as unknown as typeof existing;
	assert.equal(after.note, 'kept');
	assert.deepEqual(after.profiles.slice(0, 3), existing.profiles);
	assert.equal((after.profiles[3] as unknown as ApprovedProfile).modelId, 'gpt-b1');

	// Stores that are not { version: 1, profiles[] } are never overwritten; the check stays pending.
	const bad: Array<[string, RegExp]> = [
		['not json', /is not a \{ version, profiles\[\] \} document/],
		['{"version":1,"profiles":{}}', /is not a \{ version, profiles\[\] \} document/],
		['{"profiles":[]}', /unsupported version null/],
		['{"version":"broken","profiles":[]}', /unsupported version "broken"/],
		['{"version":2,"profiles":[]}', /unsupported version 2/],
	];
	const c = await check('gpt-c1', [], { run: stubRun });
	for (const [bytes, reason] of bad) {
		writeFileSync(storeFile, bytes);
		const d = await approveCheck({ checkId: c.checkId, efforts: [] }, deps());
		assert.equal((d as { reason: string }).reason, 'write-failed', bytes);
		assert.match((d as { detail: string }).detail, reason);
		assert.equal(readFileSync(storeFile, 'utf8'), bytes, 'previous bytes unchanged');
		assert.equal(existsSync(`${storeFile}.tmp`), false);
	}

	// A failing rename leaves the previous bytes and no temp file.
	const before = JSON.stringify({ version: 1, profiles: [] });
	writeFileSync(storeFile, before);
	const failRename = (): void => { throw new Error('EXDEV: rename failed'); };
	const d = await approveCheck({ checkId: c.checkId, efforts: [] }, deps({ rename: failRename }));
	assert.deepEqual(d, { ok: false, reason: 'write-failed', detail: 'the approved-model store could not be written: EXDEV: rename failed' });
	assert.equal(readFileSync(storeFile, 'utf8'), before);
	assert.equal(existsSync(`${storeFile}.tmp`), false);

	// A read-only directory: no store is created and nothing is left behind.
	const ro = join(dir, 'readonly');
	mkdirSync(ro);
	chmodSync(ro, 0o555);
	try {
		const roStore = join(ro, 'approved-models.json');
		assert.equal((await approveCheck({ checkId: c.checkId, efforts: [] }, deps({ storePath: roStore })) as { reason: string }).reason, 'write-failed');
		assert.equal(existsSync(roStore), false);
		assert.equal(existsSync(`${roStore}.tmp`), false);
	} finally { chmodSync(ro, 0o755); }

	// The check survived every failure and is decided once the store is writable.
	assert.deepEqual(await approveCheck({ checkId: c.checkId, efforts: [] }, deps()), { ok: true, restartRequired: true });
	assert.equal(storeDoc().profiles.length, 1);
});

test('model-check.test.ts: after unreadable effort discovery approve with an effort is invalid-efforts and approve with [] succeeds', async () => {
	fake({ models: 'not json' });
	const r = await check('gpt-new', ['high']);
	assert.equal(r.runs, true);
	assert.match((await approveCheck({ checkId: r.checkId, efforts: ['high'] }, deps()) as { detail: string }).detail, /high was rejected: the CLI's model list could not be read/);
	assert.deepEqual(await approveCheck({ checkId: r.checkId, efforts: [] }, deps()), { ok: true, restartRequired: true });
	assert.deepEqual(storeDoc().profiles[0]!.efforts, []);

	fake({ help: 'no effort flag here' });
	const c = await check('claude-new-1', ['max'], {}, 'cli-claude');
	assert.equal((await approveCheck({ checkId: c.checkId, efforts: ['max'] }, deps()) as { reason: string }).reason, 'invalid-efforts');
	assert.deepEqual(await approveCheck({ checkId: c.checkId, efforts: [] }, deps()), { ok: true, restartRequired: true });
});

test('model-check.test.ts: DecisionResult shapes; each written profile passes profileProblem and reads back through buildModelRegistry and getModelRegistry', async () => {
	fake({ exec: { 'gpt-gone': { exit: 1, lines: [{ type: 'turn.failed', error: { message: 'no' } }] } } });
	const ok = await check('gpt-new', ['high', 'low']);
	const gone = await check('gpt-gone', []);
	const results: DecisionResult[] = [
		await approveCheck({ checkId: 'missing' }, deps()),
		await approveCheck({ checkId: gone.checkId, efforts: [] }, deps()),
		await approveCheck({ checkId: ok.checkId, efforts: ['ultra'] }, deps()),
		await approveCheck({ checkId: ok.checkId, efforts: ['high'] }, deps()),
		await rejectCheck({ checkId: gone.checkId }, deps()),
	];
	for (const d of results) {
		if (d.ok) assert.deepEqual(Object.keys(d).sort(), ['ok', 'restartRequired']);
		else {
			assert.deepEqual(Object.keys(d).sort(), ['detail', 'ok', 'reason']);
			assert.ok(['unknown-check', 'model-did-not-run', 'invalid-efforts', 'write-failed'].includes(d.reason));
			assert.ok(d.detail.length > 0);
		}
	}
	assert.deepEqual(results.map(d => (d.ok ? 'ok' : d.reason)), ['unknown-check', 'model-did-not-run', 'invalid-efforts', 'ok', 'ok']);

	const profiles = storeDoc().profiles;
	for (const p of profiles) assert.equal(profileProblem(p), undefined, JSON.stringify(p));

	const built = buildModelRegistry(FIXTURE, profiles);
	const approved = built.models('cli-codex').find(m => m.id === 'gpt-new');
	assert.equal(approved?.source, 'user-approved');
	assert.deepEqual(approved?.efforts, ['high']);
	assert.deepEqual(built.rejected('cli-codex'), ['gpt-gone']);

	_resetModelRegistryForTests();
	const live = getModelRegistry();
	assert.equal(live.find('cli-codex', 'gpt-new')?.source, 'user-approved');
	assert.deepEqual(live.find('cli-codex', 'gpt-new')?.efforts, ['high']);
	assert.deepEqual(live.rejected('cli-codex'), ['gpt-gone']);
});

// ── readVibeExportEvidence (s5/t2) ──────────────────────────────────────────

test("readVibeExportEvidence returns activeModel/outcome/errorMessage from a well-formed export.json", async () => {
	const files = new Map([[join('/exp', 'export.json'), JSON.stringify({
		outcome: 'deadline', config: { active_model: 'mistral-medium-latest' }, error: 'the probe timed out',
	})]]);
	const readFile = async (p: string): Promise<string> => { const t = files.get(p); if (t === undefined) throw new Error('ENOENT'); return t; };
	assert.deepEqual(await readVibeExportEvidence('/exp', readFile), {
		activeModel: 'mistral-medium-latest', outcome: 'deadline', errorMessage: 'the probe timed out',
	});
	// error as an object carrying its own string `message` is read the same way.
	files.set(join('/exp', 'export.json'), JSON.stringify({ outcome: 'ok', error: { message: 'nested message' } }));
	assert.deepEqual(await readVibeExportEvidence('/exp', readFile), { outcome: 'ok', errorMessage: 'nested message' });
});

test('readVibeExportEvidence returns all three fields undefined for a missing, unreadable or unparseable export.json, never throwing', async () => {
	const missing = async (): Promise<string> => { throw new Error('ENOENT: no such file'); };
	assert.deepEqual(await readVibeExportEvidence('/missing', missing), {});

	const malformed = async (): Promise<string> => '{ not json';
	assert.deepEqual(await readVibeExportEvidence('/malformed', malformed), {});

	const notAnObject = async (): Promise<string> => JSON.stringify([1, 2, 3]);
	assert.deepEqual(await readVibeExportEvidence('/array', notAnObject), {});

	// outcome/activeModel fields present but the wrong type are never coerced
	// into a fabricated value -- but an `error` field present in neither the
	// string nor { message } shape is NOT equivalent to no error at all
	// (review r3, 979e48be8): its mere presence must still surface as a
	// (placeholder) errorMessage, never silently dropped.
	const wrongTypes = async (): Promise<string> => JSON.stringify({ outcome: 42, config: { active_model: null }, error: 7 });
	assert.deepEqual(await readVibeExportEvidence('/wrong-types', wrongTypes), { errorMessage: 'the export reported an error of an unrecognized shape' });

	// `error: null` and `error` entirely absent are both genuinely "no error".
	const nullError = async (): Promise<string> => JSON.stringify({ outcome: 'finished', error: null });
	assert.deepEqual(await readVibeExportEvidence('/null-error', nullError), { outcome: 'finished' });
});

test("readVibeExportEvidence's stopReason field is three-state: a string is read, an explicit null is CONFIRMED absence, the key's outright absence is UNCONFIRMED (review r5), and a wrong type is a disqualifying placeholder that still preserves every OTHER field", async () => {
	const withReason = async (): Promise<string> => JSON.stringify({ outcome: 'finished', stop_reason: 'max_turns' });
	assert.deepEqual(await readVibeExportEvidence('/with-reason', withReason), { outcome: 'finished', stopReason: 'max_turns' });

	const nullReason = async (): Promise<string> => JSON.stringify({ outcome: 'finished', stop_reason: null });
	assert.deepEqual(await readVibeExportEvidence('/null-reason', nullReason), { outcome: 'finished', stopReason: null });

	// Review r5: the field's outright ABSENCE is distinct from an explicit
	// null -- every real export.json this Story has captured carries the key
	// explicitly, so a missing key is never confirmed-clean, and must stay
	// undefined (NOT null) so vibeRunSucceeded's stricter `=== null` check
	// correctly refuses it.
	const noReasonKey = async (): Promise<string> => JSON.stringify({ outcome: 'finished' });
	assert.deepEqual(await readVibeExportEvidence('/no-reason-key', noReasonKey), { outcome: 'finished' });

	// Review r4 (236ad2b6a): a stop_reason present but neither a string nor
	// the live-confirmed null (e.g. a stray number) must NEVER be coerced to
	// the same undefined as a confirmed-clean null. The gate's OWN validate
	// pass on this fix's first attempt (which distrusted the whole export)
	// then found THAT discarded other perfectly readable fields too
	// (outcome, activeModel, errorMessage), losing a genuine case-1 refusal
	// or liveness mismatch report that happened to co-occur -- so the fix
	// now yields a disqualifying PLACEHOLDER stopReason instead, while every
	// other field is still read normally from the same export.
	const numericReason = async (): Promise<string> => JSON.stringify({ outcome: 'finished', stop_reason: 42, config: { active_model: 'm' } });
	assert.deepEqual(await readVibeExportEvidence('/numeric-reason', numericReason), { outcome: 'finished', activeModel: 'm', stopReason: 'an unrecognized stop_reason value' });

	const objectReason = async (): Promise<string> => JSON.stringify({ outcome: 'finished', stop_reason: { code: 'x' }, config: { active_model: 'm' } });
	assert.deepEqual(await readVibeExportEvidence('/object-reason', objectReason), { outcome: 'finished', activeModel: 'm', stopReason: 'an unrecognized stop_reason value' });

	// The co-occurring case the gate's finding specifically reproduced: an
	// invalid stop_reason alongside an error that NAMES a claimed effort
	// must still surface that error, so case 1's deterministic refusal check
	// (which reads errorMessage/outcome directly) is never blinded by it.
	const withNamedEffortError = async (): Promise<string> => JSON.stringify({ outcome: 'finished', stop_reason: 42, error: 'high is unsupported', config: { active_model: 'm' } });
	assert.deepEqual(await readVibeExportEvidence('/named-effort-error', withNamedEffortError), { outcome: 'finished', activeModel: 'm', stopReason: 'an unrecognized stop_reason value', errorMessage: 'high is unsupported' });
});

// ── vibeThinkingDowngradeWarning (s5/t3) ────────────────────────────────────
// Live-confirmed against the installed vibe 3.1.4 binary (2026-11-29): a
// `--thinking` value outside its own known enum makes the run proceed
// without any thinking level, exit 0, with a clean export.json 'finished'
// outcome -- the stderr line below is the ONLY observable evidence.

test('vibeThinkingDowngradeWarning returns true for stderr containing the live-confirmed downgrade wording naming the exact claimed effort', () => {
	const stderr = "Model 'mistral-medium-latest': the Mistral client cannot send thinking 'ultra-max', so its requests go without a thinking level (it sends off, low, medium, high, xhigh, max, minimal). Pick another thinking level.\n";
	assert.equal(vibeThinkingDowngradeWarning(stderr, 'ultra-max'), true);
	// Live-confirmed against a second model/effort pair, same template.
	const stderr2 = "Model 'zai-glm-5-3': the Mistral client cannot send thinking 'crazy-level', so its requests go without a thinking level (it sends off, low, medium, high, xhigh, max, minimal). Pick another thinking level.\n";
	assert.equal(vibeThinkingDowngradeWarning(stderr2, 'crazy-level'), true);
});

test("vibeThinkingDowngradeWarning returns false for unrelated stderr or a different effort's downgrade wording", () => {
	assert.equal(vibeThinkingDowngradeWarning('Reading API keys from the system keyring (set them as environment variables to skip this)\n', 'ultra-max'), false);
	assert.equal(vibeThinkingDowngradeWarning('', 'ultra-max'), false);
	// The SAME warning template, but naming a DIFFERENT effort than the one claimed here.
	const stderr = "Model 'mistral-medium-latest': the Mistral client cannot send thinking 'ultra-max', so its requests go without a thinking level (it sends off, low, medium, high, xhigh, max, minimal). Pick another thinking level.\n";
	assert.equal(vibeThinkingDowngradeWarning(stderr, 'crazy-level'), false);
	// A regex-special character in the claimed effort must be treated literally, not as a pattern.
	assert.equal(vibeThinkingDowngradeWarning("cannot send thinking 'medium.high'", 'medium'), false);
});

// ── vibeActiveModelMatches (s5/t4) ──────────────────────────────────────────
// (The positive, real-rename-pair case lives in model-catalog-asset.test.ts,
// against the actual shipped catalog -- this file's own catalog dir is
// overridden to a synthetic FIXTURE for its other tests.)

test('vibeActiveModelMatches returns false for a genuine model substitution the catalog does not declare as an alias', () => {
	const substitutionFixture = {
		version: 1,
		defaultFamily: 'cli-claude',
		families: [
			{ id: 'cli-claude', cliKind: 'claude', displayName: 'Claude', models: [{ id: 'claude-a', efforts: [] }], tierDefaults: { core: { model: 'claude-a' }, mid: { model: 'claude-a' }, cheap: { model: 'claude-a' } }, summariserModel: 'claude-a' },
			{ id: 'cli-codex', cliKind: 'codex', displayName: 'Codex', models: [{ id: 'gpt-a', efforts: [] }], tierDefaults: { core: { model: 'gpt-a' }, mid: { model: 'gpt-a' }, cheap: { model: 'gpt-a' } }, summariserModel: 'gpt-a' },
			{ id: 'ollama', displayName: 'Ollama', models: [{ id: 'o:1', efforts: [] }], toolLoopModel: 'o:1' },
			{ id: 'ollama-claude', cliKind: 'claude', host: 'ollama', displayName: 'Claude on Ollama', models: [{ id: 'glm:cloud', efforts: [], hosting: 'cloud' }] },
			{
				id: 'cli-vibe', cliKind: 'vibe', displayName: 'Vibe',
				models: [{ id: 'mistral-medium-latest', aliases: ['mistral-vibe-cli-latest'], efforts: [] }, { id: 'zai-glm-5-3', efforts: [] }],
				tierDefaults: { core: { model: 'mistral-medium-latest' }, mid: { model: 'mistral-medium-latest' }, cheap: { model: 'zai-glm-5-3' } },
				summariserModel: 'zai-glm-5-3',
			},
		],
	} as unknown as ModelDefinitionsFile;
	const substitutionRegistry = buildModelRegistry(substitutionFixture, []);
	// zai-glm-5-3 is a REAL, catalogued model -- but never declared as an alias
	// of mistral-vibe-cli-latest, so observing it when that id was requested is
	// a genuine substitution, never a false positive via the catalog's own data.
	assert.equal(vibeActiveModelMatches('mistral-vibe-cli-latest', 'zai-glm-5-3', substitutionRegistry), false);
	// A requested id the catalog does not list at all, observed against a real model.
	assert.equal(vibeActiveModelMatches('not-in-catalog', 'mistral-medium-latest', substitutionRegistry), false);
});

// ── checkVibe's per-effort probe loop (s5/t5) ───────────────────────────────
// `deps.run` is injected directly as a plain function (checkModel's own Run
// seam) -- no real subprocess, no FAKE_CLI_CONFIG script. Each scripted call
// writes its own export.json to the `--output-dir` the real code passes.

interface VibeCallSpec {
	readonly exitCode?: number;
	readonly stdout?: string;
	readonly stderr?: string;
	readonly timedOut?: boolean;
	readonly spawnError?: string;
	readonly sleepMs?: number;
	/** Written to <output-dir>/export.json; omit for no file at all (ENOENT), null for malformed JSON. */
	readonly exportJson?: Record<string, unknown> | null;
}

/** `--version` is answered directly, outside the script, and never consumes
 *  a script slot. script[0] is the model-liveness probe; script[1+] are the
 *  per-claimed-effort probes, in claimed order. */
function fakeVibeRun(script: readonly VibeCallSpec[]): ModelCheckDeps['run'] {
	let i = 0;
	return async (_bin: string, args: readonly string[]): Promise<import('../../shared/process-group.js').ProcessGroupResult> => {
		if (args[0] === '--version') return { exitCode: 0, stdout: 'vibe 3.1.4\n', stderr: '', timedOut: false, durationMs: 1 };
		const idx = i++;
		const spec = script[idx] ?? {};
		if (spec.sleepMs !== undefined) await new Promise(r => setTimeout(r, spec.sleepMs));
		const outDirIdx = args.indexOf('--output-dir');
		if (outDirIdx >= 0 && spec.exportJson !== undefined) {
			const dir = args[outDirIdx + 1] as string;
			writeFileSync(join(dir, 'export.json'), spec.exportJson === null ? '{ not json' : JSON.stringify(spec.exportJson));
		}
		return {
			exitCode: spec.exitCode ?? 0, stdout: spec.stdout ?? '', stderr: spec.stderr ?? '',
			timedOut: spec.timedOut ?? false, durationMs: 1,
			...(spec.spawnError !== undefined ? { spawnError: spec.spawnError } : {}),
		};
	};
}

const vibeModelId = 'vibe-new-preview'; // deliberately uncatalogued (checkModel's own entry refuses a listed id/alias)
// Review r5: every real export.json this Story has captured carries an
// EXPLICIT stop_reason (null on a clean run), so this "genuinely successful"
// fixture must include it explicitly too -- an omitted key is no longer
// treated the same as a confirmed-clean null (see vibeRunSucceeded).
const liveExport = (activeModel = vibeModelId): Record<string, unknown> => ({ outcome: 'finished', stop_reason: null, config: { active_model: activeModel } });
async function checkVibeWith(script: readonly VibeCallSpec[], claimedEfforts: readonly string[], timeoutMs = 60_000): Promise<ModelCheckResult> {
	const r = await checkModel({ family: 'cli-vibe', modelId: vibeModelId, claimedEfforts }, { run: fakeVibeRun(script), registry, timeoutMs });
	assert.ok(!('recoverable' in r), 'not an InvalidParams');
	return r as ModelCheckResult;
}

test("An effort never probed (deadline exhausted before its turn) is classified 'rejected' with evidence naming the exhausted budget", async () => {
	// Liveness probe (call 1) returns instantly; the first effort's own probe
	// (call 2) sleeps past the whole shared budget. The deadline bounds the
	// whole phase's RESULTS, not merely which probes get to start: 'high'
	// itself overran the budget (its own result arrived after the deadline),
	// so it is ALSO rejected, not merely 'low' (whose turn never starts at all).
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { exportJson: liveExport(), sleepMs: 40 }],
		['high', 'low'],
		20,
	);
	assert.equal(result.runs, true);
	const high = result.efforts.find(e => e.effort === 'high')!;
	const low = result.efforts.find(e => e.effort === 'low')!;
	assert.equal(high.verdict, 'rejected', "the first effort's own result arrived after the shared deadline had already passed");
	assert.match(high.evidence, /deadline/i);
	assert.equal(low.verdict, 'rejected');
	assert.match(low.evidence, /deadline/i);
	assert.match(low.evidence, /low/);
});

test("an effort probe that is still queued behind another concurrent check's own slow call when the shared daemon-wide serial() chain finally reaches it, with the shared deadline ALREADY exhausted by the time it is spawned, is classified 'rejected' with evidence naming the exhausted deadline, not a generic timeout (review r3, 979e48be8: the loop's own pre-check only catches exhaustion at loop-entry, never exhaustion while already queued behind SOMEONE ELSE's concurrent call on the one daemon-wide chain)", async () => {
	const slow = checkModel(
		{ family: 'cli-vibe', modelId: 'vibe-race-a', claimedEfforts: ['high'] },
		{ run: fakeVibeRun([{ exportJson: liveExport('vibe-race-a') }, { exportJson: liveExport('vibe-race-a'), sleepMs: 300 }]), registry, timeoutMs: 10_000 },
	);
	const result = await checkVibeWith([{ exportJson: liveExport() }, { exportJson: liveExport() }], ['high'], 5);
	await slow;
	assert.equal(result.runs, true);
	assert.equal(result.efforts[0]!.verdict, 'rejected');
	assert.match(result.efforts[0]!.evidence, /deadline/i);
	assert.doesNotMatch(result.efforts[0]!.evidence, /timed out after \d+ s$/, 'must name the exhausted deadline, not fall back to the generic per-call timeout wording');
});

test("an effort whose probe starts before the shared deadline but returns a genuinely successful result WELL within budget is still classified 'recognised-unconfirmed' -- the post-probe deadline check does not reject fast, on-time results", async () => {
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { exportJson: liveExport() }],
		['high'],
		20_000,
	);
	assert.equal(result.efforts[0]!.verdict, 'recognised-unconfirmed');
});

test("An effort probe that is unreachable, times out, or returns a malformed export with no completion evidence is classified 'rejected'", async () => {
	const result = await checkVibeWith(
		[
			{ exportJson: liveExport() }, // liveness
			{ spawnError: 'ENOENT' },      // 'unreachable' effort: spawn failure
			{ timedOut: true },            // 'timedout' effort: genuinely timed out
			{ exportJson: {} },            // 'malformed' effort: no outcome/error field at all
			{ exportJson: { outcome: 'infrastructure_failure', error: 'backend unavailable' } }, // completed, but a FAILURE-class outcome naming no specific effort
		],
		['unreachable', 'timedout', 'malformed', 'failed'],
	);
	assert.equal(result.runs, true);
	const unreachableEffort = result.efforts.find(e => e.effort === 'unreachable')!;
	const timedout = result.efforts.find(e => e.effort === 'timedout')!;
	const malformed = result.efforts.find(e => e.effort === 'malformed')!;
	const failed = result.efforts.find(e => e.effort === 'failed')!;
	assert.equal(unreachableEffort.verdict, 'rejected');
	assert.match(unreachableEffort.evidence, /no usable run/);
	assert.equal(timedout.verdict, 'rejected');
	assert.match(timedout.evidence, /no usable run/);
	assert.equal(malformed.verdict, 'rejected');
	assert.match(malformed.evidence, /no usable run|no completion evidence/);
	assert.equal(failed.verdict, 'rejected', 'a completed-but-failure-class outcome is never recognised-unconfirmed just because it names no specific effort');
	assert.match(failed.evidence, /no usable run/);
});

test("A claimed effort whose probe completes with the model confirmed and neither refusal signal present is classified 'recognised-unconfirmed' -- and ONLY this case produces that verdict", async () => {
	const result = await checkVibeWith(
		[
			{ exportJson: liveExport() }, // liveness
			{ exportJson: liveExport(), stdout: 'OK' },                                    // 'genuine': outcome 'finished', no refusal signal -> the ONE positive case
			{ exportJson: { error: 'backend unavailable' } },                              // 'errorOnly': an error present but no 'finished' outcome
			{ exportJson: { outcome: 'infrastructure_failure' } },                          // 'failureOutcome': completed, but not the success value
			{ exportJson: liveExport('some-other-model') },                                 // 'substituted': outcome 'finished', but a DIFFERENT active_model for THIS probe
		],
		['genuine', 'errorOnly', 'failureOutcome', 'substituted'],
	);
	assert.equal(result.runs, true);
	assert.equal(result.efforts.length, 4);
	const genuine = result.efforts.find(e => e.effort === 'genuine')!;
	const errorOnly = result.efforts.find(e => e.effort === 'errorOnly')!;
	const failureOutcome = result.efforts.find(e => e.effort === 'failureOutcome')!;
	const substituted = result.efforts.find(e => e.effort === 'substituted')!;
	assert.equal(genuine.verdict, 'recognised-unconfirmed');
	assert.doesNotMatch(genuine.evidence, /not checked/);
	// Negative proof of exclusivity: neither a bare error, a non-'finished'
	// outcome, nor a per-effort model substitution -- despite the probe
	// having genuinely completed with a 'finished' outcome in the last case
	// -- is ever classified 'recognised-unconfirmed'.
	assert.equal(errorOnly.verdict, 'rejected');
	assert.equal(failureOutcome.verdict, 'rejected');
	assert.equal(substituted.verdict, 'rejected', "a per-effort model substitution is never recognised-unconfirmed merely because the EARLIER liveness probe confirmed the model");
	assert.match(substituted.evidence, /substitution|some-other-model/);
	// No verdict anywhere in this suite's own named tests is ever 'accepted' --
	// EffortVerdict's own type excludes it from being produced by checkVibe at all.
	assert.ok(result.efforts.every(e => e.verdict !== 'accepted'));
});

test("A claimed effort whose stderr matches vibeThinkingDowngradeWarning, or whose export outcome/errorMessage names the effort, is classified 'rejected' via the deterministic-refusal path (case 1)", async () => {
	const result = await checkVibeWith(
		[
			{ exportJson: liveExport() }, // liveness
			// A clean, successful-looking export (outcome 'finished', no error) --
			// WOULD look like case 3 (recognised-unconfirmed) on export evidence
			// alone. The stderr downgrade warning must still win.
			{ exportJson: liveExport(), stderr: "Model 'vibe-new-preview': the Mistral client cannot send thinking 'crazy-level', so its requests go without a thinking level (it sends off, low, medium, high, xhigh, max, minimal). Pick another thinking level.\n" },
			// The export's own error explicitly names the claimed effort.
			{ exportJson: { outcome: 'infrastructure_failure', error: "reasoning_effort 'xhigh' is not supported for this model" } },
			// The export's own OUTCOME string (not error) names the claimed effort, with no error field at all.
			{ exportJson: { outcome: "rejected_effort_medium" } },
		],
		['crazy-level', 'xhigh', 'medium'],
	);
	assert.equal(result.runs, true);
	const crazy = result.efforts.find(e => e.effort === 'crazy-level')!;
	const xhigh = result.efforts.find(e => e.effort === 'xhigh')!;
	const medium = result.efforts.find(e => e.effort === 'medium')!;
	assert.equal(crazy.verdict, 'rejected');
	assert.match(crazy.evidence, /downgrad/i);
	assert.equal(xhigh.verdict, 'rejected');
	assert.match(xhigh.evidence, /xhigh/);
	assert.equal(medium.verdict, 'rejected');
	assert.match(medium.evidence, /medium/);
});

test("The model-liveness gate reports runs:false with an error naming the mismatch, and every claimed effort 'rejected' via the notChecked-style wording, when vibeActiveModelMatches is false or readVibeExportEvidence reports no success-class outcome", async () => {
	// Mismatch: the observed active_model is a genuinely different model.
	const mismatch = await checkVibeWith([{ exportJson: liveExport('some-other-model') }], ['high', 'low']);
	assert.equal(mismatch.runs, false);
	assert.match(mismatch.error ?? '', /some-other-model/);
	for (const e of mismatch.efforts) { assert.equal(e.verdict, 'rejected'); assert.equal(e.evidence, 'not checked: the CLI could not be reached'); }

	// Mismatch co-occurring with a failure-class outcome: the mismatch is
	// never swallowed by the other, co-occurring failure reason.
	_resetModelChecksForTests();
	const both = await checkVibeWith([{ exportJson: { outcome: 'infrastructure_failure', config: { active_model: 'some-other-model' } } }], ['high']);
	assert.equal(both.runs, false);
	assert.match(both.error ?? '', /some-other-model/);
	assert.match(both.error ?? '', /infrastructure_failure|not finish/);

	// A TIMED-OUT liveness probe that still flushed a readable export.json
	// naming a different active_model before being killed: the mismatch is
	// still reported, never swallowed by the co-occurring timeout reason.
	_resetModelChecksForTests();
	const timedOutMismatch = await checkVibeWith([{ timedOut: true, exportJson: liveExport('some-other-model') }], ['high']);
	assert.equal(timedOutMismatch.runs, false);
	assert.match(timedOutMismatch.error ?? '', /some-other-model/);
	assert.match(timedOutMismatch.error ?? '', /could not be reached|timed out/);

	// A failure-class outcome with its own error present: not a clean success.
	_resetModelChecksForTests();
	const noOutcome = await checkVibeWith([{ exportJson: { outcome: 'infrastructure_failure', error: 'backend unavailable' } }], ['high']);
	assert.equal(noOutcome.runs, false);
	assert.match(noOutcome.error ?? '', /backend unavailable/);
	assert.deepEqual(noOutcome.efforts, [{ effort: 'high', verdict: 'rejected', evidence: 'not checked: the CLI could not be reached' }]);

	// No outcome field at all (a malformed/empty export): no success-class
	// outcome to confirm liveness from, whatever the reason.
	_resetModelChecksForTests();
	const empty = await checkVibeWith([{ exportJson: {} }], ['high']);
	assert.equal(empty.runs, false);
	assert.deepEqual(empty.efforts, [{ effort: 'high', verdict: 'rejected', evidence: 'not checked: the CLI could not be reached' }]);

	// A failure-class outcome ('infrastructure_failure', not 'finished') with
	// NO error field and a MATCHING active_model: the model genuinely ran, but
	// the run itself did not succeed -- never a confirmed liveness success
	// merely because no error field happened to be present.
	_resetModelChecksForTests();
	const failedButMatched = await checkVibeWith([{ exportJson: { outcome: 'infrastructure_failure', config: { active_model: vibeModelId } } }], ['high']);
	assert.equal(failedButMatched.runs, false);
	assert.match(failedButMatched.error ?? '', /infrastructure_failure|not finish/);
	assert.deepEqual(failedButMatched.efforts, [{ effort: 'high', verdict: 'rejected', evidence: 'not checked: the CLI could not be reached' }]);
});

test("A model-liveness probe that exits nonzero never counts as affirmative evidence, even alongside an export.json that otherwise looks like a finished, matching, error-free run", async () => {
	const result = await checkVibeWith([{ exitCode: 2, exportJson: liveExport() }], ['high']);
	assert.equal(result.runs, false);
	assert.match(result.error ?? '', /exited 2/);
	assert.deepEqual(result.efforts, [{ effort: 'high', verdict: 'rejected', evidence: 'not checked: the CLI could not be reached' }]);
});

test("An effort export reporting outcome:'finished' alongside a generic, effort-agnostic export error is never classified 'recognised-unconfirmed' -- a contradictory export is never affirmative evidence just because its text doesn't happen to name the claimed effort", async () => {
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { exportJson: { outcome: 'finished', error: 'backend unavailable', config: { active_model: vibeModelId } } }],
		['high'],
	);
	assert.equal(result.runs, true);
	assert.equal(result.efforts[0]!.verdict, 'rejected');
	assert.match(result.efforts[0]!.evidence, /backend unavailable/);
	const decision = await approveCheck({ checkId: result.checkId, efforts: ['high'] }, deps());
	assert.equal(decision.ok, false);
});

test("An effort probe that exits nonzero never counts as affirmative evidence, even alongside a finished, matching, error-free export", async () => {
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { exitCode: 3, exportJson: liveExport() }],
		['high'],
	);
	assert.equal(result.runs, true);
	assert.equal(result.efforts[0]!.verdict, 'rejected');
	assert.match(result.efforts[0]!.evidence, /exited 3/);
});

test("An effort export carrying a non-null stop_reason is never classified 'recognised-unconfirmed', even with outcome:'finished', a zero exit, and a matching active model (review r3, 979e48be8)", async () => {
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { exportJson: { outcome: 'finished', stop_reason: 'max_turns', config: { active_model: vibeModelId } } }],
		['high'],
	);
	assert.equal(result.runs, true);
	assert.equal(result.efforts[0]!.verdict, 'rejected');
	assert.match(result.efforts[0]!.evidence, /stop_reason/);
	const decision = await approveCheck({ checkId: result.checkId, efforts: ['high'] }, deps());
	assert.equal(decision.ok, false);
});

test("An effort export carrying an error field present but in a shape readVibeExportEvidence cannot extract a message from (e.g. an empty object) is never classified 'recognised-unconfirmed' -- its mere presence, not its shape, is what disqualifies it (review r3, 979e48be8)", async () => {
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { exportJson: { outcome: 'finished', error: {}, config: { active_model: vibeModelId } } }],
		['high'],
	);
	assert.equal(result.runs, true);
	assert.equal(result.efforts[0]!.verdict, 'rejected');
	assert.match(result.efforts[0]!.evidence, /unrecognized shape/);
});

test("An effort export that OMITS stop_reason entirely (not an explicit null) is never classified 'recognised-unconfirmed', even with outcome:'finished', a zero exit, and a matching active model (review r5, f1e9ca6ba: a missing field is never the same confirmation as the live-confirmed explicit null)", async () => {
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { exportJson: { outcome: 'finished', config: { active_model: vibeModelId } } }],
		['high'],
	);
	assert.equal(result.runs, true);
	assert.equal(result.efforts[0]!.verdict, 'rejected');
	assert.match(result.efforts[0]!.evidence, /never confirmed stop_reason was absent/);
	const decision = await approveCheck({ checkId: result.checkId, efforts: ['high'] }, deps());
	assert.equal(decision.ok, false);
});

test("The model-liveness gate also refuses an export that OMITS stop_reason entirely, even with a zero exit and a matching active model (review r5, f1e9ca6ba)", async () => {
	const result = await checkVibeWith([{ exportJson: { outcome: 'finished', config: { active_model: vibeModelId } } }], ['high']);
	assert.equal(result.runs, false);
	assert.match(result.error ?? '', /never confirmed stop_reason was absent/);
});

test("An effort export carrying a numeric (neither string nor null) stop_reason is never classified 'recognised-unconfirmed', even with outcome:'finished', a zero exit, and a matching active model (review r4, 236ad2b6a: an invalid-type stop_reason must never be conflated with a confirmed-clean null)", async () => {
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { exportJson: { outcome: 'finished', stop_reason: 42, config: { active_model: vibeModelId } } }],
		['high'],
	);
	assert.equal(result.runs, true);
	assert.equal(result.efforts[0]!.verdict, 'rejected');
	assert.match(result.efforts[0]!.evidence, /stop_reason/);
	const decision = await approveCheck({ checkId: result.checkId, efforts: ['high'] }, deps());
	assert.equal(decision.ok, false);
});

test("An effort export with an invalid-type stop_reason that ALSO carries an error naming the claimed effort still hits case 1's deterministic refusal (naming the effort), proving the invalid stop_reason never blinds the other, perfectly readable fields (review r4, 236ad2b6a: the gate's own finding on the first attempt's whole-export wipe)", async () => {
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { exportJson: { outcome: 'finished', stop_reason: 42, error: "the run refused 'high'", config: { active_model: vibeModelId } } }],
		['high'],
	);
	assert.equal(result.runs, true);
	assert.equal(result.efforts[0]!.verdict, 'rejected');
	assert.match(result.efforts[0]!.evidence, /refused 'high'/);
});

test("The model-liveness gate still reports a genuine active_model mismatch even when the SAME export's stop_reason is an invalid type, proving the invalid stop_reason never blinds the mismatch check (review r4, 236ad2b6a: the gate's own finding on the first attempt's whole-export wipe)", async () => {
	const result = await checkVibeWith([{ exportJson: { outcome: 'finished', stop_reason: 42, config: { active_model: 'some-other-model' } } }], ['high']);
	assert.equal(result.runs, false);
	assert.match(result.error ?? '', /some-other-model/);
});

test("The model-liveness gate also refuses a numeric (neither string nor null) stop_reason, even with a zero exit and a matching active model (review r4, 236ad2b6a)", async () => {
	const result = await checkVibeWith([{ exportJson: { outcome: 'finished', stop_reason: 42, config: { active_model: vibeModelId } } }], ['high']);
	assert.equal(result.runs, false);
});

test("The model-liveness gate also refuses a non-null stop_reason or an unrecognized-shape error, even with a zero exit and a matching active model (review r3, 979e48be8)", async () => {
	const stopReasonLive = await checkVibeWith([{ exportJson: { outcome: 'finished', stop_reason: 'max_turns', config: { active_model: vibeModelId } } }], ['high']);
	assert.equal(stopReasonLive.runs, false);
	assert.match(stopReasonLive.error ?? '', /stop_reason/);

	_resetModelChecksForTests();
	const unrecognizedErrorLive = await checkVibeWith([{ exportJson: { outcome: 'finished', error: {}, config: { active_model: vibeModelId } } }], ['high']);
	assert.equal(unrecognizedErrorLive.runs, false);
	assert.match(unrecognizedErrorLive.error ?? '', /unrecognized shape/);
});

// ── checkModel -> approveCheck, end to end (s5/t6) ──────────────────────────

test("checkModel for a never-probed effort (budget exhaustion) returns verdict 'rejected'; approveCheck REFUSES to approve it (invalid-efforts) -- the integration test the review explicitly asked for, proving the fix structurally, not just by documentation", async () => {
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { exportJson: liveExport(), sleepMs: 40 }],
		['high', 'low'],
		20,
	);
	const low = result.efforts.find(e => e.effort === 'low')!;
	assert.equal(low.verdict, 'rejected', 'never actually probed -- the shared deadline was already exhausted by its turn');
	const decision = await approveCheck({ checkId: result.checkId, efforts: ['low'] }, deps());
	assert.equal(decision.ok, false);
	if (!decision.ok) {
		assert.equal(decision.reason, 'invalid-efforts');
		assert.match(decision.detail, /low was rejected/);
	}
});

test("checkModel for a probe-failure effort (unreachable/malformed export) likewise returns 'rejected' and is likewise refused by approveCheck", async () => {
	const result = await checkVibeWith(
		[{ exportJson: liveExport() }, { spawnError: 'ENOENT' }],
		['unreachable'],
	);
	assert.equal(result.efforts[0]!.verdict, 'rejected');
	const decision = await approveCheck({ checkId: result.checkId, efforts: ['unreachable'] }, deps());
	assert.equal(decision.ok, false);
	if (!decision.ok) {
		assert.equal(decision.reason, 'invalid-efforts');
		assert.match(decision.detail, /unreachable was rejected/);
	}
});

test("approveCheck still accepts an effort whose verdict is 'recognised-unconfirmed' from a genuinely completed, model-confirmed run -- confirming the narrowed case is still approvable exactly as claude/codex's existing informed-consent pattern already allows", async () => {
	const result = await checkVibeWith([{ exportJson: liveExport() }, { exportJson: liveExport(), stdout: 'OK' }], ['high']);
	assert.equal(result.efforts[0]!.verdict, 'recognised-unconfirmed');
	const decision = await approveCheck({ checkId: result.checkId, efforts: ['high'] }, deps());
	assert.equal(decision.ok, true);
	if (decision.ok) assert.equal(decision.restartRequired, true);
});

test("checkModel's existing invalid-params guard for an already-listed modelId is unaffected by the rename or the classification change", async () => {
	// 'vibe-a' is already a model/alias of cli-vibe in this suite's own FIXTURE
	// -- the guard must refuse before any CLI call, unaffected by t5's own rewrite.
	let ran = false;
	const result = await checkModel({ family: 'cli-vibe', modelId: 'vibe-a', claimedEfforts: ['high'] }, { run: async () => { ran = true; return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 1 }; }, registry });
	assert.ok('recoverable' in result && result.recoverable === false);
	assert.match((result as { error: string }).error, /already a model or alias of cli-vibe/);
	assert.equal(ran, false, 'the guard refuses before any CLI call at all');
});
