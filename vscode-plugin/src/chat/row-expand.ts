/**
 * Story E20261211a21e8a34:S001 t8 — one expanded diff or command at a time.
 *
 * The host reads the one row asked for, cuts it to what the view may take, and keeps nothing.
 * The view holds at most one expansion: showing another removes the one before it.
 */

import { latestDiffVersions } from './transcript-window.js';
import { boundLog } from './session-index.js';
import type { SegmentedLog } from './segmented-log.js';
import type { TranscriptEntry } from './session-store.js';

/** How much of a command's output is shown; the history file keeps all of it. */
export const EXPANDED_OUTPUT_BYTES = 16 * 1024 * 1024;
export const EXPANDED_COMMAND_BYTES = 1024 * 1024;
/** No expansion is larger than this, measured as sent. */
export const EXPANSION_BYTES = 128 * 1024 * 1024;

export interface Expansion {
  /** Absent when the row can no longer be found. */
  readonly row?: TranscriptEntry | undefined;
  readonly note?: string | undefined;
}

/** The first `max` bytes of `text`, never splitting a character. */
function cutText(text: string, max: number): string {
  if (Buffer.byteLength(text, 'utf8') <= max) return text;
  const bytes = Buffer.from(text.slice(0, max), 'utf8'); // a character is at least one byte
  let end = Math.min(max, bytes.length);
  while (end > 0 && end < bytes.length && (bytes[end]! & 0xc0) === 0x80) end--;
  return bytes.toString('utf8', 0, end);
}

const sentBytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value) ?? '', 'utf8');

/** The row at `rowIndex` (a diff: its section's latest version), read without being held. */
function readRow(transcript: readonly TranscriptEntry[], rowIndex: number): TranscriptEntry | undefined {
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= transcript.length) return undefined;
  const log = boundLog(transcript) as SegmentedLog | undefined;
  if (log === undefined) {
    const row = transcript[rowIndex];
    if (row?.role !== 'diff' || row.sid === undefined) return row;
    for (let i = transcript.length - 1; i > rowIndex; i--) {
      const later = transcript[i]!;
      if (later.role === 'diff' && later.replaces === row.sid) return later;
    }
    return row;
  }
  const peeked = { totalRows: log.totalRows, index: log.index, row: (i: number) => log.peek(i), slice: (a: number, b: number) => { const r = log.peek(a); return r === undefined || b <= a ? [] : [r]; } };
  return latestDiffVersions(peeked, rowIndex, rowIndex + 1)[0];
}

/** Room for the message around an expansion: its envelope, type, session id and row number. */
const ENVELOPE_BYTES = 1024;
const DIFF_CUT = 'The rest of this diff is too large to show here.';

/** The answer for one row, never larger than `limit` as sent. */
export function expandRow(transcript: readonly TranscriptEntry[], rowIndex: number, limit: number = EXPANSION_BYTES): Expansion {
  // the command is shown whole when the answer fits, and cut only when it would not
  for (const commandMax of [Number.POSITIVE_INFINITY, EXPANDED_COMMAND_BYTES]) {
    const expansion = cutRow(transcript, rowIndex, limit, commandMax);
    if (sentBytes(expansion) + ENVELOPE_BYTES <= limit) return expansion;
  }
  return { note: 'This row is too large to show here.' };
}

function cutRow(transcript: readonly TranscriptEntry[], rowIndex: number, limit: number, commandMax: number): Expansion {
  const row = readRow(transcript, rowIndex);
  if (row?.role === 'tool-result') {
    const output = cutText(row.output, EXPANDED_OUTPUT_BYTES);
    // A row read from a file may carry an explicit null where the command is left out.
    const command = typeof row.command === 'string' ? cutText(row.command, commandMax) : row.command;
    const cut = output !== row.output;
    const commandCut = command !== row.command;
    return {
      row: { ...row, output, ...(command === undefined ? {} : { command }) },
      ...(cut || commandCut ? { note: `Only the first ${cut ? '16 MB of the output' : ''}${cut && commandCut ? ' and ' : ''}${commandCut ? '1 MB of the command' : ''} are shown. The history file keeps all of it.` } : {}),
    };
  }
  if (row?.role === 'diff' && row.withdrawn !== true) {
    let size = sentBytes({ row: { ...row, lines: [] }, note: DIFF_CUT }) + ENVELOPE_BYTES;
    let kept = 0;
    while (kept < row.lines.length) {
      size += sentBytes(row.lines[kept]) + 1;
      if (size > limit) break;
      kept++;
    }
    if (kept === row.lines.length) return { row };
    return { row: { ...row, lines: row.lines.slice(0, kept) }, note: DIFF_CUT };
  }
  return {};
}

/**
 * The view's side: `show(message)` removes the expansion on screen, if any, and draws this one
 * under the row it belongs to (at the end of the chat when that row is not drawn).
 */
export function rowExpandWebviewSource(): string {
  return `function(host,getReg){var box=null;var openAt=-1;` +
    `function add(cls,text){var e=document.createElement('pre');e.className=cls;e.textContent=text;box.appendChild(e);}` +
    `function clear(){if(box&&box.parentNode)box.parentNode.removeChild(box);box=null;if(openAt>=0)mark(openAt,false);openAt=-1;}` +
    // the row's own expand button shows which state it is in; clicking it while open takes the expansion away
    `function mark(i,openNow){var at=host.querySelector?host.querySelector('[data-row="'+Number(i)+'"]'):null;var b=at&&at.querySelector?at.querySelector('.insrc-expand'):null;if(!b)return;` +
    `var tip=openNow?'Hide the whole row':'Show the whole row';if(b.setAttribute){b.setAttribute('aria-label',tip);b.setAttribute('title',tip);}b.textContent=openNow?'\\u2921':'\\u2922';}` +
    `function show(m){clear();box=document.createElement('div');box.className='insrc-expanded';var r=m.row;` +
    // drawn as the chat draws the row itself (themed), opened in full
    `var reg=getReg?getReg():null;var drawn=null;if(r&&reg&&reg.expanded){try{drawn=reg.expanded(r);}catch(e){drawn=null;}}` +
    `if(drawn){box.className='insrc-expanded insrc-expanded--drawn';box.appendChild(drawn);}` +
    `else if(!r){if(!m.note)add('insrc-expanded__note','This row is no longer available.');}` +
    `else if(r.role==='diff'){add('insrc-expanded__head',String(r.path));add('insrc-expanded__body',(r.lines||[]).join('\\n'));if(r.omitted>0)add('insrc-expanded__note',r.omitted+' more line'+(r.omitted===1?'':'s')+' not saved');}` +
    `else{if(r.command!=null)add('insrc-expanded__head',String(r.command));add('insrc-expanded__body',String(r.output));}` +
    `if(m.note)add('insrc-expanded__note',m.note);` +
    `var at=host.querySelector?host.querySelector('[data-row="'+Number(m.rowIndex)+'"]'):null;` +
    `if(at&&at.parentNode)at.parentNode.insertBefore(box,at.nextSibling);else host.appendChild(box);openAt=Number(m.rowIndex);if(r)mark(openAt,true);}` +
    `return {show:show,clear:clear,isOpen:function(i){return openAt===Number(i)&&box!==null;},toggle:function(i,ask){if(openAt===Number(i)&&box!==null){clear();return;}ask(i);}};}`;
}

/** A diff over this many bytes (its whole file's patch) is opened in the diff view from git, not expanded in the chat. */
export const DIFF_VIEW_BYTES = 16 * 1024 * 1024;

export interface BlobDiffTarget { readonly path: string; readonly oldBlob?: string | undefined; readonly newBlob?: string | undefined }

/** What the diff view needs for the diff row at `rowIndex`, or undefined when the row is no such diff. */
export function blobDiffTarget(transcript: readonly TranscriptEntry[], rowIndex: number): BlobDiffTarget | undefined {
  const row = readRow(transcript, rowIndex);
  if (row?.role !== 'diff' || row.withdrawn === true || row.binary === true) return undefined;
  if (row.oldBlob === undefined && row.newBlob === undefined) return undefined;
  return { path: row.path, oldBlob: row.oldBlob, newBlob: row.newBlob };
}
