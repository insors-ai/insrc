/**
 * Story E20261211a21e8a34:S001 t7 — a chat takes no new rows while a save it needs has failed.
 *
 * A buffer of rows is sealed only once saved, so memory stays inside its limits also when saving
 * fails. Whoever is about to add a row asks here first. When the row would seal a buffer that holds
 * unsaved rows, the chat is saved; if the save does not succeed the chat is blocked: the save is
 * retried every five seconds, rows that still arrive are held in order, and waiters resume when a
 * save succeeds.
 *
 * A vscode-free module.
 */
import { appendRow, boundLog } from './session-index.js';
import type { SegmentedLog } from './segmented-log.js';
import type { ChatSession, SaveOptions, TranscriptEntry } from './session-store.js';
import { SEGMENT_BYTES, SEGMENT_ROWS } from './transcript-segments.js';

export const SAVE_RETRY_MS = 5_000;

export const rowBytes = (row: TranscriptEntry): number => Buffer.byteLength(JSON.stringify(row), 'utf8') + 1;

export interface SaveGateDeps {
  /** Writes the chat; throws when it cannot. */
  readonly save: (session: ChatSession, opts?: SaveOptions) => void;
  /** The chat became blocked, or can take rows again. */
  readonly onChange: (session: ChatSession, blocked: boolean) => void;
  readonly retryMs?: number | undefined;
}

export interface SaveGate {
  /** Whether a row of `bytes` may be added now; saves first when that is needed. */
  room(session: ChatSession, bytes?: number): boolean;
  /** Resolves true once `room` holds, false when `signal` aborts or the gate is disposed. */
  wait(session: ChatSession, bytes?: number, signal?: AbortSignal): Promise<boolean>;
  /** Adds the row and returns its index; while blocked it is held, and `later` is told its index. */
  append(session: ChatSession, row: TranscriptEntry, later?: (rowIndex: number) => void): number | undefined;
  blocked(sessionId: string): boolean;
  /** A save made elsewhere for rows already read has failed: the chat is blocked until one succeeds. */
  failed(session: ChatSession): void;
  dispose(): void;
}

interface Blocked {
  session: ChatSession;
  bytes: number;
  readonly held: { row: TranscriptEntry; later: ((rowIndex: number) => void) | undefined }[];
  readonly waiters: Set<(ok: boolean) => void>;
  readonly timer: ReturnType<typeof setInterval>;
}

export function createSaveGate(deps: SaveGateDeps): SaveGate {
  const chats = new Map<string, Blocked>();
  /** For an array its store keeps as an array: how many of its rows are known to be saved. */
  const saved = new WeakMap<readonly TranscriptEntry[], number>();
  const sizes = new WeakMap<TranscriptEntry, number>();

  const sizeOf = (row: TranscriptEntry): number => {
    let size = sizes.get(row);
    if (size === undefined) sizes.set(row, (size = rowBytes(row)));
    return size;
  };

  /** Arrays a successful save left as arrays: their store does not hold histories by segment. */
  const whole = new WeakSet<readonly TranscriptEntry[]>();

  const trySave = (session: ChatSession, opts?: SaveOptions): boolean => {
    try {
      deps.save(session, opts);
      return true;
    } catch {
      return false; // the store's caller logs the reason on the next ordinary save
    }
  };

  /** Whether the row may be added, saving first when the buffer would otherwise be sealed unsaved. */
  const fits = (session: ChatSession, bytes: number): boolean => {
    const transcript = session.transcript;
    const log = boundLog(transcript) as SegmentedLog | undefined;
    if (log !== undefined) {
      if (log.savedRows >= log.totalRows || !log.sealsNext(bytes)) return true;
      return trySave(session) && log.savedRows >= log.totalRows;
    }
    // A short chat is a plain array, which nothing can trim: it is saved and held by segment before
    // it would pass one buffer.
    if (transcript.length === 0) return true;
    let total = bytes;
    for (const row of transcript) total += sizeOf(row);
    if (transcript.length < SEGMENT_ROWS && total <= SEGMENT_BYTES) return true;
    if (!whole.has(transcript)) {
      if (!trySave(session, { segment: true })) return false;
      if (boundLog(session.transcript) !== undefined) return fits(session, bytes);
      whole.add(transcript);
      saved.set(transcript, transcript.length);
      return true;
    }
    // A store that keeps arrays: at most one buffer's worth of rows stays unsaved.
    const known = Math.min(saved.get(transcript) ?? 0, transcript.length);
    let unsaved = bytes;
    for (let i = known; i < transcript.length; i++) unsaved += sizeOf(transcript[i]!);
    if (transcript.length === known || (transcript.length - known < SEGMENT_ROWS && unsaved <= SEGMENT_BYTES)) return true;
    if (!trySave(session)) return false;
    saved.set(transcript, transcript.length);
    return true;
  };

  const release = (id: string, chat: Blocked, ok: boolean): void => {
    clearInterval(chat.timer);
    chats.delete(id);
    for (const resume of chat.waiters) resume(ok);
    chat.waiters.clear();
  };

  const retry = (id: string): void => {
    const chat = chats.get(id);
    if (chat === undefined) return;
    while (chat.held.length > 0) {
      const next = chat.held[0]!;
      if (!fits(chat.session, sizeOf(next.row))) return;
      chat.held.shift();
      const rowIndex = appendRow(chat.session.transcript, next.row);
      next.later?.(rowIndex);
    }
    // The pause ends only with a save that succeeded, not merely with room for a smaller row.
    if (!trySave(chat.session) || !fits(chat.session, chat.bytes)) return;
    release(id, chat, true);
    deps.onChange(chat.session, false);
  };

  const block = (session: ChatSession, bytes: number): Blocked => {
    let chat = chats.get(session.id);
    if (chat !== undefined) {
      chat.session = session;
      chat.bytes = Math.max(chat.bytes, bytes);
      return chat;
    }
    const timer = setInterval(() => retry(session.id), deps.retryMs ?? SAVE_RETRY_MS);
    timer.unref?.();
    chat = { session, bytes, held: [], waiters: new Set(), timer };
    chats.set(session.id, chat);
    deps.onChange(session, true);
    return chat;
  };

  const room = (session: ChatSession, bytes = 0): boolean => {
    if (chats.has(session.id)) return false;
    if (fits(session, bytes)) return true;
    block(session, bytes);
    return false;
  };

  return {
    room,
    wait(session, bytes = 0, signal) {
      if (signal?.aborted === true) return Promise.resolve(false);
      if (room(session, bytes)) return Promise.resolve(true);
      const chat = block(session, bytes);
      return new Promise<boolean>((resolve) => {
        const abort = (): void => { chat.waiters.delete(resume); resolve(false); };
        const resume = (ok: boolean): void => { signal?.removeEventListener('abort', abort); resolve(ok); };
        chat.waiters.add(resume);
        signal?.addEventListener('abort', abort, { once: true });
      });
    },
    append(session, row, later) {
      if (room(session, sizeOf(row))) return appendRow(session.transcript, row);
      block(session, sizeOf(row)).held.push({ row, later });
      return undefined;
    },
    blocked: (id) => chats.has(id),
    failed: (session) => { block(session, 0); },
    dispose() {
      for (const [id, chat] of [...chats]) release(id, chat, false);
    },
  };
}
