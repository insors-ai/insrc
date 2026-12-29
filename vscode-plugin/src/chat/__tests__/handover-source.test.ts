/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { clampHandoverMB, handoverSource, HANDOVER_TOOL_OUTPUT_MAX_CHARS } from '../handover-source.js';
import type { TranscriptEntry } from '../session-store.js';

const at = '2026-12-29T00:00:00.000Z';
const user = (text: string): TranscriptEntry => ({ role: 'user', text, at });
const said = (text: string): TranscriptEntry => ({ role: 'assistant', text, at });
const tool = (command: string, output: string): TranscriptEntry => ({ role: 'tool-result', command, output, at });
const marker: TranscriptEntry = { role: 'marker', text: 'turn stopped', at };

function logOf(rows: readonly TranscriptEntry[]): { totalRows: number; row: (i: number) => TranscriptEntry | undefined; read: number[] } {
	const read: number[] = [];
	return { totalRows: rows.length, row: i => { read.push(i); return rows[i]; }, read };
}

test('Handover source: newest rows up to the size limit in time order, tool output shortened, markers left out, an oversize newest row keeps its end, an empty chat yields nothing', () => {
	const rows = [user('one'), marker, said('two'), tool('ls', 'a.txt'), user('three')];
	assert.deepEqual(handoverSource(logOf(rows), 1_000), { text: 'User: one\n\nAssistant: two\n\nCommand: ls\nOutput: a.txt\n\nUser: three', partial: false });

	// only the newest rows that fit, whole, in time order
	const newest = 'Command: ls\nOutput: a.txt\n\nUser: three';
	assert.deepEqual(handoverSource(logOf(rows), Buffer.byteLength(newest)), { text: newest, partial: true });

	const long = `${'x'.repeat(5_000)}THE END`;
	const out = handoverSource(logOf([tool('run', long)]), 10_000).text;
	assert.ok(out.startsWith('Command: run\nOutput: …x') && out.endsWith('THE END'));
	assert.equal(out.length - 'Command: run\nOutput: '.length, HANDOVER_TOOL_OUTPUT_MAX_CHARS);
	// a user's and the assistant's text are never shortened
	assert.equal(handoverSource(logOf([said(long)]), 10_000).text, `Assistant: ${long}`);

	const big = handoverSource(logOf([user('older'), said(`${'é'.repeat(100)}END`)]), 10);
	assert.equal(big.partial, true);
	assert.ok(big.text.endsWith('END') && Buffer.byteLength(big.text) <= 10 && !big.text.includes('�'), big.text);

	// a size such as 0.1 MB is a fraction of a byte: whatever the alignment, never over it or mid-character
	const limit = 0.1 * 1024 * 1024;
	for (const pad of ['', 'a', 'ab']) {
		const cut = handoverSource(logOf([said(`${'€'.repeat(40_000)}${pad}`)]), limit).text;
		assert.ok(Buffer.byteLength(cut) <= limit && !cut.includes('\ufffd'), `pad "${pad}": ${Buffer.byteLength(cut)} bytes`);
	}

	for (const nothing of [[], [marker], [user(''), tool('', '')]]) {
		assert.deepEqual(handoverSource(logOf(nothing), 1_000), { text: '', partial: false });
	}
});

test('Handover source: only the rows needed are read from a long chat', () => {
	const log = logOf(Array.from({ length: 10_000 }, (_, i) => user(`message ${i}`)));
	const out = handoverSource(log, 100);
	const kept = out.text.split('\n\n').length;
	assert.ok(kept > 1 && out.text.endsWith('message 9999'));
	// the kept rows and the one that no longer fitted, newest first
	assert.deepEqual(log.read, Array.from({ length: kept + 1 }, (_, i) => 9_999 - i));
});

test('Setting: values outside the range are clamped', () => {
	assert.deepEqual([0, -3, 0.1, 2.5, 4, 400].map(clampHandoverMB), [0.1, 0.1, 0.1, 2.5, 4, 4]);
	assert.deepEqual([undefined, '2', Number.NaN].map(clampHandoverMB), [1, 1, 1]);
	const manifest = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { contributes: { configuration: { properties: Record<string, unknown> }[] } };
	const declared = manifest.contributes.configuration.map(s => s.properties['insrc.chat.handoverMaxMB']).filter(p => p !== undefined);
	assert.equal(declared.length, 1);
	assert.deepEqual({ ...(declared[0] as object), markdownDescription: undefined }, { type: 'number', default: 1, minimum: 0.1, maximum: 4, scope: 'machine', markdownDescription: undefined });
});
