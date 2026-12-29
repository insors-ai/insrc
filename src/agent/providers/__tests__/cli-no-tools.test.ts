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

import { CliProvider, CLAUDE_NO_TOOLS_ARGS, CODEX_NO_TOOLS_ARGS } from '../cli-provider.js';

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
