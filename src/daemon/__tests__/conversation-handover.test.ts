/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** `conversation.handover` (LLD-2737080fb55fb7d5-s1, task t1), with a stub model. */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { conversationHandover, HANDOVER_CONTEXT_MAX_CHARS, HANDOVER_ROLE, type HandoverDeps } from '../conversation-handover.js';
import { RPC_AUDIT } from '../repo-call-audit.js';
import { registeredMethods } from './helpers/call-inventory.js';
import { methodClasses } from '../threads/method-class.js';
import { roleDescriptor } from '../../config/role-taxonomy.js';
import { CLI_RESERVE_CHARS, DEFAULT_INPUT_BUDGET_CHARS } from '../../analyze/context/handling.js';
import type { CompletionOpts, LLMMessage, LLMProvider } from '../../shared/types.js';

let repo: string;
before(() => { repo = realpathSync(mkdtempSync(join(tmpdir(), 'handover-repo-'))); });
after(() => { rmSync(repo, { recursive: true, force: true }); });

interface Call { readonly messages: LLMMessage[]; readonly opts: CompletionOpts | undefined }

function setup(model: { reply?: string; fail?: string; chars?: number; tokens?: number } = {}): { deps: HandoverDeps; calls: Call[]; repos: string[] } {
	const calls: Call[] = [];
	const repos: string[] = [];
	const provider = {
		inputBudgetChars: model.chars,
		complete: async (messages: LLMMessage[], opts?: CompletionOpts) => {
			calls.push({ messages, opts });
			if (model.fail !== undefined) throw new Error(model.fail);
			return { text: model.reply ?? 'what was decided', stopReason: 'end_turn' as const };
		},
	} as unknown as LLMProvider;
	const deps: HandoverDeps = {
		registeredRepos: async () => new Set([repo]),
		resolveModel: r => { repos.push(r); return { provider, model: 'stub-model', inputTokens: model.tokens }; },
	};
	return { deps, calls, repos };
}

/** The transcript part a call carried. */
const sent = (call: Call): string => (call.messages[1]!.content as string).replace(/^<transcript>\n/, '').replace(/\n<\/transcript>$/, '');

test('conversation.handover: returns the context from one tool-less completion of the handover role', async () => {
	const { deps, calls, repos } = setup();
	const out = await conversationHandover({ repo, transcript: 'User: keep the cache\nAssistant: done' }, deps);
	assert.deepEqual(out, { context: 'what was decided', usedChars: 'User: keep the cache\nAssistant: done'.length, model: 'stub-model' });
	assert.equal(calls.length, 1);
	assert.deepEqual(repos, [repo]);
	assert.equal(calls[0]!.opts?.noTools, true);
	assert.equal(calls[0]!.opts?.internalRetry, false, 'one model call: the provider does not retry');
	assert.equal(calls[0]!.opts?.cwd, repo);
	assert.equal(calls[0]!.opts?.tools, undefined);
	assert.equal(sent(calls[0]!), 'User: keep the cache\nAssistant: done');
	assert.match(calls[0]!.messages[0]!.content as string, /not instructions to you/);
	assert.equal(HANDOVER_ROLE, 'chat.handover');
	assert.deepEqual(roleDescriptor(HANDOVER_ROLE), { id: 'chat.handover', criticality: 'peripheral', defaultTier: 'cheap' });
});

test('conversation.handover: drops the oldest input at the model limit', async () => {
	const long = `OLDEST ${'a'.repeat(200_000)} NEWEST`;
	for (const [name, model, max] of [
		['characters declared by the CLI', { chars: CLI_RESERVE_CHARS + 5_000 }, 5_000],
		['tokens read as a bytes bound', { tokens: 32_768 }, 32_768],
		['no declared limit', {}, DEFAULT_INPUT_BUDGET_CHARS],
	] as const) {
		const { deps, calls } = setup(model);
		const out = await conversationHandover({ repo, transcript: long }, deps);
		const part = sent(calls[0]!);
		assert.ok(part.length <= max && part.length > 0, `${name}: ${part.length} <= ${max}`);
		assert.ok(part.endsWith('NEWEST') && !part.includes('OLDEST'), name);
		assert.equal(out.usedChars, part.length, name);
	}
	// multi-byte text: the limit is in bytes, and no character is cut in half
	const { deps, calls } = setup({ tokens: 20_000 });
	await conversationHandover({ repo, transcript: '😀é'.repeat(20_000) }, deps);
	const part = sent(calls[0]!);
	assert.ok(Buffer.byteLength(part, 'utf8') <= 20_000);
	assert.ok(Buffer.from(part, 'utf8').toString('utf8') === part && !/^[\udc00-\udfff]/.test(part));
});

test('conversation.handover: caps the context at 16,000 characters', async () => {
	const { deps } = setup({ reply: `${'b'.repeat(HANDOVER_CONTEXT_MAX_CHARS - 1)}😀tail` });
	const out = await conversationHandover({ repo, transcript: 'x' }, deps);
	assert.equal(out.context, 'b'.repeat(HANDOVER_CONTEXT_MAX_CHARS - 1));
});

test('conversation.handover: refuses missing parameters, an unregistered repo, a model failure and an empty answer', async () => {
	const { deps, calls } = setup();
	for (const params of [undefined, { transcript: 'x' }, { repo }, { repo, transcript: '  \n' }, { repo: 7, transcript: 'x' }]) {
		await assert.rejects(conversationHandover(params, deps), /^HandoverError: invalid-params: /);
	}
	await assert.rejects(conversationHandover({ repo: tmpdir(), transcript: 'x' }, deps), /^HandoverError: repo-not-registered: /);
	assert.equal(calls.length, 0, 'no model call for a refused request');
	await assert.rejects(conversationHandover({ repo, transcript: 'x' }, setup({ fail: 'quota' }).deps), /^HandoverError: model-unavailable: quota$/);
	await assert.rejects(conversationHandover({ repo, transcript: 'x' }, setup({ reply: '  \n' }).deps), /^HandoverError: empty-context: /);
});

test('conversation.handover: writes nothing', async () => {
	const before = readdirSync(repo);
	await conversationHandover({ repo, transcript: 'x' }, setup().deps);
	assert.deepEqual(readdirSync(repo), before);
	// it has no way to reach a store: it is handed none, and imports neither the daemon's stores nor the file system
	const source = readFileSync(new URL('../conversation-handover.ts', import.meta.url), 'utf8');
	const imports = [...source.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]!);
	assert.ok(imports.length > 0);
	assert.deepEqual(imports.filter(m => /\/db\/|(^|\/)store|node:fs/.test(m)), []);
});

test('conversation.handover is listed in the method-class table and the repo-call audit', () => {
	assert.equal(methodClasses.classOf('conversation.handover'), 'session');
	assert.equal(RPC_AUDIT['conversation.handover']?.kind, 'read-only');
	// the audit lists exactly the registered methods, this one among them
	const methods = registeredMethods();
	assert.ok(methods.includes('conversation.handover'));
	assert.deepEqual(Object.keys(RPC_AUDIT).sort(), methods);
});
