/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Programmatic MCP-client registration — the sibling of steering-inject (LLD S001).
 *
 * When a repo is added and the user approves injecting the steering block for a
 * client (SteeringSelection.claude / .agents), the daemon ALSO registers the
 * insrc MCP server for that client so the tools work without a manual
 * `claude mcp add`. Registration is `--scope user` / global (repo-independent,
 * only gated by the selection) and idempotent — a `<cli> mcp list` pre-check
 * skips a client that already has an `insrc` entry.
 *
 * Best-effort + per-client isolated, mirroring injectSteeringBlock: a failure
 * for one client is recorded on that client's outcome and NEVER thrown — MCP
 * registration must never fail the repo add. Emits one outcome per client
 * (claude, codex, vibe); an unselected client is 'skipped', not omitted.
 *
 * vibe has no `vibe mcp list`, so its idempotency pre-check reads vibe's user
 * config.toml ($VIBE_HOME/config.toml) and looks for an [[mcp_servers]] table
 * named `insrc`; registration is `vibe mcp add insrc --transport stdio
 * --command node --arg <insrc-mcp.js>`.
 */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse as parseToml } from 'smol-toml';
import { getLogger } from '../shared/logger.js';
import type { McpClient, McpClientOutcome, SteeringSelection } from '../shared/types.js';
import { acquireVibeConfigLock, createVibeConfigAccess, nodeVibeConfigFs, type VibeConfigFs } from '../shared/vibe-config-access.js';
import { readSteeringBlock, upsertMarkedSection } from './steering-inject.js';

const log = getLogger('daemon:mcp-register');

/**
 * Daemon install root — the directory containing `out/bin/insrc-mcp.js`.
 * Derived from this module's own location the same way steering-inject locates
 * its shipped asset (`import.meta.url`): `out/daemon/mcp-register.js` → `..`=out
 * → `..`=install root. Under tsx the src tree mirrors it (`src/daemon` → `src`
 * → repo root). A missing entrypoint is reported per-client, so a dev tree with
 * no build simply yields action 'failed' rather than wiring a dead command.
 */
export function daemonInstallRoot(): string {
	return join(dirname(fileURLToPath(import.meta.url)), '..', '..');
}

/** Result of a non-throwing CLI run. `spawnError` is set when the binary
 *  itself could not be launched (e.g. ENOENT — not on PATH). */
interface CliRun {
	readonly code: number;
	readonly stdout: string;
	readonly stderr: string;
	readonly spawnError?: string;
}

/** Run a CLI capturing exit code + stdout/stderr, NEVER throwing. Mirrors the
 *  `capture` idiom in cli/services/maintenance.ts. */
function runCli(bin: string, args: readonly string[]): Promise<CliRun> {
	return new Promise(resolve => {
		const child = spawn(bin, args as string[], { stdio: ['ignore', 'pipe', 'pipe'] });
		let stdout = '';
		let stderr = '';
		child.stdout.on('data', c => { stdout += c.toString(); });
		child.stderr.on('data', c => { stderr += c.toString(); });
		child.on('error', err => resolve({ code: -1, stdout, stderr, spawnError: err.message }));
		child.on('close', code => resolve({ code: code ?? 0, stdout, stderr }));
	});
}

/** Injectable seams for unit tests (no real CLI / filesystem needed). */
export interface McpRegisterDeps {
	readonly run?: (bin: string, args: readonly string[]) => Promise<CliRun>;
	readonly entrypointExists?: (mcpJs: string) => boolean;
	/** vibe's pre-check seam: the text of vibe's user config.toml, or undefined
	 *  when it cannot be read (default: $VIBE_HOME/config.toml, ~/.vibe fallback). */
	readonly vibeConfigText?: () => string | undefined;
	/** vibe project-layer cleanup seams (ISSUE-767aef145a1b22ef): read the repo's
	 *  own .vibe/config.toml (undefined when absent/unreadable), rewrite it
	 *  without a legacy insrc entry, and delete it when nothing remains. */
	readonly vibeProjectConfigText?: (repoPath: string) => string | undefined;
	readonly writeVibeProjectConfig?: (repoPath: string, text: string) => void;
	readonly removeVibeProjectConfig?: (repoPath: string) => void;
	/** vibe user-level AGENTS.md seams (LLD-866873cab2dedcc7): the vibe home dir,
	 *  read of $VIBE_HOME|~/.vibe/AGENTS.md (undefined when absent/unreadable), its
	 *  write, and the steering block text. */
	readonly vibeHome?: () => string;
	readonly vibeAgentsMdText?: () => string | undefined;
	readonly writeVibeAgentsMd?: (text: string) => void;
	readonly steeringBlockText?: () => string;
	/** The IO acquireVibeConfigLock needs for the vibe branch's own lock
	 *  (defaults to the production node:fs-backed implementation). */
	readonly vibeFs?: VibeConfigFs;
}

/** One client's registration plan. `selected` comes from the SteeringSelection
 *  flag (claude→claude, agents→codex, vibe→vibe); `bin` + `addArgs` are the CLI
 *  shape. `listArgs` is the idempotency pre-check's command; undefined for vibe,
 *  which has no `mcp list` and is pre-checked against its config.toml instead. */
interface ClientPlan {
	readonly client:    McpClient;
	readonly bin:       string;
	readonly selected:  boolean;
	readonly listArgs?: readonly string[] | undefined;
	readonly addArgs:   (mcpJs: string) => string[];
}

/** vibe's user config.toml path: $VIBE_HOME|~/.vibe/config.toml -- the one
 *  place this path is computed; every writer (registerOne, the PID-liveness
 *  lock primitive) resolves it through this function so they can never agree
 *  on anything other than the byte-identical string. */
export function defaultVibeConfigPath(): string {
	return join(defaultVibeHome(), 'config.toml');
}

/** vibe's user config.toml text, or undefined when unreadable. */
function defaultVibeConfigText(): string | undefined {
	try { return readFileSync(defaultVibeConfigPath(), 'utf8'); }
	catch { return undefined; }
}

/** vibe's home dir: $VIBE_HOME, else ~/.vibe. */
function defaultVibeHome(): string {
	return process.env['VIBE_HOME'] ?? join(homedir(), '.vibe');
}

/** $VIBE_HOME|~/.vibe/AGENTS.md text, or undefined when absent/unreadable. */
function defaultVibeAgentsMdText(home: string): string | undefined {
	try { return readFileSync(join(home, 'AGENTS.md'), 'utf8'); }
	catch { return undefined; }
}

// ---------------------------------------------------------------------------
// vibe project-layer cleanup (<repo>/.vibe/config.toml)
// ---------------------------------------------------------------------------
// ISSUE-767aef145a1b22ef: the insrc server is registered ONLY in vibe's
// user-global config ($VIBE_HOME|~/.vibe/config.toml) — the same destination
// `vibe mcp add` uses. The entrypoint path (daemonInstallRoot()/out/bin/
// insrc-mcp.js) is machine-global, so a project-local copy can never be valid
// on any other machine, and a repo-committed .vibe/config.toml would hold a
// dead path everywhere else. Older builds DID write the project layer, so
// registering a repo's vibe client also removes any legacy insrc entry left in
// the repo's own .vibe/config.toml — best-effort and never failing the
// registration (the same convention as the AGENTS.md steering upsert).

/** The project-layer vibe config path for a repo. */
export function vibeProjectConfigPath(repoPath: string): string {
	return join(repoPath, '.vibe', 'config.toml');
}

function defaultVibeProjectConfigText(repoPath: string): string | undefined {
	try { return readFileSync(vibeProjectConfigPath(repoPath), 'utf8'); }
	catch { return undefined; }
}

/**
 * TOML cannot extend a key assigned an inline list with `[[key]]` tables, so
 * removeVibeProjectServer must move any inline `mcp_servers` list into tables
 * BEFORE handing the text to VibeConfigAccess, which refuses that
 * representation rather than guessing how to rewrite it (t4). This is a
 * private copy of the same conversion src/shared/toml-inline-list.ts already
 * proved (not an import of it — that module is scheduled for deletion once
 * both its consumers are rewired off it entirely; t8), scoped down to the one
 * key this call site ever normalizes. Text outside the moved assignment is
 * kept byte for byte; anything this cannot move without loss throws, exactly
 * like the shared original (propagates — the caller guards and never fails
 * the MCP registration on a cleanup write).
 */
class VibeInlineListError extends Error {}

function vplIsBlank(c: string | undefined): boolean { return c === ' ' || c === '\t' || c === '\r'; }

function vplLineEnd(text: string, from: number): number {
	const at = text.indexOf('\n', from);
	return at === -1 ? text.length : at;
}

function vplEndOfString(text: string, start: number): number {
	const quote = text[start]!;
	const fence = quote.repeat(3);
	const multiLine = text.startsWith(fence, start);
	let i = start + (multiLine ? 3 : 1);
	while (i < text.length) {
		const c = text[i]!;
		if (quote === '"' && c === '\\') { i += 2; continue; }
		if (multiLine && text.startsWith(fence, i)) {
			i += 3;
			for (let extra = 0; extra < 2 && text[i] === quote; extra++) i++;
			return i;
		}
		if (!multiLine && c === '\n') break;
		if (!multiLine && c === quote) return i + 1;
		i++;
	}
	throw new VibeInlineListError('a string is not closed');
}

function vplEndOfValue(text: string, start: number): number {
	let depth = 0;
	let i = start;
	while (i < text.length) {
		const c = text[i]!;
		if (c === '"' || c === "'") { i = vplEndOfString(text, i); continue; }
		if (c === '#') { i = vplLineEnd(text, i); continue; }
		if (c === '\n' && depth === 0) return i;
		if (c === '[' || c === '{') depth++;
		else if (c === ']' || c === '}') depth--;
		i++;
	}
	return text.length;
}

function vplSplitBracketed(text: string, open: number): { readonly end: number; readonly parts: string[] } {
	const parts: string[] = [];
	let depth = 0;
	let from = open + 1;
	let i = open;
	while (i < text.length) {
		const c = text[i]!;
		if (c === '"' || c === "'") { i = vplEndOfString(text, i); continue; }
		if (c === '#') throw new VibeInlineListError('the list holds a comment that moving it would lose');
		if (c === '[' || c === '{') depth++;
		else if (c === ']' || c === '}') {
			depth--;
			if (depth === 0) {
				parts.push(text.slice(from, i).trim());
				if (parts.at(-1) === '') parts.pop();
				if (parts.includes('')) throw new VibeInlineListError('the list has an empty element');
				return { end: i + 1, parts };
			}
		} else if (c === ',' && depth === 1) {
			parts.push(text.slice(from, i).trim());
			from = i + 1;
		}
		i++;
	}
	throw new VibeInlineListError('the list is not closed');
}

function vplKeyText(raw: string): string {
	if (raw.startsWith("'")) return raw.slice(1, -1);
	if (!raw.startsWith('"')) return raw;
	try { return JSON.parse(raw) as string; }
	catch { throw new VibeInlineListError('a quoted key cannot be read'); }
}

function vplFirstComponent(raw: string): { readonly name: string; readonly dotted: boolean } | undefined {
	const m = /^("(?:[^"\\\n]|\\.)*"|'[^'\n]*'|[A-Za-z0-9_-]+)\s*(\.)?/.exec(raw);
	return m === null ? undefined : { name: vplKeyText(m[1]!), dotted: m[2] !== undefined };
}

function vplFindRootAssignment(text: string, key: string): { readonly keyStart: number; readonly value: number } | undefined {
	let i = 0;
	for (;;) {
		while (i < text.length && (vplIsBlank(text[i]) || text[i] === '\n')) i++;
		if (i >= text.length || text[i] === '[') return undefined;
		if (text[i] === '#') { i = vplLineEnd(text, i); continue; }
		const keyStart = i;
		while (i < text.length && text[i] !== '=' && text[i] !== '\n') {
			if (text[i] === '"' || text[i] === "'") i = vplEndOfString(text, i);
			else i++;
		}
		if (text[i] !== '=') throw new VibeInlineListError('a line before the first table is not a key and a value');
		const head = vplFirstComponent(text.slice(keyStart, i).trim());
		i++;
		if (head !== undefined && head.name === key) {
			if (head.dotted) throw new VibeInlineListError(`'${key}' is a table of dotted keys, not a list`);
			while (vplIsBlank(text[i])) i++;
			return { keyStart, value: i };
		}
		i = vplEndOfValue(text, i);
	}
}

function vplAssertReadableField(field: string): void {
	let i = 0;
	while (i < field.length && field[i] !== '=') {
		if (field[i] === '"' || field[i] === "'") i = vplEndOfString(field, i);
		else i++;
	}
	const rawKey = field.slice(0, i).trim();
	if (rawKey.includes('\\')) throw new VibeInlineListError('a key in a list element uses an escape');
	if (vplKeyText(rawKey) === 'name' && !/^(?:"[^"\\\n]*"|'[^'\n]*')$/.test(field.slice(i + 1).trim())) {
		throw new VibeInlineListError('a server name is not a plain quoted string');
	}
}

function vplTableFor(key: string, element: string): string {
	if (!element.startsWith('{')) throw new VibeInlineListError('a list element is not an inline table');
	if (element.includes('\n')) throw new VibeInlineListError('a list element spans more than one line');
	const { end, parts } = vplSplitBracketed(element, 0);
	if (end !== element.length) throw new VibeInlineListError('a list element is not an inline table');
	parts.forEach(vplAssertReadableField);
	return [`[[${key}]]`, ...parts].join('\n');
}

/** Move a root-level inline list at the bare key `key` to `[[key]]` tables at
 *  the end of the file, or `text` itself when there is none. */
function moveVibeInlineListToTables(text: string, key: string): string {
	let hasArray = false;
	for (const header of text.matchAll(/^[ \t]*(\[\[?)[ \t]*([^\]\n#]+?)[ \t]*\]\]?[ \t]*(?:#.*)?\r?$/gm)) {
		const first = vplFirstComponent(header[2]!);
		if (first === undefined || first.name !== key) continue;
		if (header[1] === '[[' && !first.dotted) hasArray = true;
		else if (!first.dotted || !hasArray) throw new VibeInlineListError(`'${key}' is a single table, not a list`);
	}
	const found = vplFindRootAssignment(text, key);
	if (found === undefined) return text;
	if (text[found.value] !== '[') throw new VibeInlineListError(`'${key}' is not a list`);
	const { end, parts } = vplSplitBracketed(text, found.value);
	const eol = vplLineEnd(text, end);
	const trailing = text.slice(end, eol).trim();
	if (trailing !== '' && !trailing.startsWith('#')) throw new VibeInlineListError(`unexpected text after the '${key}' list`);
	const tables = parts.map(element => vplTableFor(key, element));

	const lineStart = text.lastIndexOf('\n', found.keyStart) + 1;
	const rest = text.slice(0, lineStart) + (trailing === '' ? '' : `${trailing}\n`) + text.slice(eol + 1);
	if (tables.length === 0) return rest;
	const base = rest === '' || rest.endsWith('\n') ? rest : `${rest}\n`;
	return `${base}${base === '' ? '' : '\n'}${tables.join('\n\n')}\n`;
}

/**
 * VibeConfigAccess.removeServer only absorbs a CONSECUTIVE run of
 * `[mcp_servers.<sub>]` sub-tables immediately after the entry it removes; a
 * sub-table sitting past an UNRELATED intervening table is left behind in
 * the result text. Finds every such sub-table that chronologically belongs
 * to the NAMED entry: starting right after that entry's own
 * `[[mcp_servers]]` header (which may itself be indented -- headers may
 * carry leading whitespace), scans every SUBSEQUENT header in file order,
 * stopping at the first `[[...]]` (array) header of ANY name -- everything
 * from there on belongs to that new element, never to ours, the same
 * boundary the superseded hand-written removal used. A single-bracket
 * dotted `mcp_servers.<sub>` header found before that boundary is collected
 * as its own exact text span (header line through the next header or end of
 * text); an unrelated single-bracket table is skipped over, not a boundary.
 * The caller strips whichever of these VibeConfigAccess's own
 * consecutive-only absorption did NOT already remove.
 */
/**
 * Index-preserving: every newline inside a TOML multi-line string (basic
 * `"""` or literal `'''`), replaced by a space, so a `name = "..."` or
 * header-looking LINE that only exists inside some OTHER field's string
 * value (e.g. a docs entry's own multi-line argument) can never be mistaken
 * for real structure by vplEntryOwnSubtableSpans's own line-anchored scans.
 * A `#` runs to end of line first, so a comment's own quotes can never open
 * a fake string and mask real structure after it.
 */
function vplMaskMultilineStringNewlines(text: string): string {
	const chars = text.split('');
	let i = 0;
	while (i < chars.length) {
		const c = chars[i]!;
		if (c === '#') { while (i < chars.length && chars[i] !== '\n') i++; continue; }
		if (c === '"' || c === "'") {
			const fence = c.repeat(3);
			if (text.startsWith(fence, i)) {
				const basic = c === '"';
				let j = i + 3;
				while (j < chars.length) {
					if (basic && chars[j] === '\\') {
						if (chars[j + 1] === '\n') { chars[j + 1] = ' '; j += 2; continue; }
						j += 2;
						continue;
					}
					if (text.startsWith(fence, j)) { j += 3; break; }
					if (chars[j] === '\n') chars[j] = ' ';
					j++;
				}
				i = j;
				continue;
			}
			let j = i + 1;
			while (j < chars.length && chars[j] !== c && chars[j] !== '\n') {
				if (c === '"' && chars[j] === '\\') j++;
				j++;
			}
			i = j + 1;
			continue;
		}
		i++;
	}
	return chars.join('');
}

/** `entryHeaderStart` is the target entry's own header's offset in the
 *  ORIGINAL text -- everything in the surgically-edited result BEFORE that
 *  same offset is guaranteed byte-identical to the original (VibeConfigAccess
 *  only ever touches the entry's own span onward), so the caller can search
 *  for each span starting there and never match an EARLIER, unrelated
 *  entry's own sub-table merely because its text happens to contain the
 *  same substring (e.g. as a prefix of a longer sub-table body). */
function vplEntryOwnSubtableSpans(text: string, name: string): { readonly entryHeaderStart: number; readonly spans: readonly string[] } | undefined {
	const masked = vplMaskMultilineStringNewlines(text);
	const nameLineRe = new RegExp(`^\\s*(?:name|"name"|'name')\\s*=\\s*["']${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`, 'm');
	// A quoted header component may contain '#', '.' or ']', so a header
	// regex that stops at the first '#' (as moveVibeInlineListToTables's own
	// simpler scan does) would miss a header like ["user#prefs"] entirely --
	// and since this function bounds each removed span by "up to the NEXT
	// recognized header", a header it fails to recognize would wrongly let
	// that span swallow everything up to the one AFTER it (or EOF) instead,
	// deleting unrelated content. Mirrors vibe-config-access.ts's own
	// KEY_SEGMENT/DOTTED_KEY/HEADER_RE convention for exactly this reason.
	const keySegment = String.raw`(?:[A-Za-z0-9_-]+|"(?:[^"\\]|\\.)*"|'[^']*')`;
	const dottedKey = `${keySegment}(?:\\s*\\.\\s*${keySegment})*`;
	const headerRe = new RegExp(`^[ \\t]*(\\[\\[|\\[)[ \\t]*(${dottedKey})[ \\t]*(\\]\\]|\\])[ \\t]*(?:#.*)?\\r?$`, 'gm');
	const headers = [...masked.matchAll(headerRe)];
	for (let i = 0; i < headers.length; i++) {
		const m = headers[i]!;
		if (m[1] !== '[[') continue;
		const first = vplFirstComponent(m[2]!);
		if (first === undefined || first.name !== 'mcp_servers' || first.dotted) continue;
		const bodyEnd = i + 1 < headers.length ? headers[i + 1]!.index! : masked.length;
		if (!nameLineRe.test(masked.slice(m.index!, bodyEnd))) continue;
		// This IS the target entry's own header. Scan forward from here. Only
		// a sub-table that is NOT part of the initial consecutive run is
		// collected: VibeConfigAccess's own absorption already removes a
		// consecutive one itself, so re-collecting it here would be
		// redundant with (and risk colliding with) something it already did.
		const spans: string[] = [];
		let sawNonSubtable = false;
		for (let j = i + 1; j < headers.length; j++) {
			const next = headers[j]!;
			if (next[1] === '[[') break; // a new array element -- everything after it is someone else's
			const nextFirst = vplFirstComponent(next[2]!);
			const isSubtable = nextFirst !== undefined && nextFirst.name === 'mcp_servers' && nextFirst.dotted;
			if (!isSubtable) { sawNonSubtable = true; continue; }
			if (!sawNonSubtable) continue; // still consecutive -- VibeConfigAccess already handles this one
			const start = next.index!;
			const end = j + 1 < headers.length ? headers[j + 1]!.index! : text.length;
			spans.push(text.slice(start, end));
		}
		return { entryHeaderStart: m.index!, spans };
	}
	return undefined;
}

/** How many real `mcp_servers` array entries are named `name` -- a REAL
 *  parse (smol-toml), the same ambiguity criterion VibeConfigAccess itself
 *  uses, rather than a text heuristic. */
function vplCountNamedEntries(text: string, name: string): number {
	let doc: unknown;
	try { doc = parseToml(text); } catch { return 0; }
	if (typeof doc !== 'object' || doc === null) return 0;
	const servers = (doc as Record<string, unknown>)['mcp_servers'];
	if (!Array.isArray(servers)) return 0;
	return servers.filter(s => typeof s === 'object' && s !== null && (s as Record<string, unknown>)['name'] === name).length;
}

/**
 * Removes EVERY `[[mcp_servers]]` entry named `name`, used only when more
 * than one such entry exists -- a genuinely ambiguous config
 * VibeConfigAccess's own removeServer refuses to touch at all (it never
 * guesses which of several same-named entries was meant). The superseded
 * hand-written removal had no such ambiguity check and simply dropped every
 * matching chunk, so this mirrors that one specific case locally rather
 * than letting the whole cleanup refuse on it. For each matching entry,
 * drops its own header+fields and every `mcp_servers.<sub>` sub-table still
 * attached to it (consecutive or not, by the same forward-scan rule
 * vplEntryOwnSubtableSpans uses); a genuinely unrelated table in between is
 * never added to the removal set, so it survives untouched regardless of
 * how many matching entries this removes.
 */
function removeAllNamedEntries(text: string, name: string): string {
	const masked = vplMaskMultilineStringNewlines(text);
	const nameLineRe = new RegExp(`^\\s*(?:name|"name"|'name')\\s*=\\s*["']${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`, 'm');
	const keySegment = String.raw`(?:[A-Za-z0-9_-]+|"(?:[^"\\]|\\.)*"|'[^']*')`;
	const dottedKey = `${keySegment}(?:\\s*\\.\\s*${keySegment})*`;
	const headerRe = new RegExp(`^[ \\t]*(\\[\\[|\\[)[ \\t]*(${dottedKey})[ \\t]*(\\]\\]|\\])[ \\t]*(?:#.*)?\\r?$`, 'gm');
	const headers = [...masked.matchAll(headerRe)];
	const removeSpans: Array<[number, number]> = [];
	for (let i = 0; i < headers.length; i++) {
		const m = headers[i]!;
		if (m[1] !== '[[') continue;
		const first = vplFirstComponent(m[2]!);
		if (first === undefined || first.name !== 'mcp_servers' || first.dotted) continue;
		const bodyEnd = i + 1 < headers.length ? headers[i + 1]!.index! : masked.length;
		if (!nameLineRe.test(masked.slice(m.index!, bodyEnd))) continue;
		removeSpans.push([m.index!, bodyEnd]);
		for (let j = i + 1; j < headers.length; j++) {
			const next = headers[j]!;
			if (next[1] === '[[') break; // a new array element -- everything after it is someone else's
			const nextFirst = vplFirstComponent(next[2]!);
			if (nextFirst === undefined || nextFirst.name !== 'mcp_servers' || !nextFirst.dotted) continue;
			const start = next.index!;
			const end = j + 1 < headers.length ? headers[j + 1]!.index! : text.length;
			removeSpans.push([start, end]);
		}
	}
	if (removeSpans.length === 0) return text;
	removeSpans.sort((a, b) => a[0] - b[0]);
	let out = '';
	let cursor = 0;
	for (const [start, end] of removeSpans) {
		if (start < cursor) continue; // an overlapping span already covered by a prior removal
		out += text.slice(cursor, start);
		cursor = end;
	}
	return out + text.slice(cursor);
}

/**
 * Remove a legacy insrc [[mcp_servers]] entry from the repo's own
 * .vibe/config.toml, via the shared real-TOML VibeConfigAccess (sc4) instead
 * of a hand-written line-based removal. Returns 'absent' when the file has
 * no such entry (or cannot be read), 'removed' after rewriting the file
 * without it — deleting the file entirely when nothing but the entry
 * remains. An inline `mcp_servers` list is first moved to tables (see
 * moveVibeInlineListToTables above), because TOML cannot hold both forms and
 * VibeConfigAccess itself refuses rather than guesses at that conversion.
 * This path is per-repo (distinct from defaultVibeConfigPath()) and, unlike
 * registerOne's own user-global write (t6), is not lock-protected: only the
 * daemon itself ever touches a given repo's project config, so no second
 * writer can race it. The lock/tmp mechanics VibeConfigAccess's generic
 * write engine still needs run on the real filesystem; only the FINAL commit
 * is redirected through the existing writeVibeProjectConfig/
 * removeVibeProjectConfig seams, so every existing injection point keeps
 * working. IO errors, and a config that cannot be brought to a valid form,
 * propagate — the caller guards and never fails the MCP registration on a
 * cleanup write.
 */
export function removeVibeProjectServer(
	repoPath: string,
	deps: McpRegisterDeps = {},
): 'absent' | 'removed' {
	const mainPath = vibeProjectConfigPath(repoPath);
	const readText = deps.vibeProjectConfigText ?? defaultVibeProjectConfigText;
	const writeText = deps.writeVibeProjectConfig ?? ((p: string, t: string) => writeFileSync(vibeProjectConfigPath(p), t, 'utf8'));
	const removeFile = deps.removeVibeProjectConfig ?? ((p: string) => rmSync(vibeProjectConfigPath(p)));
	// Everything except the main config path itself (the lock file, the
	// surgical write engine's own tmp file) is purely incidental to this one
	// call: this path has exactly one writer (the daemon itself — see this
	// function's own doc comment), so there is nothing to serialize against
	// and nothing worth persisting on real disk (which would also fail for a
	// fake/test repoPath with no real .vibe directory). Keep it all in memory.
	const scratch = new Map<string, string>();
	const normalized = (): string | undefined => {
		const found = readText(repoPath);
		return found === undefined ? undefined : moveVibeInlineListToTables(found, 'mcp_servers');
	};
	// Computed from the text BEFORE VibeConfigAccess edits anything, since a
	// sub-table's own ownership (which entry's `[[`-chunk it chronologically
	// sits in) can only be read off the ORIGINAL structure -- not off
	// whatever VibeConfigAccess's edit leaves behind.
	const initialText = normalized();
	if (initialText === undefined) return 'absent';
	// A genuinely ambiguous config (more than one entry named 'insrc') is
	// exactly what VibeConfigAccess's own removeServer refuses to touch at
	// all -- it never guesses which same-named entry was meant. The
	// superseded hand-written removal had no such ambiguity check and
	// simply dropped every matching chunk, so that ONE specific case is
	// still handled directly here, bypassing VibeConfigAccess for just this
	// call, rather than letting the whole cleanup refuse on it.
	if (vplCountNamedEntries(initialText, 'insrc') > 1) {
		const result = removeAllNamedEntries(initialText, 'insrc');
		if (result.trim() === '') removeFile(repoPath);
		else writeText(repoPath, result);
		return 'removed';
	}
	const entryOwnSubtables = vplEntryOwnSubtableSpans(initialText, 'insrc');
	const fs: VibeConfigFs = {
		read: p => (p === mainPath ? normalized() : scratch.get(p)),
		createExclusive: (p, content) => { if (scratch.has(p)) return 'exists'; scratch.set(p, content); return 'created'; },
		remove: p => { scratch.delete(p); },
		write: (p, content) => { scratch.set(p, content); },
		rename: (from, to) => {
			const raw = scratch.get(from) ?? '';
			scratch.delete(from);
			if (to !== mainPath) { scratch.set(to, raw); return; }
			// The real commit point: decide write-vs-delete from the FINAL
			// content before it ever reaches writeVibeProjectConfig, so a
			// cleanup that empties the file calls removeVibeProjectConfig
			// instead — mutually exclusive, matching the old behavior exactly
			// (never both). Strips whichever of the removed entry's own
			// sub-tables VibeConfigAccess's own consecutive-only absorption
			// did NOT already remove (one past an unrelated intervening
			// table), identified before the edit by vplEntryOwnSubtableSpans.
			// Every match search starts at entryHeaderStart: the result's own
			// bytes before that offset are guaranteed identical to the
			// original (VibeConfigAccess never touches anything earlier),
			// so a span can never be matched against an EARLIER, unrelated
			// entry's own sub-table just because its text happens to
			// contain the same substring (e.g. as a shorter prefix of a
			// longer one).
			let content = raw;
			if (entryOwnSubtables !== undefined) {
				let cursor = entryOwnSubtables.entryHeaderStart;
				for (const span of entryOwnSubtables.spans) {
					const idx = content.indexOf(span, cursor);
					if (idx === -1) continue;
					content = content.slice(0, idx) + content.slice(idx + span.length);
					cursor = idx;
				}
			}
			if (content.trim() === '') removeFile(repoPath);
			else writeText(repoPath, content);
		},
		isRegularFile: p => (p === mainPath ? readText(repoPath) !== undefined : scratch.has(p)),
		exists: p => (p === mainPath ? readText(repoPath) !== undefined : scratch.has(p)),
	};
	const outcome = createVibeConfigAccess(mainPath, fs).removeServer('insrc');
	if (outcome.kind === 'refused') throw new Error(outcome.reason);
	return outcome.kind === 'absent' ? 'absent' : 'removed';
}

/** Does vibe's config.toml text already declare an [[mcp_servers]] table named
 *  `name`? Heuristic on the TOML text — the same line-anchored spirit as
 *  alreadyRegistered: each `[[...]]` chunk must start with `mcp_servers]]` and
 *  carry a `name = "..."` line for the server. */
/**
 * LLD-866873cab2dedcc7 — when vibe is registered, also ensure the user-level
 * ~/.vibe/AGENTS.md carries the insrc steering block, so the agent follows a
 * project's insrc:steering block when one is present. Reuses the repo-side
 * writer's pure marked-section upsert (steering-inject.ts): create the file when
 * absent, replace ONLY the insrc:steering-marked span when present (so future
 * releases change the block content in place via the shipped
 * prompts/steering-block.md asset), append when the file has no markers, and
 * NEVER clobber on malformed or duplicate markers (guarded no-op — the same
 * 'never guess, never clobber' convention as repo.add's inject). Returns
 * 'unchanged' | 'updated'. IO errors propagate — the caller guards and never
 * fails the MCP registration on a steering write.
 */
export function upsertVibeAgentsSteering(deps: McpRegisterDeps = {}): 'unchanged' | 'updated' {
	const home = deps.vibeHome ?? defaultVibeHome;
	const readText = deps.vibeAgentsMdText ?? (() => defaultVibeAgentsMdText(home()));
	const writeText = deps.writeVibeAgentsMd ?? ((t: string) => writeFileSync(join(home(), 'AGENTS.md'), t, 'utf8'));
	const block = deps.steeringBlockText ?? readSteeringBlock;
	const res = upsertMarkedSection(readText() ?? null, block());
	if (res.content === null) {
		if (res.note !== undefined) log.warn({ note: res.note }, 'vibe AGENTS.md steering: guarded no-op');
		return 'unchanged';
	}
	writeText(res.content);
	return 'updated';
}

export function vibeConfigHasServer(configText: string, name: string): boolean {
	const chunks = configText.split(/^\[\[/m);
	const nameLine = new RegExp(`^\\s*(?:name|"name"|'name')\\s*=\\s*["']${name}["']`, 'm');
	return chunks.some(c => c.startsWith('mcp_servers]]') && nameLine.test(c));
}

/** Heuristic: does `<cli> mcp list` stdout already list an `insrc` server?
 *  Both `claude` and `codex` print the server name at the start of a line
 *  (`insrc: …`). Anchored to a line start so a path that merely contains
 *  "insrc" (e.g. the command path) does not false-match. Validated against the
 *  real CLIs by the gated live test. */
function alreadyRegistered(stdout: string): boolean {
	return /^\s*insrc\b/m.test(stdout);
}

/** Run `<cli> mcp add` and translate its outcome -- shared by every client's
 *  tail (claude/codex after their own `mcp list` pre-check; vibe after its
 *  own config.toml pre-check, inside the lock). */
async function runAdd(
	p: ClientPlan,
	mcpJs: string,
	run: (bin: string, args: readonly string[]) => Promise<CliRun>,
): Promise<McpClientOutcome> {
	const add = await run(p.bin, p.addArgs(mcpJs));
	if (add.spawnError !== undefined) {
		return { client: p.client, action: 'failed', note: `${p.bin} CLI not found on PATH` };
	}
	if (add.code !== 0) {
		const detail = (add.stderr || add.stdout).trim().slice(0, 400);
		return { client: p.client, action: 'failed', note: detail !== '' ? detail : `${p.bin} mcp add exited ${add.code}` };
	}
	return { client: p.client, action: 'registered' };
}

/** The registration plans of every known client (selection applied by the caller). */
function clientPlans(): ClientPlan[] {
	return [
		{ client: 'claude', bin: 'claude', selected: false, listArgs: ['mcp', 'list'], addArgs: js => ['mcp', 'add', 'insrc', '--scope', 'user', '--', 'node', js] },
		{ client: 'codex',  bin: 'codex',  selected: false, listArgs: ['mcp', 'list'], addArgs: js => ['mcp', 'add', 'insrc', '--', 'node', js] },
		{ client: 'vibe',   bin: 'vibe',   selected: false, addArgs: js => ['mcp', 'add', 'insrc', '--transport', 'stdio', '--command', 'node', '--arg', js] },
	];
}

/**
 * Register the insrc MCP for each client whose steering block the user
 * approved. Returns one outcome per client; never throws for a per-client
 * failure. `installRoot` is the daemon install root (see daemonInstallRoot).
 */
export async function registerMcpClients(
	installRoot: string,
	selection: SteeringSelection,
	deps: McpRegisterDeps = {},
	repoPath?: string,
): Promise<{ clients: McpClientOutcome[] }> {
	const run = deps.run ?? runCli;
	const entrypointExists = deps.entrypointExists ?? existsSync;
	const vibeConfigText = deps.vibeConfigText ?? defaultVibeConfigText;
	const mcpJs = join(installRoot, 'out', 'bin', 'insrc-mcp.js');

	const plans = clientPlans().map(p => ({
		...p,
		selected: p.client === 'claude' ? selection.claude === true : p.client === 'codex' ? selection.agents === true : selection.vibe === true,
	}));

	const clients: McpClientOutcome[] = [];
	for (const p of plans) {
		if (!p.selected) { clients.push({ client: p.client, action: 'skipped' }); continue; }
		clients.push(await registerOne(p, mcpJs, run, entrypointExists, vibeConfigText, repoPath, deps));
	}
	return { clients };
}

// ---------------------------------------------------------------------------
// read-only registration probe (mcp.status)
// ---------------------------------------------------------------------------

/** One client's registration state: `available` = the CLI is on PATH and
 *  answerable; `registered` = the insrc server is already in its MCP config. */
export interface McpProbeResult {
	readonly client: McpClient;
	readonly available: boolean;
	readonly registered: boolean;
}

/**
 * Probe every known client's registration state WITHOUT writing anything: the
 * same pre-check registration itself uses (`<cli> mcp list` for claude/codex,
 * `--version` + the user-global config.toml scan for vibe). Never throws — an
 * unanswerable/unreachable client resolves to available:false. Used by the
 * `mcp.status` IPC so a settings UI can show what is already registered.
 * `repoPath` is accepted for the mcp.status IPC payload shape but no longer
 * read: the project layer stopped declaring the insrc server
 * (ISSUE-767aef145a1b22ef) and legacy entries are removed at registration.
 */
export async function probeMcpClients(deps: McpRegisterDeps = {}, _repoPath?: string): Promise<{ clients: McpProbeResult[] }> {
	const run = deps.run ?? runCli;
	const vibeConfigText = deps.vibeConfigText ?? defaultVibeConfigText;
	const out: McpProbeResult[] = [];
	for (const p of clientPlans()) {
		try {
			if (p.listArgs !== undefined) {
				const list = await run(p.bin, p.listArgs);
				if (list.spawnError !== undefined || list.code !== 0) {
					out.push({ client: p.client, available: false, registered: false });
					continue;
				}
				out.push({ client: p.client, available: true, registered: alreadyRegistered(list.stdout) });
			} else {
				// vibe: no `mcp list`; availability = the binary answers --version,
				// registered = an [[mcp_servers]] insrc table in its USER-GLOBAL
				// config.toml — the same pre-check registration itself uses
				// (ISSUE-767aef145a1b22ef: the project layer no longer declares
				// the server; legacy entries are removed at registration).
				const version = await run(p.bin, ['--version']);
				if (version.spawnError !== undefined || version.code !== 0) {
					out.push({ client: p.client, available: false, registered: false });
					continue;
				}
				const text = vibeConfigText();
				out.push({ client: p.client, available: true, registered: text !== undefined && vibeConfigHasServer(text, 'insrc') });
			}
		} catch {
			out.push({ client: p.client, available: false, registered: false });
		}
	}
	return { clients: out };
}

async function registerOne(
	p: ClientPlan,
	mcpJs: string,
	run: (bin: string, args: readonly string[]) => Promise<CliRun>,
	entrypointExists: (mcpJs: string) => boolean,
	vibeConfigText: () => string | undefined,
	repoPath?: string,
	deps: McpRegisterDeps = {},
): Promise<McpClientOutcome> {
	try {
		if (!entrypointExists(mcpJs)) {
			return { client: p.client, action: 'failed', note: `MCP entrypoint missing at ${mcpJs}` };
		}
		// LLD-866873cab2dedcc7: registering vibe also upserts the insrc steering block
		// into the user-level ~/.vibe/AGENTS.md (idempotent, marker-delimited; future
		// releases replace the marked span). Never fails the registration.
		if (p.client === 'vibe') {
			try {
				const steering = upsertVibeAgentsSteering(deps);
				if (steering === 'updated') log.info('vibe AGENTS.md steering block upserted');
			} catch (err) {
				log.warn({ err: err instanceof Error ? err.message : String(err) }, 'vibe AGENTS.md steering upsert failed (registration unaffected)');
			}
			// ISSUE-767aef145a1b22ef: registration is user-global only, so also
			// remove any legacy project-layer insrc entry an older build wrote
			// into the repo's own .vibe/config.toml (a machine-specific absolute
			// path that is dead on every other machine). Best-effort — a cleanup
			// failure never fails the registration.
			if (repoPath !== undefined) {
				try {
					const cleaned = removeVibeProjectServer(repoPath, deps);
					if (cleaned === 'removed') log.info({ repoPath }, 'removed a legacy project-layer insrc entry from .vibe/config.toml');
				} catch (err) {
					log.warn({ err: err instanceof Error ? err.message : String(err) }, 'vibe project-layer insrc cleanup failed (registration unaffected)');
				}
			}
		}
		// Idempotency pre-check: `<cli> mcp list` where the CLI has one, else
		// (vibe) vibe's user-global config.toml.
		if (p.listArgs !== undefined) {
			const list = await run(p.bin, p.listArgs);
			if (list.spawnError !== undefined) {
				return { client: p.client, action: 'failed', note: `${p.bin} CLI not found on PATH` };
			}
			if (list.code !== 0) {
				// Cannot verify current state → do NOT blind-add (avoid a duplicate).
				return { client: p.client, action: 'failed', note: 'could not verify existing registration' };
			}
			if (alreadyRegistered(list.stdout)) {
				return { client: p.client, action: 'unchanged' };
			}
			// The vibe binary's presence is checked by the add itself (spawnError).
			return await runAdd(p, mcpJs, run);
		}
		// vibe: no `mcp list` exists, so the pre-check reads config.toml instead
		// (vibeConfigText). Both that pre-check AND the external `vibe mcp add`
		// call are now performed while holding the SAME lock
		// VibeConfigAccess's own upsertServer/removeServer use (keyed on
		// defaultVibeConfigPath()), closing the one write path the lock never
		// reached — the daemon's own primary registration. A busy lock fails
		// cleanly without ever running the pre-check or the add.
		const vibeFs = deps.vibeFs ?? nodeVibeConfigFs;
		const lock = acquireVibeConfigLock(`${defaultVibeConfigPath()}.lock`, vibeFs);
		if ('refused' in lock) {
			return { client: p.client, action: 'failed', note: `busy: ${lock.reason}` };
		}
		try {
			const text = vibeConfigText();
			if (text !== undefined && vibeConfigHasServer(text, 'insrc')) {
				return { client: p.client, action: 'unchanged' };
			}
			return await runAdd(p, mcpJs, run);
		} finally {
			lock.release();
		}
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		log.warn({ client: p.client, err: msg }, 'mcp registration failed for a client (repo add unaffected)');
		return { client: p.client, action: 'failed', note: msg };
	}
}
