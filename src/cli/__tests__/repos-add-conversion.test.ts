/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Story e1bfe4a4e63b6e95 s4, task t7: the Repos pane's add flow reads repo.add's `conversion`
 * and asks before any repo.convert call. The service test talks to a recording socket under a
 * temporary HOME (set before the client module loads, so its socket path is the test's).
 * Run: npx tsx --test --test-force-exit src/cli/__tests__/repos-add-conversion.test.ts
 */

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { render } from 'ink-testing-library';

const home = mkdtempSync(join(tmpdir(), 'insrc-t7-'));
mkdirSync(join(home, '.insrc'), { recursive: true });
process.env['HOME'] = home;
after(() => rmSync(home, { recursive: true, force: true }));

const { App } = await import('../app.js');
const { addRepo, convertRepo } = await import('../services/repo.js');
const { settle, fakeServices } = await import('./helpers/fake-services.js');

/** Answers repo.add with `addResult` and repo.convert with `convertResult`, recording every call. */
async function recordingDaemon(addResult: unknown, convertResult: unknown): Promise<{ seen: Array<{ method: string; params: unknown }>; close: () => Promise<void> }> {
	const seen: Array<{ method: string; params: unknown }> = [];
	const server = createServer((socket: Socket) => {
		let buffer = '';
		socket.on('data', chunk => {
			buffer += chunk.toString();
			const lines = buffer.split('\n'); buffer = lines.pop() ?? '';
			for (const line of lines) {
				if (!line.trim()) continue;
				const req = JSON.parse(line) as { id: number; method: string; params: unknown };
				seen.push({ method: req.method, params: req.params });
				socket.write(JSON.stringify({ id: req.id, result: req.method === 'repo.add' ? addResult : convertResult }) + '\n');
			}
		});
		socket.on('error', () => { /* client vanished */ });
	});
	await new Promise<void>(res => server.listen(join(home, '.insrc', 'daemon.sock'), () => res()));
	return { seen, close: () => new Promise<void>(res => server.close(() => res())) };
}

test('addRepo returns the conversion field, and convertRepo calls repo.convert apply and reports its failures', async () => {
	const conversion = { schema: 'older', conversion: 'offered', changes: 2 };
	const ok = await recordingDaemon({ ok: true, conversion }, { mode: 'apply', plan: {} });
	try {
		assert.deepEqual(await addRepo(home), { path: home, conversion });
		assert.deepEqual(await convertRepo(home), { ok: true });
		assert.deepEqual(ok.seen.map(s => s.method), ['repo.add', 'repo.convert']);
		assert.deepEqual(ok.seen[1]!.params, { repo: home, mode: 'apply' });
	} finally { await ok.close(); }

	const failed = await recordingDaemon({ ok: true }, { error: 'conversion incomplete', failures: [{ path: '.insrc/artifacts/A.json', reason: 'unreadable' }] });
	try {
		assert.deepEqual(await addRepo(home), { path: home }, 'an older daemon sends no conversion');
		assert.deepEqual(await convertRepo(home), { ok: false, error: 'conversion incomplete', failures: [{ path: '.insrc/artifacts/A.json', reason: 'unreadable' }] });
	} finally { await failed.close(); }
});

/** The frame as one line: panel borders and line breaks removed, so wrapped text matches. */
const flatFrame = (frame: string | undefined): string => (frame ?? '').replace(/[│╭╮╰╯─\s]+/g, ' ');

/** Drive the Repos pane's add flow to the end of the steering prompts. */
async function addThroughPane(stdin: { write(s: string): void }): Promise<void> {
	for (const key of ['2', 'a', '/tmp/older-repo', '\r', 'n', 'n', 'n']) { stdin.write(key); await settle(); }
}

test('Repos add flow: conversion surfaced, prompt before repo.convert, decline calls nothing', async () => {
	// offered + decline: the prompt shows, nothing converts
	const declined = fakeServices();
	const declineConverts: string[] = [];
	declined.repo.add = async p => ({ path: p, conversion: { schema: 'older', conversion: 'offered', changes: 3 } });
	declined.repo.convert = async p => { declineConverts.push(p); return { ok: true }; };
	const a = render(createElement(App, { services: declined, pollMs: 0 }));
	await settle(); await addThroughPane(a.stdin); await settle();
	assert.match(flatFrame(a.lastFrame()), /older format \(3 changes\)/, 'the conversion offer is shown');
	assert.deepEqual(declineConverts, [], 'nothing is converted before an answer');
	a.stdin.write('n'); await settle();
	assert.deepEqual(declineConverts, [], 'declining calls nothing');
	assert.match(flatFrame(a.lastFrame()), /not converted/);
	a.unmount();

	// offered + yes: repo.convert runs once and the result is shown
	const accepted = fakeServices();
	const acceptConverts: string[] = [];
	accepted.repo.add = async p => ({ path: p, conversion: { schema: 'older', conversion: 'offered', changes: 3 } });
	accepted.repo.convert = async p => { acceptConverts.push(p); return { ok: true }; };
	const b = render(createElement(App, { services: accepted, pollMs: 0 }));
	await settle(); await addThroughPane(b.stdin); await settle();
	b.stdin.write('y'); await settle(); await settle();
	assert.deepEqual(acceptConverts, ['/tmp/older-repo']);
	assert.match(flatFrame(b.lastFrame()), /converted the workflow records/);
	b.unmount();

	// offered + yes, failed apply: each failure is shown
	const failing = fakeServices();
	failing.repo.add = async p => ({ path: p, conversion: { schema: 'older', conversion: 'offered' } });
	failing.repo.convert = async () => ({ ok: false, error: 'conversion incomplete', failures: [{ path: '.insrc/artifacts/A.json', reason: 'unreadable' }] });
	const c = render(createElement(App, { services: failing, pollMs: 0 }));
	await settle(); await addThroughPane(c.stdin); await settle();
	c.stdin.write('y'); await settle(); await settle();
	assert.match(flatFrame(c.lastFrame()), /A\.json: unreadable/);
	c.unmount();

	// failed at add: the failures are shown and no prompt is offered
	const preFailed = fakeServices();
	const preConverts: string[] = [];
	preFailed.repo.add = async p => ({ path: p, conversion: { schema: 'older', conversion: 'failed', failures: [{ path: '.insrc/artifacts/B.json', reason: 'unknown status' }] } });
	preFailed.repo.convert = async p => { preConverts.push(p); return { ok: true }; };
	const d = render(createElement(App, { services: preFailed, pollMs: 0 }));
	await settle(); await addThroughPane(d.stdin); await settle();
	const frame = flatFrame(d.lastFrame());
	assert.match(frame, /B\.json: unknown status/);
	assert.doesNotMatch(frame, /convert them to the current format now/);
	assert.deepEqual(preConverts, []);
	d.unmount();
});

test('Repos add flow: an offer that arrives after the pane is left is asked when the Repos pane opens again, and the keyboard stays free meanwhile', async () => {
	const svc = fakeServices();
	const converts: string[] = [];
	let release!: () => void;
	const pending = new Promise<void>(res => { release = res; });
	svc.repo.add = async p => { await pending; return { path: p, conversion: { schema: 'older', conversion: 'offered', changes: 1 } }; };
	svc.repo.convert = async p => { converts.push(p); return { ok: true }; };
	const r = render(createElement(App, { services: svc, pollMs: 0 }));
	await settle(); await addThroughPane(r.stdin);
	r.stdin.write('1'); await settle();             // leave the Repos pane while repo.add is pending
	release(); await settle(); await settle();
	assert.match(flatFrame(r.lastFrame()), /open the Repos pane to convert/, 'the user is told where to answer');
	r.stdin.write('3'); await settle();             // tab switching still works: the keyboard was not captured
	assert.match(r.lastFrame() ?? '', /│ Workflows/, 'the Workflows pane body is shown');
	assert.doesNotMatch(flatFrame(r.lastFrame()), /convert them to the current format now/);
	r.stdin.write('2'); await settle(); await settle(); // back to Repos: the held offer is asked
	assert.match(flatFrame(r.lastFrame()), /convert them to the current format now/, 'the held offer is asked');
	assert.deepEqual(converts, [], 'nothing converts before an answer');
	r.stdin.write('y'); await settle(); await settle();
	assert.deepEqual(converts, ['/tmp/older-repo']);
	r.unmount();
});

test('Repos add flow: two adds whose offers overlap are asked one after the other', async () => {
	const svc = fakeServices();
	const converts: string[] = [];
	const gates = new Map<string, () => void>();
	svc.repo.add = async p => { await new Promise<void>(res => gates.set(p, res)); return { path: p, conversion: { schema: 'older', conversion: 'offered', changes: 1 } }; };
	svc.repo.convert = async p => { converts.push(p); return { ok: true }; };
	const r = render(createElement(App, { services: svc, pollMs: 0 }));
	await settle();
	for (const key of ['2', 'a', '/tmp/first', '\r', 'n', 'n', 'n']) { r.stdin.write(key); await settle(); }
	for (const key of ['a', '/tmp/second', '\r', 'n', 'n', 'n']) { r.stdin.write(key); await settle(); }
	gates.get('/tmp/first')!(); await settle(); await settle();
	gates.get('/tmp/second')!(); await settle(); await settle();
	assert.match(flatFrame(r.lastFrame()), /convert them to the current format now/, 'the first offer is asked');
	assert.deepEqual(converts, [], 'nothing converts before an answer');
	r.stdin.write('y'); await settle(); await settle();
	assert.deepEqual(converts, ['/tmp/first'], 'yes converts the repository the prompt was for');
	assert.match(flatFrame(r.lastFrame()), /convert them to the current format now/, 'the second offer is asked next');
	r.stdin.write('n'); await settle(); await settle();
	assert.deepEqual(converts, ['/tmp/first'], 'declining the second converts nothing more');
	assert.match(flatFrame(r.lastFrame()), /not converted: \/tmp\/second/);
	assert.doesNotMatch(flatFrame(r.lastFrame()), /convert them to the current format now/, 'no prompt is left open');
	r.unmount();
});

test('Repos add flow: an add that finishes after the user left Repos and came back is asked in the reopened pane', async () => {
	const svc = fakeServices();
	const converts: string[] = [];
	let release!: () => void;
	const pending = new Promise<void>(res => { release = res; });
	svc.repo.add = async p => { await pending; return { path: p, conversion: { schema: 'older', conversion: 'offered', changes: 1 } }; };
	svc.repo.convert = async p => { converts.push(p); return { ok: true }; };
	const r = render(createElement(App, { services: svc, pollMs: 0 }));
	await settle(); await addThroughPane(r.stdin);
	r.stdin.write('1'); await settle();             // leave Repos while repo.add is pending
	r.stdin.write('2'); await settle();             // and come back before it answers
	release(); await settle(); await settle();
	assert.match(flatFrame(r.lastFrame()), /convert them to the current format now/, 'the reopened pane asks the offer');
	assert.deepEqual(converts, []);
	r.stdin.write('n'); await settle();
	assert.deepEqual(converts, [], 'declining converts nothing');
	r.unmount();
});
