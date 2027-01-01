/**
 * Story E20261211a21e8a34:S001 t1 — a session's rows behind one interface, with an index that
 * answers the questions about rows without scanning them.
 *
 * A vscode-free module. The log reads a transcript array; the index holds row positions and flags,
 * never row text. Rows are appended or the tail is cut, and the log follows either on its next use.
 */
import { previewOf } from './row-preview.js';
import type { AttachmentRef } from './attachment-store.js';
import type { TranscriptEntry } from './session-store.js';

export interface SessionIndex {
  /** How many rows have role 'user'. */
  readonly userRows: number;
  /** True when any Q&A reference row exists. */
  readonly hasQa: boolean;
  /** True when any sent message carries an attachment. */
  readonly hasAttachments: boolean;
  /** The rows of the latest agent response (the pinned reply), oldest first; empty with none. */
  readonly pinnedRows: readonly number[];
  /** The row that holds the latest version of diff section `sid`, when it was saved again. */
  latestDiff(sid: string): number | undefined;
  /** True when the latest version of section `sid` says the change was undone. */
  diffWithdrawn(sid: string): boolean;
  /** The row of the sent message that carries this attachment. */
  attachmentRow(attachmentId: string): number | undefined;
}

export interface TranscriptLog {
  readonly totalRows: number;
  row(index: number): TranscriptEntry | undefined;
  /** The rows from `from` up to but not including `end`. */
  slice(from: number, end: number): readonly TranscriptEntry[];
  readonly index: SessionIndex;
}

const ATTACHMENT_KINDS: ReadonlySet<unknown> = new Set(['image', 'file']);
/**
 * An entry of a sent message's attachments as a file may hold it: a string id, and every other field
 * AttachmentRef declares either left out or of its declared type, so showing it converts nothing odd.
 */
export function isAttachmentEntry(entry: unknown): entry is AttachmentRef {
  if (typeof entry !== 'object' || entry === null) return false;
  const a = entry as Record<string, unknown>;
  const absentOr = (value: unknown, fits: boolean): boolean => value === undefined || value === null || fits;
  return typeof a['id'] === 'string' && absentOr(a['name'], typeof a['name'] === 'string') && absentOr(a['kind'], ATTACHMENT_KINDS.has(a['kind']))
    && absentOr(a['size'], typeof a['size'] === 'number') && absentOr(a['path'], typeof a['path'] === 'string');
}

/** The attachment of that id on a sent message. */
export function sentAttachment(log: TranscriptLog, attachmentId: string): AttachmentRef | undefined {
  const at = log.index.attachmentRow(attachmentId);
  if (at === undefined) return undefined;
  const row = log.row(at);
  // A file's list may hold anything beside the entry asked for.
  return row?.role === 'user' ? row.attachments?.find((a) => isAttachmentEntry(a) && a.id === attachmentId) : undefined;
}

/** A session index rows can be added to, in order, once each. */
export interface IndexBuilder extends SessionIndex {
  add(row: TranscriptEntry, at: number): void;
}

/** An empty index to be built while rows are streamed past. */
export function createIndex(): IndexBuilder { return new Index(); }

/** The log a transcript was bound to, when it is a view over a log. */
/** How many leading rows of a plain-array transcript the history file holds; a log read by segment knows this itself. */
const savedPrefix = new WeakMap<readonly TranscriptEntry[], number>();
export function noteSavedRows(transcript: readonly TranscriptEntry[], rows: number): void { savedPrefix.set(transcript, rows); }

/**
 * The rows of a page as the view draws them: a saved diff or command as its preview. A log read by segment
 * holds them that way already; a short chat's plain array is cut here, on its way out, and stays whole in memory.
 */
export function shownRows(transcript: readonly TranscriptEntry[], firstIndex: number, rows: readonly TranscriptEntry[]): readonly TranscriptEntry[] {
  if (boundLog(transcript) !== undefined) return rows;
  const saved = savedPrefix.get(transcript) ?? 0;
  const log = logOver(transcript);
  // A diff section is drawn as its latest version: it is a preview only when that version is saved too.
  const savedRow = (row: TranscriptEntry, at: number): boolean => {
    if (at >= saved) return false;
    if (row.role !== 'diff' || row.sid === undefined) return true;
    const latest = log.index.latestDiff(row.sid);
    return latest === undefined || latest < saved;
  };
  return rows.map((row, i) => (savedRow(row, firstIndex + i) ? previewOf(row) : row));
}

/** The rows `from`..`end` whole: a saved diff or command is read from the file, not taken as the preview held in memory. */
export function wholeRows(log: TranscriptLog, from: number, end: number): readonly TranscriptEntry[] {
  return (log as { sliceWhole?: (a: number, b: number) => readonly TranscriptEntry[] }).sliceWhole?.(from, end) ?? log.slice(from, end);
}

export function boundLog(transcript: readonly TranscriptEntry[]): TranscriptLog | undefined { return viewLogs.get(transcript); }

/** A session going off screen lets its transcript drop every segment but the current buffer; an array has nothing to drop. */
export function releaseRows(transcript: readonly TranscriptEntry[]): void {
  shown.delete(transcript);
  (viewLogs.get(transcript) as { release?: () => void } | undefined)?.release?.();
}

/** A session shown again may hold its older segments. */
export function activateRows(transcript: readonly TranscriptEntry[]): void {
  shown.add(transcript);
  (viewLogs.get(transcript) as { activate?: () => void } | undefined)?.activate?.();
}

/** Make `log` the log of `transcript`, for a transcript that is a view over a log. */
export function bindLog(transcript: readonly TranscriptEntry[], log: TranscriptLog): void { logs.set(transcript, log); viewLogs.set(transcript, log); }

class Index implements IndexBuilder {
  userRows = 0;
  hasQa = false;
  get hasAttachments(): boolean { return this.attachments.size > 0; }
  pinnedRows: number[] = [];
  private readonly diffs = new Map<string, { at: number; withdrawn: boolean }>();
  private readonly withdrawnSections = new Set<string>();
  private readonly attachments = new Map<string, number>();
  /** The rows of each stamped response, and the current run of unstamped assistant rows. */
  private readonly turns = new Map<string, number[]>();
  private legacyRun: number[] = [];

  /** Rows are added in order, once each. The pinned-reply rule is latestAssistantPin's. */
  add(row: TranscriptEntry, at: number): void {
    // A damaged file can hold a line that is JSON but no row (null): it indexes as nothing, and ends a response.
    if (row === null || typeof row !== 'object') { this.legacyRun = []; return; }
    const response = row.role === 'assistant' && row.info !== true ? row : undefined;
    if (response === undefined || response.turnId !== undefined) this.legacyRun = [];
    if (response !== undefined) {
      if (response.turnId === undefined) {
        this.legacyRun.push(at);
        this.pinnedRows = this.legacyRun;
      } else {
        const rows = this.turns.get(response.turnId) ?? [];
        rows.push(at);
        this.turns.set(response.turnId, rows);
        this.pinnedRows = rows;
      }
    }
    if (row.role === 'user') {
      this.userRows++;
      // A file's row may record anything here: only a list's well-formed entries are attachments.
      const sent: readonly unknown[] = Array.isArray(row.attachments) ? row.attachments : [];
      for (const a of sent) if (isAttachmentEntry(a) && !this.attachments.has(a.id)) this.attachments.set(a.id, at);
    }
    if (row.role === 'qa') this.hasQa = true;
    if (row.role === 'diff') {
      if (row.replaces !== undefined) this.diffs.set(row.replaces, { at, withdrawn: row.withdrawn === true });
      else if (row.sid !== undefined && row.withdrawn === true) this.withdrawnSections.add(row.sid);
    }
  }

  latestDiff(sid: string): number | undefined {
    return this.diffs.get(sid)?.at;
  }

  diffWithdrawn(sid: string): boolean {
    return this.diffs.get(sid)?.withdrawn ?? this.withdrawnSections.has(sid);
  }

  attachmentRow(attachmentId: string): number | undefined {
    return this.attachments.get(attachmentId);
  }
}

const logs = new WeakMap<readonly TranscriptEntry[], TranscriptLog>();
/**
 * Transcripts of the sessions on screen. Every other session is off screen: a log starts that way, so
 * no load path has to release it, and a transcript replaced or turned into a view takes the mark with it.
 */
const shown = new WeakSet<readonly TranscriptEntry[]>();

/** Whether a transcript's session is on screen. */
export function isShown(transcript: readonly TranscriptEntry[]): boolean { return shown.has(transcript); }

/** The logs that read from a file: transcripts that are views over a log, not arrays a log was made over. */
const viewLogs = new WeakMap<readonly TranscriptEntry[], TranscriptLog>();

/** The log of a transcript held in memory: one per array, so the index is built once and kept. */
export function logOver(transcript: readonly TranscriptEntry[]): TranscriptLog {
  const known = logs.get(transcript);
  if (known !== undefined) return known;
  const made = makeLog(transcript);
  logs.set(transcript, made);
  return made;
}

/** A log, or an array of rows read as one. */
export function asLog(source: readonly TranscriptEntry[] | TranscriptLog): TranscriptLog {
  return Array.isArray(source) ? logOver(source) : (source as TranscriptLog);
}

/** Add a row at the end and return its absolute index. The one place a panel appends to the array. */
export function appendRow(transcript: TranscriptEntry[], row: TranscriptEntry): number {
  transcript.push(row);
  return transcript.length - 1;
}

function makeLog(transcript: readonly TranscriptEntry[]): TranscriptLog {
  let index = new Index();
  let indexed = 0;
  let lastIndexed: TranscriptEntry | undefined;
  const sync = (): Index => {
    // A cut shows as a shorter array, or as another row where the last indexed one was.
    if (indexed > 0 && transcript[indexed - 1] !== lastIndexed) {
      index = new Index();
      indexed = 0;
    }
    for (; indexed < transcript.length; indexed++) {
      lastIndexed = transcript[indexed]!;
      index.add(lastIndexed, indexed);
    }
    return index;
  };
  return {
    get totalRows() { return transcript.length; },
    row: (i) => transcript[i],
    slice: (from, end) => transcript.slice(from, end),
    get index() { return sync(); },
  };
}
