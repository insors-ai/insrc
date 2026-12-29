/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The text a locked chat hands over to a new one (LLD-2737080fb55fb7d5-s1, task t2). */

import type { TranscriptLog } from './session-index.js';
import type { TranscriptEntry } from './session-store.js';

export const HANDOVER_DEFAULT_MB = 1;
export const HANDOVER_MIN_MB = 0.1;
export const HANDOVER_MAX_MB = 4;
export const HANDOVER_TOOL_OUTPUT_MAX_CHARS = 2_000;

/** `insrc.chat.handoverMaxMB` as configured, held within its range. */
export function clampHandoverMB(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return HANDOVER_DEFAULT_MB;
	return Math.min(HANDOVER_MAX_MB, Math.max(HANDOVER_MIN_MB, value));
}

export interface HandoverSource {
	/** The rows in time order; empty when the chat has nothing to hand over. */
	readonly text: string;
	/** True when older text was left behind for size. */
	readonly partial: boolean;
}

/** The end of `text`, at most `max` characters, never starting inside a surrogate pair. */
function lastChars(text: string, max: number): string {
	if (text.length <= max) return text;
	const cut = text.slice(text.length - max);
	return /^[\udc00-\udfff]/.test(cut) ? cut.slice(1) : cut;
}

/** One row as text; undefined for a row that is not handed over. */
function render(row: TranscriptEntry): string | undefined {
	if (row.role === 'user') return row.text === '' ? undefined : `User: ${row.text}`;
	if (row.role === 'assistant') return row.text === '' ? undefined : `Assistant: ${row.text}`;
	if (row.role !== 'tool-result') return undefined;
	const output = row.output.length > HANDOVER_TOOL_OUTPUT_MAX_CHARS
		? `…${lastChars(row.output, HANDOVER_TOOL_OUTPUT_MAX_CHARS - 1)}`
		: row.output;
	const lines = [row.command ? `Command: ${row.command}` : '', output ? `Output: ${output}` : ''].filter(l => l !== '');
	return lines.length === 0 ? undefined : lines.join('\n');
}

/**
 * The newest rows of `log` that fit in `maxBytes` of UTF-8, read one at a time from the
 * end so a long chat is never loaded whole. A newest row over the limit keeps its end.
 */
export function handoverSource(log: Pick<TranscriptLog, 'totalRows' | 'row'>, maxBytes: number): HandoverSource {
	const parts: string[] = [];
	let used = 0;
	for (let i = log.totalRows - 1; i >= 0; i--) {
		const row = log.row(i);
		const text = row === undefined ? undefined : render(row);
		if (text === undefined) continue;
		const size = Buffer.byteLength(text, 'utf8') + (parts.length > 0 ? 2 : 0);
		if (used + size > maxBytes) {
			if (parts.length === 0) {
				const bytes = Buffer.from(text, 'utf8');
				let from = bytes.length - maxBytes;
				while (from < bytes.length && (bytes[from]! & 0xc0) === 0x80) from++;
				parts.push(bytes.subarray(from).toString('utf8'));
			}
			return { text: parts.reverse().join('\n\n'), partial: true };
		}
		parts.push(text);
		used += size;
	}
	return { text: parts.reverse().join('\n\n'), partial: false };
}
