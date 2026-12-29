/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** `CompletionOpts.noTools` adds the CLI's switches to `complete`, and only then. */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CliProvider, CLAUDE_NO_TOOLS_ARGS, CODEX_NO_TOOLS_ARGS, VIBE_NO_SESSION_ENV } from '../cli-provider.js';

let dir: string;
let bin: string;
before(() => {
	dir = mkdtempSync(join(tmpdir(), 'cli-no-tools-'));
	bin = join(dir, 'cli.mjs');
	// answers as claude (--print) or codex (exec) and records its arguments
	writeFileSync(bin, `#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
for await (const _ of process.stdin) { /* drain the prompt */ }
writeFileSync(${JSON.stringify(join(dir, 'args.json'))}, JSON.stringify(args));
process.stdout.write(args[0] === 'exec'
	? JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'ok' } }) + '\\n'
	: JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'ok' }));
`);
	chmodSync(bin, 0o755);
});
after(() => { rmSync(dir, { recursive: true, force: true }); });

for (const [kind, switches] of [['claude', CLAUDE_NO_TOOLS_ARGS], ['codex', CODEX_NO_TOOLS_ARGS]] as const) {
	test(`${kind} complete: noTools switches the CLI's tools off`, async () => {
		const provider = new CliProvider({ kind, binPath: bin, model: 'm' });
		const run = async (noTools: boolean): Promise<string[]> => {
			const out = await provider.complete([{ role: 'user', content: 'hi' }], noTools ? { noTools } : {});
			assert.equal(out.text, 'ok');
			return JSON.parse(readFileSync(join(dir, 'args.json'), 'utf8')) as string[];
		};
		const off = await run(true);
		const at = off.indexOf(switches[0]!);
		assert.ok(at > 0);
		assert.deepEqual(off.slice(at, at + switches.length), [...switches]);
		assert.ok(off.includes('m'), 'the model is still passed');
		assert.ok(off.includes(kind === 'claude' ? '--no-session-persistence' : '--ephemeral'), 'no session is saved');
		const on = await run(false);
		for (const flag of switches.filter(s => s.startsWith('--'))) assert.ok(!on.includes(flag), flag);
	});
}

for (const kind of ['claude', 'codex'] as const) {
	test(`${kind} complete: a failed noTools call keeps none of its output`, async () => {
		const failing = join(dir, `${kind}-fails.mjs`);
		writeFileSync(failing, `#!/usr/bin/env node
for await (const _ of process.stdin) { /* drain the prompt */ }
process.stdout.write('the private transcript '.repeat(2000));
process.stderr.write('model not available');
process.exit(1);
`);
		chmodSync(failing, 0o755);
		const provider = new CliProvider({ kind, binPath: failing });
		const tmp = mkdtempSync(join(dir, 'tmp-'));
		const saved = process.env['TMPDIR'];
		process.env['TMPDIR'] = tmp;
		const failure = async (noTools: boolean): Promise<string> => {
			try {
				await provider.complete([{ role: 'user', content: 'hi' }], noTools ? { noTools } : {});
			} catch (err) { return (err as Error).message; }
			throw new Error('the call did not fail');
		};
		try {
			const unkept = await failure(true);
			assert.match(unkept, /exited with 1\. model not available/);
			assert.ok(!unkept.includes('private transcript'), unkept);
			assert.equal(existsSync(join(tmp, 'insrc-cli-failures')), false);
			// without the option the output is kept, as before
			await failure(false);
			assert.equal(existsSync(join(tmp, 'insrc-cli-failures')), true);
		} finally {
			if (saved === undefined) delete process.env['TMPDIR']; else process.env['TMPDIR'] = saved;
		}
	});
}

/** A fake CLI that appends one line per run to `<name>.runs` and then does `body`. */
function counted(name: string, body: string): { path: string; runs: () => string[] } {
	const path = join(dir, `${name}.mjs`);
	const log = join(dir, `${name}.runs`);
	writeFileSync(path, `#!/usr/bin/env node
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
for await (const _ of process.stdin) { /* drain the prompt */ }
appendFileSync(${JSON.stringify(log)}, String(process.env['VIBE_SESSION_LOGGING__ENABLED']) + '\\n');
${body}
`);
	chmodSync(path, 0o755);
	return { path, runs: () => readFileSync(log, 'utf8').trim().split('\n') };
}

for (const kind of ['claude', 'codex', 'vibe'] as const) {
	test(`${kind} complete: internalRetry false runs the CLI once on a transient failure`, async () => {
		const cli = counted(`${kind}-busy`, `process.stderr.write('API Error: 503 service unavailable'); process.exit(1);`);
		const provider = new CliProvider({ kind, binPath: cli.path });
		await assert.rejects(provider.complete([{ role: 'user', content: 'hi' }], { noTools: true, internalRetry: false }));
		assert.equal(cli.runs().length, 1);
	});
}

test('claude complete: an error reported with a normal exit is a failure for a noTools call, not its answer', async () => {
	const cli = counted('claude-error', `process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: 'Prompt is too long' }));`);
	const provider = new CliProvider({ kind: 'claude', binPath: cli.path });
	await assert.rejects(provider.complete([{ role: 'user', content: 'hi' }], { noTools: true }), /Prompt is too long/);
	// other callers are unchanged
	assert.equal((await provider.complete([{ role: 'user', content: 'hi' }])).text, 'Prompt is too long');
});

test('vibe complete: noTools turns session logging off for that process only', async () => {
	const cli = counted('vibe-env', `const out = process.argv[process.argv.indexOf('--output-dir') + 1];
mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'export.json'), JSON.stringify({ outcome: 'finished', stop_reason: null, config: {} }));
process.stdout.write('ok\\n');`);
	const provider = new CliProvider({ kind: 'vibe', binPath: cli.path, timeoutMs: 10_000 });
	const saved = process.env['VIBE_SESSION_LOGGING__ENABLED'];
	delete process.env['VIBE_SESSION_LOGGING__ENABLED'];
	try {
		await provider.complete([{ role: 'user', content: 'hi' }], { noTools: true });
		await provider.complete([{ role: 'user', content: 'hi' }]);
		assert.deepEqual(cli.runs(), [VIBE_NO_SESSION_ENV['VIBE_SESSION_LOGGING__ENABLED'], 'undefined']);
		assert.equal(process.env['VIBE_SESSION_LOGGING__ENABLED'], undefined, 'our own environment is not changed');
	} finally {
		if (saved !== undefined) process.env['VIBE_SESSION_LOGGING__ENABLED'] = saved;
	}
});

test('vibe complete: a run that did not finish is a failure for a noTools call, not its answer', async () => {
	for (const [name, report] of [
		['failed', { outcome: 'infrastructure_failure', stop_reason: null }],
		['stopped', { outcome: 'finished', stop_reason: 'max_turns' }],
		['unreported', {}],
	] as const) {
		const cli = counted(`vibe-${name}`, `const out = process.argv[process.argv.indexOf('--output-dir') + 1];
mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'export.json'), ${JSON.stringify(JSON.stringify({ ...report, config: {} }))});
process.stdout.write('half an ans\\n');`);
		const provider = new CliProvider({ kind: 'vibe', binPath: cli.path, timeoutMs: 10_000 });
		await assert.rejects(provider.complete([{ role: 'user', content: 'hi' }], { noTools: true, internalRetry: false }), /vibe run did not finish/, name);
		// other callers are unchanged
		assert.equal((await provider.complete([{ role: 'user', content: 'hi' }])).text, 'half an ans', name);
	}
});
