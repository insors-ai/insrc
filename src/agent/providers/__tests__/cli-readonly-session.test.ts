/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The read-only read-only session on the CLI provider, driven against FAKE
 * `claude` / `codex` binaries (the real CLIs are covered by the live test).
 * (LLD-f2f08ccf89f8ab25-S001, plan task t4.)
 */

import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse as parseToml } from 'smol-toml';

import {
	claudeReadOnlySessionArgs, CliProvider, codexReadOnlySessionArgs, CodexMcpServerDisabledError, CodexMcpServerNotRegisteredError,
	CodexMcpServerOverrideUnsafeError, CodexProjectMcpServersUnexcludableError, READ_ONLY_SESSION_ANALYZE_TOOLS,
	READ_ONLY_SESSION_READ_TOOLS, ReadOnlySessionTimeoutError, CliStallError, CODEX_FIRST_OUTPUT_MS, InputTooLargeError,
	discoverCodexMcpServers, isTransientCliError,
} from '../cli-provider.js';
import { UnqualifiedCapabilityPolicyError } from '../../../shared/types.js';
import type { CodexMcpServerStatus } from '../cli-provider.js';
import {
	_captureCapabilityPolicyAttemptsForTests, _stopCapturingCapabilityPolicyAttemptsForTests,
	_qualificationCheckCallCountForTests, _resetQualificationCheckCallCountForTests,
} from '../cli-provider.js';

const SCHEMA = { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } };

/**
 * A fake CLI. A codex `-C cwd mcp list --json` discovery call is answered
 * directly (recorded separately, in `mcp-list-calls.jsonl`, NOT in
 * `calls.jsonl`) and never touches script.json, so every existing script-
 * stepping test is unaffected by it. Every other run appends `{ argv, cwd }`
 * to `calls.jsonl` beside it, then acts on the next entry of `script.json`
 * (the last entry repeats):
 *   { out }            print `out` and exit 0
 *   { fail, code? }    print `fail` to stderr and exit `code` (default 1)
 *   { sleepMs, ... }   wait first
 *   { pre, ... }       print `pre` before waiting (a run that starts and then goes silent)
 *   { drip, ... }      print each `{ ms, text }` after waiting `ms` (a run that keeps printing)
 */
const FAKE = `#!/usr/bin/env node
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
if (argv.includes('mcp') && argv.includes('list')) {
  appendFileSync(join(here, 'mcp-list-calls.jsonl'), JSON.stringify({ argv }) + '\\n');
  const sleepMs = Number(process.env.INSRC_FAKE_DISCOVERY_SLEEP_MS || 0);
  if (sleepMs > 0) await new Promise(r => setTimeout(r, sleepMs));
  if (process.env.INSRC_FAKE_DISCOVERY_ERROR) { process.stderr.write(process.env.INSRC_FAKE_DISCOVERY_ERROR); process.exit(1); }
  const servers = process.env.INSRC_FAKE_DISCOVERY_SERVERS;
  process.stdout.write(servers ?? JSON.stringify([{ name: 'insrc', enabled: true }]));
  process.exit(0);
}
let stdin = '';
for await (const c of process.stdin) stdin += c;
const calls = join(here, 'calls.jsonl');
const schemaIndex = argv.indexOf('--output-schema');
const wireSchema = schemaIndex >= 0 ? readFileSync(argv[schemaIndex + 1], 'utf8') : argv[argv.indexOf('--json-schema') + 1];
appendFileSync(calls, JSON.stringify({ argv, cwd: process.cwd(), stdin, wireSchema }) + '\\n');
const n = readFileSync(calls, 'utf8').trim().split('\\n').length;
const script = JSON.parse(readFileSync(join(here, 'script.json'), 'utf8'));
const step = script[Math.min(n - 1, script.length - 1)];
if (step.pre) process.stdout.write(step.pre);
for (const d of step.drip ?? []) { await new Promise(r => setTimeout(r, d.ms)); process.stdout.write(d.text); }
if (step.sleepMs) await new Promise(r => setTimeout(r, step.sleepMs));
if (step.fail !== undefined) { process.stderr.write(step.fail); process.exit(step.code ?? 1); }
process.stdout.write(step.out);
`;

interface Call { argv: string[]; cwd: string; stdin: string; wireSchema?: string | undefined }

function fakeCli(script: readonly Record<string, unknown>[]): { bin: string; dir: string; calls: () => Call[]; mcpListCalls: () => number; cleanup: () => void } {
	const dir = mkdtempSync(join(tmpdir(), 'insrc-fake-cli-'));
	const bin = join(dir, 'fake.mjs');
	writeFileSync(bin, FAKE);
	chmodSync(bin, 0o755);
	writeFileSync(join(dir, 'script.json'), JSON.stringify(script));
	const callsPath = join(dir, 'calls.jsonl');
	const mcpListCallsPath = join(dir, 'mcp-list-calls.jsonl');
	return {
		bin, dir,
		calls: () => (existsSync(callsPath) ? readFileSync(callsPath, 'utf8').trim().split('\n').map(l => JSON.parse(l) as Call) : []),
		mcpListCalls: () => (existsSync(mcpListCallsPath) ? readFileSync(mcpListCallsPath, 'utf8').trim().split('\n').filter(l => l.length > 0).length : 0),
		cleanup: () => rmSync(dir, { recursive: true, force: true }),
	};
}

const claudeOk = (structured: unknown): string => JSON.stringify({ is_error: false, result: '', structured_output: structured });
const codexOk = (...messages: string[]): string =>
	messages.map(text => JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text } })).join('\n') + '\n';

// --- arguments -----------------------------------------------------------------

test('claude reviewer-session arguments allow reading and insrc analyze only', () => {
	const args = claudeReadOnlySessionArgs(SCHEMA, ['--model', 'opus']);
	assert.deepEqual(args, [
		'--print', '--output-format', 'json', '--json-schema', JSON.stringify(SCHEMA),
		'--tools', 'Read,Grep,Glob',
		'--allowedTools', 'Read,Grep,Glob,mcp__insrc__insrc_analyze,mcp__insrc__insrc_analyze_step',
		'--model', 'opus',
	]);
	assert.ok(!args.includes('--permission-mode') && !args.includes('acceptEdits'), 'no edit permission');
	for (const t of ['Write', 'Edit', 'Bash']) assert.ok(!READ_ONLY_SESSION_READ_TOOLS.includes(t), `${t} is not offered`);
	assert.deepEqual([...READ_ONLY_SESSION_ANALYZE_TOOLS], ['mcp__insrc__insrc_analyze', 'mcp__insrc__insrc_analyze_step']);
});

test('codex reviewer-session arguments use a read-only sandbox and ONE combined native per-server allowlist', () => {
	const args = codexReadOnlySessionArgs('/tmp/s.json', '/repo', [], [{ name: 'insrc', enabled: true }, { name: 'alpha', enabled: true, transport: { type: 'streamable_http' } }, { name: 'beta', enabled: false }]);
	assert.deepEqual(args, [
		'exec', '--output-schema', '/tmp/s.json', '--json', '--sandbox', 'read-only', '-C', '/repo',
		'-c', 'mcp_servers={ "insrc" = { enabled_tools = ["insrc_analyze","insrc_analyze_step"] }, "alpha" = { enabled = false } }',
	]);
	assert.ok(!args.includes('--full-auto'));
});

test('codex reviewer-session arguments throw when insrc is not registered, with no argv constructed', () => {
	assert.throws(
		() => codexReadOnlySessionArgs('/tmp/s.json', '/repo', [], [{ name: 'other', enabled: true }]),
		(e: unknown) => e instanceof CodexMcpServerNotRegisteredError && e.serverName === 'insrc',
	);
});

test('codex reviewer-session arguments throw when insrc is registered but globally disabled, with no argv constructed', () => {
	assert.throws(
		() => codexReadOnlySessionArgs('/tmp/s.json', '/repo', [], [{ name: 'insrc', enabled: false }]),
		(e: unknown) => e instanceof CodexMcpServerDisabledError && e.serverName === 'insrc',
	);
});

test('codex reviewer-session arguments quote a dotted (or otherwise special) server name as a TOML key, not as a dotted -c path', () => {
	const args = codexReadOnlySessionArgs('/tmp/s.json', '/repo', [], [{ name: 'insrc', enabled: true }, { name: 'review.server', enabled: true, transport: { type: 'streamable_http' } }, { name: 'has"quote', enabled: true, transport: { type: 'streamable_http' } }]);
	assert.deepEqual(args, [
		'exec', '--output-schema', '/tmp/s.json', '--json', '--sandbox', 'read-only', '-C', '/repo',
		'-c', 'mcp_servers={ "insrc" = { enabled_tools = ["insrc_analyze","insrc_analyze_step"] }, "review.server" = { enabled = false }, "has\\"quote" = { enabled = false } }',
	]);
});

// --- a session -----------------------------------------------------------------

test('TransportProjectionAndArguments: discovery retains only required transport metadata', async () => {
	const f = fakeCli([]);
	const secret = 'discarded-sensitive-sentinel';
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([
		{ name: 'insrc', enabled: true, transport: { type: 'unknown', auth: secret } },
		{ name: 'disabled', enabled: false, transport: { type: 'unknown', env: secret } },
		{ name: 'stdio', transport: { type: 'stdio', command: '/usr/bin/node', args: [secret], env: { TOKEN: secret } } },
		{ name: 'http', enabled: 'unknown', transport: { type: 'streamable_http', url: `https://example.invalid/${secret}`, headers: { authorization: secret } } },
	]);
	try {
		const servers = await discoverCodexMcpServers(f.bin, f.dir, 10_000);
		assert.deepEqual(servers, [
			{ name: 'insrc', enabled: true }, { name: 'disabled', enabled: false },
			{ name: 'stdio', enabled: true, transport: { type: 'stdio', command: '/usr/bin/node' } },
			{ name: 'http', enabled: true, transport: { type: 'streamable_http' } },
		]);
		assert.equal(f.mcpListCalls(), 1, 'no additional preflight');
		assert.ok(!JSON.stringify(servers).includes(secret));
		const args = codexReadOnlySessionArgs('/tmp/schema.json', f.dir, [], servers);
		assert.ok(!JSON.stringify(args).includes(secret));
		assert.ok(!args[args.indexOf('-c') + 1]!.includes('disabled'));
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

test('TransportProjectionAndArguments: malformed discovery refuses without leaking raw configuration', async () => {
	const f = fakeCli([]);
	const secret = 'discarded-sensitive-sentinel';
	const reports: unknown[] = [
		{ secret }, [null], [false], [[]], [{ command: secret }], [{ name: '' }], [{ name: ' ' }],
		[{ name: 'insrc' }, { name: 'insrc' }], [{ name: `invalid\n${secret}` }],
	];
	const invalidTransports = [
		[{ name: 'peer', enabled: true, transport: { type: 'stdio', command: '', env: secret } }],
		[{ name: 'peer', transport: { type: 'stdio', command: 42, env: secret } }],
		[{ name: 'peer', transport: { type: 'stdio', command: `bad\n${secret}` } }],
		[{ name: 'peer', transport: { type: 'streamable_http', url: '', auth: secret } }],
		[{ name: 'peer', transport: { type: 'unknown', auth: secret } }],
		[{ name: 'peer' }], [{ name: 'peer', transport: null }],
	];
	try {
		for (const report of reports) {
			process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify(report);
			await assert.rejects(discoverCodexMcpServers(f.bin, f.dir, 10_000), (err: unknown) => {
				assert.ok(err instanceof Error);
				assert.ok(!err.message.includes(secret), 'no raw report/config values');
				return true;
			});
		}
		for (const report of invalidTransports) {
			process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify(report);
			await assert.rejects(discoverCodexMcpServers(f.bin, f.dir, 10_000), (err: unknown) => {
				assert.ok(err instanceof CodexMcpServerOverrideUnsafeError);
				assert.equal(err.serverName, 'peer');
				assert.ok(!err.message.includes(secret));
				return true;
			});
		}
		process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = `{broken:${secret}`;
		await assert.rejects(discoverCodexMcpServers(f.bin, f.dir, 10_000), (err: unknown) => err instanceof Error && !err.message.includes(secret));
		assert.equal(f.calls().length, 0);
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

test('TransportProjectionAndArguments: discovery errors retain retry classification without sensitive output', async () => {
	const f = fakeCli([]);
	try {
		for (const [reason, transient] of [['service unavailable', true], ['api error: 403 permission denied', false]] as const) {
			process.env['INSRC_FAKE_DISCOVERY_ERROR'] = `${reason} discarded-sensitive-sentinel`;
			await assert.rejects(discoverCodexMcpServers(f.bin, f.dir, 10_000), (err: unknown) => {
				assert.ok(err instanceof Error);
				assert.ok(!err.message.includes('discarded-sensitive-sentinel'));
				assert.equal(isTransientCliError(err.message), transient);
				return true;
			});
		}
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_ERROR']; f.cleanup(); }
});

test('TransportProjectionAndArguments: combined overrides round-trip literal names and commands', () => {
	const name = 'review.server"\\工具';
	const command = 'C:\\Program Files\\工具\\"server"😀';
	const servers: readonly CodexMcpServerStatus[] = Object.freeze([
		Object.freeze({ name: 'insrc', enabled: true }),
		Object.freeze({ name, enabled: true, transport: Object.freeze({ type: 'stdio' as const, command }) }),
		Object.freeze({ name: 'remote', enabled: true, transport: Object.freeze({ type: 'streamable_http' as const }) }),
		Object.freeze({ name: 'codex_app', enabled: false }),
	]);
	const before = JSON.stringify(servers);
	const modelArgs = Object.freeze(['--model', 'test-model']);
	const args = codexReadOnlySessionArgs('/tmp/schema.json', '/repo', modelArgs, servers);
	assert.equal(args.filter(a => a === '-c').length, 1);
	const table = parseToml(args[args.indexOf('-c') + 1]!)['mcp_servers'];
	assert.deepEqual(JSON.parse(JSON.stringify(table)), {
		insrc: { enabled_tools: ['insrc_analyze', 'insrc_analyze_step'] },
		[name]: { enabled: false, command }, remote: { enabled: false },
	});
	assert.equal(JSON.stringify(servers), before);
	assert.deepEqual(modelArgs, ['--model', 'test-model']);
});

test('TransportProjectionAndArguments: direct callers cannot omit enabled peer exclusions', () => {
	const insrc = { name: 'insrc', enabled: true };
	for (const peer of [
		{ name: 'peer', enabled: true }, { name: 'peer' },
		{ name: 'peer', enabled: true, transport: { type: 'stdio', command: ' ' } },
		{ name: 'peer', enabled: true, transport: { type: 'unknown' } },
		...['bad\ncommand', 'bad\tcommand', 'bad\u007fcommand', 'bad\ud800command'].map(command => ({ name: 'peer', enabled: true, transport: { type: 'stdio', command } })),
	]) {
		assert.throws(() => codexReadOnlySessionArgs('/tmp/schema.json', '/repo', [], [insrc, peer] as readonly CodexMcpServerStatus[]),
			(err: unknown) => err instanceof CodexMcpServerOverrideUnsafeError && err.serverName === 'peer');
	}
	for (const name of ['bad\nname', 'bad\ud800name', '']) {
		assert.throws(() => codexReadOnlySessionArgs('/tmp/schema.json', '/repo', [], [insrc, { name, enabled: false }]));
	}
	assert.throws(() => codexReadOnlySessionArgs('/tmp/schema.json', '/repo', [], [insrc, insrc]), /unique/);
	const args = codexReadOnlySessionArgs('/tmp/schema.json', '/repo', [], [insrc, { name: 'peer', enabled: false }]);
	assert.ok(!args[args.indexOf('-c') + 1]!.includes('"peer"'));
});

test('TransportProjectionAndArguments: unsupported discovery prevents judge execution', async () => {
	const f = fakeCli([{ out: codexOk('{"ok":true}') }]);
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([{ name: 'insrc', enabled: true }, { name: 'peer', enabled: true }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		await assert.rejects(p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 10_000, internalRetry: false }), CodexMcpServerOverrideUnsafeError);
		assert.equal(f.mcpListCalls(), 1);
		assert.equal(f.calls().length, 0);
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

test('a claude read-only session runs in the repo with the session arguments and returns the checked answer', async () => {
	const f = fakeCli([{ out: claudeOk({ ok: true }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin, model: 'opus' });
		const res = await p.runReadOnlySession<{ ok: boolean }>('THE PROMPT', SCHEMA, { cwd: f.dir, deadlineMs: 20_000 });
		assert.deepEqual(res, { ok: true });
		const calls = f.calls();
		assert.equal(calls.length, 1);
		assert.deepEqual(calls[0]!.argv, claudeReadOnlySessionArgs(SCHEMA, ['--model', 'opus']));
		assert.equal(realpathSync(calls[0]!.cwd), realpathSync(f.dir));
		assert.equal(calls[0]!.stdin, 'THE PROMPT');
	} finally { f.cleanup(); }
});

test('a codex read-only session takes the LAST message as the answer', async () => {
	const f = fakeCli([{ out: codexOk('I will read the file first.', '{"ok":true}') }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		const res = await p.runReadOnlySession<{ ok: boolean }>('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000 });
		assert.deepEqual(res, { ok: true });
		const argv = f.calls()[0]!.argv;
		assert.deepEqual([argv[0], argv[1], argv[3], argv[4], argv[5], argv[6], argv[7]], ['exec', '--output-schema', '--json', '--sandbox', 'read-only', '-C', f.dir]);
	} finally { f.cleanup(); }
});

test('a session with no checked answer fails', async () => {
	const f = fakeCli([{ out: JSON.stringify({ is_error: false, result: 'prose only' }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin });
		await assert.rejects(p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000 }), /no structured_output/);
		assert.equal(f.calls().length, 1);
	} finally { f.cleanup(); }
});

// --- codex: discovery + the project-config refusal (plan task t4) --------------

test('readOnlySessionOnce throws CodexProjectMcpServersUnexcludableError and calls neither discoverCodexMcpServers nor runCodex when walkProjectMcpConfigLayers returns true', async () => {
	const f = fakeCli([{ out: codexOk('{"ok":true}') }]);
	try {
		mkdirSync(join(f.dir, '.codex'), { recursive: true });
		writeFileSync(join(f.dir, '.codex', 'config.toml'), '[mcp_servers.other]\ncommand = "node"\n', 'utf8');
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000 }),
			(e: unknown) => e instanceof CodexProjectMcpServersUnexcludableError && e.cwd === f.dir,
		);
		assert.equal(f.mcpListCalls(), 0, 'discoverCodexMcpServers was never called');
		assert.equal(f.calls().length, 0, 'runCodex was never called');
	} finally { f.cleanup(); }
});

test('readOnlySessionOnce throws ReadOnlySessionTimeoutError and never calls runCodex when discovery consumes the entire remaining budget', async () => {
	const f = fakeCli([{ out: codexOk('{"ok":true}') }]);
	process.env['INSRC_FAKE_DISCOVERY_SLEEP_MS'] = '2990';
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 3_000, internalRetry: false }),
			ReadOnlySessionTimeoutError,
		);
		assert.equal(f.mcpListCalls(), 1, 'discovery ran once');
		assert.equal(f.calls().length, 0, 'runCodex was never called: discovery left no budget');
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SLEEP_MS']; f.cleanup(); }
});

test('readOnlySessionOnce calls runCodex with the recomputed remaining timeoutMs, not the original, after discovery consumes part of the budget', async () => {
	const f = fakeCli([{ sleepMs: 30_000, out: codexOk('{"ok":true}') }]);
	process.env['INSRC_FAKE_DISCOVERY_SLEEP_MS'] = '1000';
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		const t0 = Date.now();
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 3_000, internalRetry: false }),
			ReadOnlySessionTimeoutError,
		);
		const took = Date.now() - t0;
		// If the original (unrecomputed) budget were reused for the exec call, this
		// would run close to deadlineMs(3000) + deadlineMs(3000) again = ~6000ms.
		// With the recomputed remaining budget it stops close to the ONE shared
		// deadline of 3000ms total (discovery's 1000ms + the ~2000ms left for exec).
		assert.ok(took < 4_500, `stopped within the one shared deadline, not a fresh budget after discovery (took ${took}ms)`);
		assert.equal(f.mcpListCalls(), 1);
		assert.equal(f.calls().length, 1, 'the exec call did start, inside the recomputed remaining budget');
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SLEEP_MS']; f.cleanup(); }
});

test("readOnlySessionOnce throws CodexMcpServerOverrideUnsafeError naming the server codex's own bootstrap-rejection message names (case 1 of 2 unsafe servers)", async () => {
	const f = fakeCli([{ fail: 'Error loading config.toml: invalid transport in `mcp_servers.unsafe-plugin-a`', code: 1 }]);
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([{ name: 'insrc', enabled: true }, { name: 'unsafe-plugin-a', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, internalRetry: false }),
			(e: unknown) => e instanceof CodexMcpServerOverrideUnsafeError && e.serverName === 'unsafe-plugin-a',
		);
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

test("readOnlySessionOnce throws CodexMcpServerOverrideUnsafeError naming the server codex's own bootstrap-rejection message names (case 2 of 2 unsafe servers)", async () => {
	const f = fakeCli([{ fail: 'Error loading config.toml: invalid transport in `mcp_servers.unsafe-plugin-b`', code: 1 }]);
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([{ name: 'insrc', enabled: true }, { name: 'unsafe-plugin-b', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, internalRetry: false }),
			(e: unknown) => e instanceof CodexMcpServerOverrideUnsafeError && e.serverName === 'unsafe-plugin-b',
		);
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

test('readOnlySessionOnce proceeds normally (no new error) when the servers list includes an ordinary server whose override codex accepts, and runCodex succeeds, exactly as today', async () => {
	const f = fakeCli([{ out: codexOk('{"ok":true}') }]);
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([{ name: 'insrc', enabled: true }, { name: 'an-ordinary-server', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		assert.deepEqual(await p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000 }), { ok: true });
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

test("readOnlySessionOnce re-throws the original, unmodified error when runCodex fails for a reason that does NOT match the bootstrap-rejection wording (e.g. a generic non-zero exit, or the existing 'no agent_message item' case)", async () => {
	const f = fakeCli([{ fail: 'unknown option --sandbox', code: 1 }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		const err = await p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, internalRetry: false }).then(() => null, (e: unknown) => e);
		assert.ok(!(err instanceof CodexMcpServerOverrideUnsafeError), 'not translated into the new error');
		assert.equal((err as Error).name, 'CliExitError', 'the same error type runCodex already threw');
		assert.equal((err as Error).message, 'codex exited with 1. stderr=unknown option --sandbox stdout=', 'byte-identical to the untranslated message');
	} finally { f.cleanup(); }
	// The existing "no agent_message item" case also keeps re-throwing unchanged (it is thrown
	// AFTER the new try/catch, so it was never a candidate for translation in the first place).
	const noText = fakeCli([{ out: '' }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: noText.bin });
		const err = await p.runReadOnlySession('P', SCHEMA, { cwd: noText.dir, deadlineMs: 20_000, internalRetry: false }).then(() => null, (e: unknown) => e);
		assert.ok(!(err instanceof CodexMcpServerOverrideUnsafeError), 'not translated into the new error');
		assert.equal((err as Error).message, 'codex read-only session emitted no agent_message item', 'byte-identical to today');
	} finally { noText.cleanup(); }
});

// --- bounded one-retry recovery when a disabled server is unexcludable (LLD amendment) ----

test("readOnlySessionOnce retries once with the offending server removed from the disable list, and succeeds, when the first attempt throws CodexMcpServerOverrideUnsafeError and the servers list has another, safe server remaining", async () => {
	const f = fakeCli([
		{ fail: 'Error loading config.toml: invalid transport in `mcp_servers.unsafe-x`', code: 1 },
		{ out: codexOk('{"ok":true}') },
	]);
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([{ name: 'insrc', enabled: true }, { name: 'unsafe-x', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }, { name: 'safe-y', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		assert.deepEqual(await p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, internalRetry: false }), { ok: true });
		assert.equal(f.calls().length, 2, 'the first attempt and exactly one retry');
		const retryOverride = f.calls()[1]!.argv[f.calls()[1]!.argv.indexOf('-c') + 1]!;
		assert.ok(!retryOverride.includes('"unsafe-x"'), 'the retry drops the offending server from the disable list');
		assert.ok(retryOverride.includes('"safe-y" = { enabled = false }'), 'the retry still disables the other, safe server');
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

test("readOnlySessionOnce retries once with no non-insrc disable overrides at all, and succeeds, when the first attempt's unsafe server was the only non-insrc entry", async () => {
	const f = fakeCli([
		{ fail: 'Error loading config.toml: invalid transport in `mcp_servers.unsafe-x`', code: 1 },
		{ out: codexOk('{"ok":true}') },
	]);
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([{ name: 'insrc', enabled: true }, { name: 'unsafe-x', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		assert.deepEqual(await p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, internalRetry: false }), { ok: true });
		assert.equal(f.calls().length, 2, 'the first attempt and exactly one retry');
		const retryOverride = f.calls()[1]!.argv[f.calls()[1]!.argv.indexOf('-c') + 1]!;
		assert.ok(!retryOverride.includes('enabled = false'), 'the retry emits no disable overrides at all');
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

test('readOnlySessionOnce clears every unexcludable server it encounters in turn, and succeeds once none are left to disable', async () => {
	const f = fakeCli([
		{ fail: 'Error loading config.toml: invalid transport in `mcp_servers.unsafe-x`', code: 1 },
		{ fail: 'Error loading config.toml: invalid transport in `mcp_servers.unsafe-z`', code: 1 },
		{ out: codexOk('{"ok":true}') },
	]);
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([{ name: 'insrc', enabled: true }, { name: 'unsafe-x', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }, { name: 'unsafe-z', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		assert.deepEqual(await p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, internalRetry: false }), { ok: true });
		assert.equal(f.calls().length, 3, 'one attempt per unsafe server plus the final, override-free attempt');
		const finalOverride = f.calls()[2]!.argv[f.calls()[2]!.argv.indexOf('-c') + 1]!;
		assert.ok(!finalOverride.includes('enabled = false'), 'the final attempt disables nothing: both unsafe servers were cleared');
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

test('readOnlySessionOnce throws CodexMcpServerOverrideUnsafeError at the bound (never an unbounded loop) when every attempt, including the last override-free one, still reports a bootstrap-rejection match', async () => {
	const f = fakeCli([
		{ fail: 'Error loading config.toml: invalid transport in `mcp_servers.unsafe-x`', code: 1 },
		{ fail: 'Error loading config.toml: invalid transport in `mcp_servers.unsafe-ghost`', code: 1 },
	]);
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([{ name: 'insrc', enabled: true }, { name: 'unsafe-x', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, internalRetry: false }),
			(e: unknown) => e instanceof CodexMcpServerOverrideUnsafeError && e.serverName === 'unsafe-ghost',
		);
		assert.equal(f.calls().length, 2, 'bounded by the one non-insrc server discovered (maxAttempts = 1 + 1), never a third');
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

test("readOnlySessionOnce re-throws the original, unmodified error (no retry attempted) when the first attempt's failure does not match the bootstrap-rejection pattern", async () => {
	const f = fakeCli([{ fail: 'unknown option --sandbox', code: 1 }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		const err = await p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, internalRetry: false }).then(() => null, (e: unknown) => e);
		assert.ok(!(err instanceof CodexMcpServerOverrideUnsafeError));
		assert.equal((err as Error).message, 'codex exited with 1. stderr=unknown option --sandbox stdout=');
		assert.equal(f.calls().length, 1, 'no retry attempted for a non-matching failure');
	} finally { f.cleanup(); }
});

test("readOnlySessionOnce's retry uses the recomputed remaining budget, not a fresh one, and still throws ReadOnlySessionTimeoutError if the combined attempts exhaust it", async () => {
	const f = fakeCli([
		{ sleepMs: 1_000, fail: 'Error loading config.toml: invalid transport in `mcp_servers.unsafe-x`', code: 1 },
		{ sleepMs: 30_000, out: codexOk('{"ok":true}') },
	]);
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([{ name: 'insrc', enabled: true }, { name: 'unsafe-x', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		const t0 = Date.now();
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 3_000, internalRetry: false }),
			ReadOnlySessionTimeoutError,
		);
		const took = Date.now() - t0;
		// A fresh budget for the retry would let its 30s sleep run far past this; the
		// recomputed remaining budget (~2s left after the first attempt's 1s) cuts it short.
		assert.ok(took < 4_500, `stopped within the one shared deadline, not a fresh budget for the retry (took ${took}ms)`);
		assert.equal(f.calls().length, 2, 'the first attempt and the one retry, both counted');
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; f.cleanup(); }
});

// --- retry and deadline --------------------------------------------------------

test('a transient CLI error is retried once', async () => {
	const f = fakeCli([{ fail: 'API Error: overloaded' }, { out: claudeOk({ ok: true }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin });
		assert.deepEqual(await p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000 }), { ok: true });
		assert.equal(f.calls().length, 2);
	} finally { f.cleanup(); }
});

test('a transient CLI error is never retried more than once', async () => {
	const f = fakeCli([{ fail: 'rate limit exceeded' }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin });
		await assert.rejects(p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000 }), /rate limit/);
		assert.equal(f.calls().length, 2, 'two attempts, not the provider\'s usual three');
	} finally { f.cleanup(); }
});

test('an error that is not transient is not retried', async () => {
	const f = fakeCli([{ fail: 'unknown option --tools' }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin });
		await assert.rejects(p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000 }), /unknown option/);
		assert.equal(f.calls().length, 1);
	} finally { f.cleanup(); }
});

test('a session is stopped at its deadline and that is not retried', async () => {
	const f = fakeCli([{ sleepMs: 30_000, out: claudeOk({ ok: true }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin });
		const t0 = Date.now();
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 1500 }),
			(e: unknown) => e instanceof ReadOnlySessionTimeoutError && e.deadlineMs === 1500 && /time limit of 2s/.test(e.message),
		);
		const took = Date.now() - t0;
		assert.ok(took >= 1400 && took < 6000, `stopped at the deadline (took ${took}ms)`);
		assert.equal(f.calls().length, 1, 'a timeout is not a transient error');
	} finally { f.cleanup(); }
});

test('the retry gets only the time that remains', async () => {
	// First attempt fails transiently after ~1.2s; the retry would need 30s but only ~1.3s is left.
	const f = fakeCli([{ sleepMs: 1200, fail: 'service unavailable' }, { sleepMs: 30_000, out: claudeOk({ ok: true }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin });
		const t0 = Date.now();
		await assert.rejects(p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 2500 }), ReadOnlySessionTimeoutError);
		const took = Date.now() - t0;
		assert.equal(f.calls().length, 2);
		// Given a fresh 2.5s the retry would end near 3.7s; given what remains it ends near 2.5s.
		assert.ok(took >= 2300 && took < 3200, `both attempts fit inside one deadline (took ${took}ms)`);
	} finally { f.cleanup(); }
});

test('no attempt starts once the deadline has passed', async () => {
	// The binary does not exist: starting it would fail with a spawn error, so a
	// timeout error here proves nothing was started.
	const p = new CliProvider({ kind: 'claude', binPath: join(tmpdir(), 'insrc-no-such-cli-binary') });
	await assert.rejects(p.runReadOnlySession('P', SCHEMA, { cwd: tmpdir(), deadlineMs: 0 }), ReadOnlySessionTimeoutError);
	await assert.rejects(p.runReadOnlySession('P', SCHEMA, { cwd: tmpdir(), deadlineMs: -5 }), ReadOnlySessionTimeoutError);
	// With time on the clock the same provider does try to start it, and fails differently.
	await assert.rejects(
		p.runReadOnlySession('P', SCHEMA, { cwd: tmpdir(), deadlineMs: 5000 }),
		(e: unknown) => e instanceof Error && !(e instanceof ReadOnlySessionTimeoutError),
	);
});

// --- the other calls are untouched ----------------------------------------------

test('one-shot calls and the edit session build the same arguments as before', async () => {
	const f = fakeCli([{ out: claudeOk({ ok: true }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin, model: 'opus' });
		await p.complete([{ role: 'user', content: 'hi' }]);
		await p.completeStructured([{ role: 'user', content: 'hi' }], SCHEMA);
		await p.runEditSession('edit', { cwd: f.dir });
		const [complete, structured, edit] = f.calls().map(c => c.argv);
		assert.deepEqual(complete, ['--print', '--output-format', 'json', '--model', 'opus']);
		assert.deepEqual(structured, ['--print', '--output-format', 'json', '--json-schema', JSON.stringify(SCHEMA), '--model', 'opus']);
		assert.deepEqual(edit, ['--print', '--output-format', 'json', '--permission-mode', 'acceptEdits', '--model', 'opus']);
	} finally { f.cleanup(); }
});

// --- a codex run that never starts answering (ISSUE-d4b2cd1c) -------------------

/** What a stalled codex run printed on 2026-10-19 before going silent. */
const codexSilent = (id: string): string =>
	JSON.stringify({ type: 'thread.started', thread_id: id }) + '\n' + JSON.stringify({ type: 'turn.started' }) + '\n';

test('a codex read-only session that produces no model output is killed early and retried once as a fresh run', async () => {
	const f = fakeCli([{ pre: codexSilent('t-silent'), sleepMs: 30_000, out: '' }, { out: codexOk(JSON.stringify({ ok: true })) }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin, codexFirstOutputMs: 1_000 });
		const t0 = Date.now();
		const answer = await p.runReadOnlySession<{ ok: boolean }>('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000 });
		assert.deepEqual(answer, { ok: true });
		assert.equal(f.calls().length, 2, 'the silent run was replaced by a fresh one');
		assert.ok(Date.now() - t0 < 10_000, `the stall was noticed at the first-output limit, not the deadline (took ${Date.now() - t0}ms)`);
	} finally { f.cleanup(); }
});

test('a codex run silent twice fails with its session named, and a run that is answering is never cut by the stall limit', async () => {
	const twice = fakeCli([{ pre: codexSilent('t-again'), sleepMs: 30_000, out: '' }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: twice.bin, codexFirstOutputMs: 1_000 });
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: twice.dir, deadlineMs: 20_000 }),
			(e: unknown) => e instanceof CliStallError && e.sessionId === 't-again',
		);
		assert.equal(twice.calls().length, 2, 'retried once, not more');
	} finally { twice.cleanup(); }
	// Model output printed early, then a long silence: not a stall.
	const slow = fakeCli([{ pre: codexSilent('t-slow') + JSON.stringify({ type: 'item.started', item: { type: 'reasoning' } }) + '\n', sleepMs: 2_500, out: codexOk(JSON.stringify({ ok: true })) }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: slow.bin, codexFirstOutputMs: 1_000 });
		assert.deepEqual(await p.runReadOnlySession('P', SCHEMA, { cwd: slow.dir, deadlineMs: 20_000 }), { ok: true });
		assert.equal(slow.calls().length, 1);
	} finally { slow.cleanup(); }
	assert.ok(CODEX_FIRST_OUTPUT_MS < 600_000, 'the default first-output limit is well under the 10-minute call limit');
});

test('only the read-only session is watched: a one-shot codex call that is silent at first is not cut by the stall limit', async () => {
	const f = fakeCli([{ pre: codexSilent('t-oneshot'), sleepMs: 2_500, out: codexOk(JSON.stringify({ ok: true })) }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin, codexFirstOutputMs: 1_000 });
		assert.deepEqual(await p.completeStructured([{ role: 'user', content: 'hi' }], SCHEMA), { ok: true });
		assert.equal(f.calls().length, 1);
	} finally { f.cleanup(); }
});

// --- the silence limit of a structured codex call (ISSUE-562b1bb5) -------------

const MSGS = [{ role: 'user' as const, content: 'hi' }];
const reasoningStarted = JSON.stringify({ type: 'item.started', item: { type: 'reasoning' } }) + '\n';

test('a structured codex call with stallMs kills a run that prints no output and throws CliStallError', async () => {
	const f = fakeCli([{ sleepMs: 30_000, out: '' }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		const t0 = Date.now();
		await assert.rejects(
			p.completeStructured(MSGS, SCHEMA, { stallMs: 1_000, timeoutMs: 20_000, internalRetry: false }),
			(e: unknown) => e instanceof CliStallError,
		);
		assert.ok(Date.now() - t0 < 10_000, `killed at the silence limit, not the call limit (took ${Date.now() - t0}ms)`);
		assert.equal(f.calls().length, 1);
	} finally { f.cleanup(); }
});

test('a structured codex call with stallMs kills a run that prints an item event and then goes silent, stallMs after its last output', async () => {
	const f = fakeCli([{ pre: codexSilent('t-late'), drip: [{ ms: 600, text: reasoningStarted }], sleepMs: 30_000, out: '' }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		const t0 = Date.now();
		await assert.rejects(
			p.completeStructured(MSGS, SCHEMA, { stallMs: 1_000, timeoutMs: 20_000, internalRetry: false }),
			(e: unknown) => e instanceof CliStallError && e.sessionId === 't-late',
		);
		const took = Date.now() - t0;
		assert.ok(took >= 1_500, `the limit restarted at the item event, 600 ms in (took ${took}ms)`);
		assert.ok(took < 10_000, `killed at the silence limit, not the call limit (took ${took}ms)`);
	} finally { f.cleanup(); }
});

test('a structured codex call that keeps printing within stallMs completes, and without stallMs no watchdog is armed', async () => {
	const drip = [1, 2, 3, 4].map(() => ({ ms: 600, text: reasoningStarted }));
	const busy = fakeCli([{ pre: codexSilent('t-busy'), drip, out: codexOk(JSON.stringify({ ok: true })) }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: busy.bin });
		assert.deepEqual(await p.completeStructured(MSGS, SCHEMA, { stallMs: 1_000, timeoutMs: 20_000, internalRetry: false }), { ok: true });
	} finally { busy.cleanup(); }
	const quiet = fakeCli([{ pre: codexSilent('t-quiet'), sleepMs: 2_500, out: codexOk(JSON.stringify({ ok: true })) }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: quiet.bin, codexFirstOutputMs: 1_000 });
		assert.deepEqual(await p.completeStructured(MSGS, SCHEMA, { timeoutMs: 20_000, internalRetry: false }), { ok: true });
		assert.equal(quiet.calls().length, 1);
	} finally { quiet.cleanup(); }
});

test('claude ignores stallMs and read-only sessions keep the first-output watchdog', async () => {
	const claude = fakeCli([{ sleepMs: 2_500, out: claudeOk({ ok: true }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: claude.bin });
		assert.deepEqual(await p.completeStructured(MSGS, SCHEMA, { stallMs: 1_000, timeoutMs: 20_000, internalRetry: false }), { ok: true });
	} finally { claude.cleanup(); }
	// A read-only session that printed an item early and then went quiet is still answering, not stalled.
	const session = fakeCli([{ pre: codexSilent('t-session') + reasoningStarted, sleepMs: 2_500, out: codexOk(JSON.stringify({ ok: true })) }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: session.bin, codexFirstOutputMs: 1_000 });
		assert.deepEqual(await p.runReadOnlySession('P', SCHEMA, { cwd: session.dir, deadlineMs: 20_000 }), { ok: true });
		assert.equal(session.calls().length, 1);
	} finally { session.cleanup(); }
});

// --- the silence limit of a read-only session (ISSUE-562b1bb5) ------------------

test('a codex read-only session given stallMs is killed after that much stdout silence, also after an early item event, and throws CliStallError', async () => {
	// Silent from the start: killed at stallMs, though the first-output limit is a minute.
	const silent = fakeCli([{ sleepMs: 30_000, out: '' }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: silent.bin, codexFirstOutputMs: 60_000 });
		const t0 = Date.now();
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: silent.dir, deadlineMs: 20_000, stallMs: 1_000, internalRetry: false }),
			(e: unknown) => e instanceof CliStallError,
		);
		assert.ok(Date.now() - t0 < 10_000, `killed at the silence limit, not the deadline (took ${Date.now() - t0}ms)`);
		assert.equal(silent.calls().length, 1);
	} finally { silent.cleanup(); }
	// Model output early, then silence: the first-output watchdog would let it run; the silence limit does not.
	const late = fakeCli([{ pre: codexSilent('t-session-late') + reasoningStarted, drip: [{ ms: 600, text: reasoningStarted }], sleepMs: 30_000, out: '' }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: late.bin, codexFirstOutputMs: 60_000 });
		const t0 = Date.now();
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: late.dir, deadlineMs: 20_000, stallMs: 1_000, internalRetry: false }),
			(e: unknown) => e instanceof CliStallError && e.sessionId === 't-session-late',
		);
		const took = Date.now() - t0;
		assert.ok(took >= 1_500, `the limit restarted at the later item event, 600 ms in (took ${took}ms)`);
		assert.ok(took < 10_000, `killed at the silence limit, not the deadline (took ${took}ms)`);
	} finally { late.cleanup(); }
	// A session that keeps printing within stallMs answers.
	const busy = fakeCli([{ pre: codexSilent('t-session-busy'), drip: [1, 2, 3, 4].map(() => ({ ms: 600, text: reasoningStarted })), out: codexOk(JSON.stringify({ ok: true })) }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: busy.bin, codexFirstOutputMs: 60_000 });
		assert.deepEqual(await p.runReadOnlySession('P', SCHEMA, { cwd: busy.dir, deadlineMs: 20_000, stallMs: 1_000, internalRetry: false }), { ok: true });
	} finally { busy.cleanup(); }
});

test('a codex read-only session without stallMs keeps the first-output watchdog: model output printed early then a long silence is not a stall', async () => {
	const slow = fakeCli([{ pre: codexSilent('t-first') + reasoningStarted, sleepMs: 2_500, out: codexOk(JSON.stringify({ ok: true })) }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: slow.bin, codexFirstOutputMs: 1_000 });
		assert.deepEqual(await p.runReadOnlySession('P', SCHEMA, { cwd: slow.dir, deadlineMs: 20_000, internalRetry: false }), { ok: true });
		assert.equal(slow.calls().length, 1);
	} finally { slow.cleanup(); }
	const silent = fakeCli([{ pre: codexSilent('t-first-silent'), sleepMs: 30_000, out: '' }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: silent.bin, codexFirstOutputMs: 1_000 });
		const t0 = Date.now();
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: silent.dir, deadlineMs: 20_000, internalRetry: false }),
			(e: unknown) => e instanceof CliStallError,
		);
		assert.ok(Date.now() - t0 < 10_000, `no model output is still cut at the first-output limit (took ${Date.now() - t0}ms)`);
	} finally { silent.cleanup(); }
});

test('a size refusal in a claude session envelope is now an InputTooLargeError, and a codex session refusal still is', async () => {
	const refusal = 'Error: turn/start: turn/start failed: Input exceeds the maximum length of 1048576 characters. (code -32602), data: {"input_error_code":"input_too_large","max_chars":1048576,"actual_chars":1247701}';
	// claude: an is_error envelope saying the prompt is too long.
	const claude = fakeCli([{ out: JSON.stringify({ type: 'result', is_error: true, result: 'Prompt is too long' }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: claude.bin });
		const err = await p.runReadOnlySession('P', SCHEMA, { cwd: claude.dir, deadlineMs: 20_000 }).then(() => null, (e: unknown) => e);
		assert.ok(err instanceof InputTooLargeError, `claude: got ${String(err)}`);
		assert.equal(claude.calls().length, 1, 'a size refusal is never resent');
	} finally { claude.cleanup(); }
	// codex: an error event carrying the refusal.
	const codex = fakeCli([{ out: `${JSON.stringify({ type: 'thread.started', thread_id: 't-big' })}\n${JSON.stringify({ type: 'error', message: refusal })}\n` }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: codex.bin });
		const err = await p.runReadOnlySession('P', SCHEMA, { cwd: codex.dir, deadlineMs: 20_000 }).then(() => null, (e: unknown) => e);
		assert.ok(err instanceof InputTooLargeError, `codex: got ${String(err)}`);
		assert.equal(err.maxChars, 1048576);
		assert.equal(codex.calls().length, 1, 'a size refusal is never resent');
	} finally { codex.cleanup(); }
});

// --- reasoning effort (Story a27df028 S001) -------------------------------------

test('with effort, claude invocations carry --effort <e> and codex invocations carry -c model_reasoning_effort=<e>, in complete, structured, edit session and both review sessions', async () => {
	const c = fakeCli([{ out: claudeOk({ ok: true }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: c.bin, model: 'opus', effort: 'high' });
		await p.complete([{ role: 'user', content: 'hi' }]);
		await p.completeStructured([{ role: 'user', content: 'hi' }], SCHEMA);
		await p.runEditSession('edit', { cwd: c.dir });
		await p.runReadOnlySession('P', SCHEMA, { cwd: c.dir, deadlineMs: 20_000 });
		const argvs = c.calls().map(x => x.argv);
		assert.equal(argvs.length, 4);
		for (const argv of argvs) assert.deepEqual(argv.slice(-4), ['--model', 'opus', '--effort', 'high'], argv.join(' '));
		assert.deepEqual(argvs[3], claudeReadOnlySessionArgs(SCHEMA, ['--model', 'opus', '--effort', 'high']));
	} finally { c.cleanup(); }

	const x = fakeCli([{ out: codexOk('{"ok":true}') }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: x.bin, model: 'gpt-6.1-sol', effort: 'medium' });
		await p.complete([{ role: 'user', content: 'hi' }]);
		await p.completeStructured([{ role: 'user', content: 'hi' }], SCHEMA);
		await p.runEditSession('edit', { cwd: x.dir });
		await p.runReadOnlySession('P', SCHEMA, { cwd: x.dir, deadlineMs: 20_000 });
		const argvs = x.calls().map(y => y.argv);
		assert.equal(argvs.length, 4);
		for (const argv of argvs) assert.deepEqual(argv.slice(-4), ['--model', 'gpt-6.1-sol', '-c', 'model_reasoning_effort=medium'], argv.join(' '));
		assert.deepEqual(argvs[3]!.slice(0, 2), ['exec', '--output-schema']);
	} finally { x.cleanup(); }
});

test("without effort every argv is byte-identical to today's", async () => {
	const x = fakeCli([{ out: codexOk('{"ok":true}') }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: x.bin, model: 'gpt-6.1-sol' });
		await p.complete([{ role: 'user', content: 'hi' }]);
		await p.runEditSession('edit', { cwd: x.dir });
		const [complete, edit] = x.calls().map(y => y.argv);
		assert.deepEqual(complete, ['exec', '--json', '--model', 'gpt-6.1-sol']);
		assert.deepEqual(edit, ['exec', '--json', '--full-auto', '--model', 'gpt-6.1-sol']);
	} finally { x.cleanup(); }
	// No model and no effort: no extra arguments at all.
	const c = fakeCli([{ out: claudeOk({ ok: true }) }]);
	try {
		await new CliProvider({ kind: 'claude', binPath: c.bin }).complete([{ role: 'user', content: 'hi' }]);
		assert.deepEqual(c.calls()[0]!.argv, ['--print', '--output-format', 'json']);
	} finally { c.cleanup(); }
});

// --- capabilityPolicy (s3/t2, Epic add-dedicated-security-reviews) -------------

test('capabilityPolicy omitted skips the qualification check entirely (zero calls), defaulting to write-sandboxed -- today\'s exact dispatch is unaffected', async () => {
	const f = fakeCli([{ out: codexOk('{"ok":true}') }]);
	const attempts = _captureCapabilityPolicyAttemptsForTests();
	_resetQualificationCheckCallCountForTests();
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		const res = await p.runReadOnlySession<{ ok: boolean }>('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000 });
		assert.deepEqual(res, { ok: true });
		assert.equal(f.calls().length, 1);
		assert.equal(_qualificationCheckCallCountForTests(), 0, 'isQualifiedForCapabilityPolicy is never called when capabilityPolicy is omitted');
		assert.deepEqual(attempts, ['write-sandboxed', 'write-sandboxed'], 'the outer attempt and the inner codex-loop attempt both resolve the omitted policy to write-sandboxed');
	} finally { _stopCapturingCapabilityPolicyAttemptsForTests(); f.cleanup(); }
});

test("runReadOnlySession rejects an unqualified provider's strict-read-analyze request before spawning any subprocess", async () => {
	const f = fakeCli([{ out: codexOk('{"ok":true}') }]);
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, capabilityPolicy: 'strict-read-analyze' }),
			(e: unknown) => e instanceof UnqualifiedCapabilityPolicyError && /codex/.test(e.message) && /strict-read-analyze/.test(e.message),
		);
		assert.equal(f.calls().length, 0, 'no subprocess was spawned');
		assert.equal(f.mcpListCalls(), 0, 'not even codex mcp discovery ran');
	} finally { f.cleanup(); }
});

test('runReadOnlySession dispatches normally for a qualified provider requesting strict-read-analyze', async () => {
	const f = fakeCli([{ out: claudeOk({ ok: true }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin });
		const res = await p.runReadOnlySession<{ ok: boolean }>('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, capabilityPolicy: 'strict-read-analyze' });
		assert.deepEqual(res, { ok: true });
		assert.equal(f.calls().length, 1);
	} finally { f.cleanup(); }
});

test("readOnlySessionOnce's retry attempt carries the identical capabilityPolicy value as the original call", async () => {
	const f = fakeCli([{ fail: 'API Error: overloaded' }, { out: claudeOk({ ok: true }) }]);
	const attempts = _captureCapabilityPolicyAttemptsForTests();
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin });
		const res = await p.runReadOnlySession<{ ok: boolean }>('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, capabilityPolicy: 'strict-read-analyze' });
		assert.deepEqual(res, { ok: true });
		assert.equal(f.calls().length, 2, 'the first attempt and the one retry, both counted -- neither rejected for an unqualified policy');
		assert.deepEqual(attempts, ['strict-read-analyze', 'strict-read-analyze'], 'both the original attempt and its retry carry the identical capabilityPolicy value');
	} finally { _stopCapturingCapabilityPolicyAttemptsForTests(); f.cleanup(); }
});

test("readOnlySessionOnce's unsafe-MCP-server retry loop carries the identical capabilityPolicy across every attempt, even for codex under 'write-sandboxed' (the only policy codex qualifies for)", async () => {
	const f = fakeCli([
		{ fail: 'Error loading config.toml: invalid transport in `mcp_servers.unsafe-x`', code: 1 },
		{ out: codexOk('{"ok":true}') },
	]);
	process.env['INSRC_FAKE_DISCOVERY_SERVERS'] = JSON.stringify([{ name: 'insrc', enabled: true }, { name: 'unsafe-x', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }, { name: 'safe-y', enabled: true, transport: { type: 'streamable_http', url: 'http://127.0.0.1:9/mcp' } }]);
	const attempts = _captureCapabilityPolicyAttemptsForTests();
	try {
		const p = new CliProvider({ kind: 'codex', binPath: f.bin });
		assert.deepEqual(
			await p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, internalRetry: false, capabilityPolicy: 'write-sandboxed' }),
			{ ok: true },
		);
		assert.equal(f.calls().length, 2, 'the first attempt and exactly one retry, both succeeding under the same explicit capabilityPolicy');
		// One outer-loop push, then two inner unsafe-MCP-server-loop pushes (the failed attempt and its retry) -- all 'write-sandboxed'.
		assert.deepEqual(attempts, ['write-sandboxed', 'write-sandboxed', 'write-sandboxed'], 'every attempt in both loops carries the identical capabilityPolicy value');
	} finally { delete process.env['INSRC_FAKE_DISCOVERY_SERVERS']; _stopCapturingCapabilityPolicyAttemptsForTests(); f.cleanup(); }
});

test("a qualified claude session under capabilityPolicy:'strict-read-analyze' actually closes the MCP surface: its argv carries --strict-mcp-config + an --mcp-config naming ONLY the insrc server, unlike a 'write-sandboxed' session's argv, which carries neither", async () => {
	const f = fakeCli([{ out: claudeOk({ ok: true }) }, { out: claudeOk({ ok: true }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin });
		await p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, capabilityPolicy: 'strict-read-analyze' });
		await p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, capabilityPolicy: 'write-sandboxed' });
		const [strict, sandboxed] = f.calls();
		assert.ok(strict!.argv.includes('--strict-mcp-config'), "strict-read-analyze's argv carries --strict-mcp-config");
		const mcpConfigIndex = strict!.argv.indexOf('--mcp-config');
		assert.ok(mcpConfigIndex >= 0, "strict-read-analyze's argv carries --mcp-config");
		const mcpConfig = JSON.parse(strict!.argv[mcpConfigIndex + 1]!) as { mcpServers: Record<string, { env?: Record<string, string> }> };
		assert.deepEqual(Object.keys(mcpConfig.mcpServers), ['insrc'], '--mcp-config names ONLY the insrc server, excluding every other configured MCP server');
		assert.deepEqual(
			mcpConfig.mcpServers['insrc']!.env?.['INSRC_MCP_TOOL_ALLOWLIST']?.split(',').sort(),
			['insrc_analyze', 'insrc_analyze_step'],
			'the insrc server itself is launched with INSRC_MCP_TOOL_ALLOWLIST, so its OWN non-analyze tools (insrc_build_step, insrc_workflow_approve, ...) are disabled too -- --allowedTools alone never excludes them',
		);
		assert.equal(sandboxed!.argv.includes('--strict-mcp-config'), false, "write-sandboxed's argv carries no MCP scoping at all (today's unchanged behavior)");
		assert.equal(sandboxed!.argv.includes('--mcp-config'), false);
	} finally { f.cleanup(); }
});

test("claudeReadOnlySessionArgs adds --setting-sources user for strict-read-analyze only, and the analyze server command is the daemon's Node path", () => {
	const strict = claudeReadOnlySessionArgs(SCHEMA, ['--model', 'opus'], 'strict-read-analyze');
	const sources = strict.indexOf('--setting-sources');
	assert.ok(sources >= 0, 'a strict session excludes the repository settings');
	assert.equal(strict[sources + 1], 'user', 'user-level settings only: never project or local');
	assert.equal(strict.filter(a => a === '--setting-sources').length, 1);

	const sandboxed = claudeReadOnlySessionArgs(SCHEMA, ['--model', 'opus'], 'write-sandboxed');
	assert.equal(sandboxed.includes('--setting-sources'), false);
	assert.deepEqual(sandboxed, claudeReadOnlySessionArgs(SCHEMA, ['--model', 'opus']), 'write-sandboxed stays the default and is unchanged');

	// Apart from the strict scope, both policies carry the same tool allowlist and model arguments.
	assert.deepEqual([...strict.slice(0, sources), ...strict.slice(strict.indexOf('--mcp-config') + 2)], sandboxed);

	const mcpConfig = JSON.parse(strict[strict.indexOf('--mcp-config') + 1]!) as { mcpServers: Record<string, { command: string }> };
	assert.equal(mcpConfig.mcpServers['insrc']!.command, process.execPath);
});

test('a strict session that fails on the new flag is not retried without it', async () => {
	// A second reply is queued: a retry that dropped the flag would consume it and succeed.
	const f = fakeCli([{ fail: "error: unknown option '--setting-sources'" }, { out: claudeOk({ ok: true }) }]);
	try {
		const p = new CliProvider({ kind: 'claude', binPath: f.bin });
		await assert.rejects(
			p.runReadOnlySession('P', SCHEMA, { cwd: f.dir, deadlineMs: 20_000, capabilityPolicy: 'strict-read-analyze' }),
			/--setting-sources/,
		);
		assert.equal(f.calls().length, 1, 'no second attempt');
		assert.ok(f.calls()[0]!.argv.includes('--setting-sources'));
	} finally { f.cleanup(); }
});
