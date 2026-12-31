/**
 * ISSUE-6062cafbcac5d979: read a running Vibe turn's tool starts from Vibe's own session
 * journal, because the headless `--output streaming` stdout says nothing while a tool runs.
 *
 * Vibe (3.2.9, store format `mistral.vibe.unified-session-store/v1`) appends an
 * `action_intent` record of kind `tool` to
 * `<vibeHome>/logs/session/unified/<sessionId>/journal/*.jsonl` before it runs a tool, and an
 * `action_result` with the same `action_id` once it has finished. The intent's
 * `request.call_id` equals the stdout effect line's `toolCallId`.
 *
 * The journal is Vibe's internal format, not a documented interface, so this reader fails
 * closed: an unknown store format, a missing folder or a read error ends it quietly with one
 * warning, and the caller keeps today's behaviour. It only ever reads.
 */
import { open, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export const VIBE_STORE_FORMAT = 'mistral.vibe.unified-session-store/v1';

/** One tool call Vibe has started in this turn. */
export interface VibeToolStart {
  /** The journal's `request.call_id`; equals the stdout effect's `toolCallId`. */
  callId: string;
  /** `request.call.name`, e.g. `file_system.bash` or `mcp_insrc.insrc_present`. */
  toolName: string;
  /** `request.call.arguments`. */
  input: Record<string, unknown>;
}

/** The read-only file operations the reader needs; a test seam. */
export interface VibeJournalFs {
  readFile(path: string): Promise<Buffer>;
  readdir(path: string): Promise<string[]>;
  /** The bytes of `path` from byte `offset` to its current end (empty when none). */
  readFrom(path: string, offset: number): Promise<Buffer>;
}

export interface VibeJournalLogger {
  warn(message: string): void;
}

export interface ReadVibeJournalOptions {
  vibeHome: string;
  sessionId: string;
  vibeTurnId: string;
  pollMs?: number | undefined;
  /** How long to wait for the session folder before giving up; default 5000 ms. */
  waitMs?: number | undefined;
  signal: AbortSignal;
  fs?: VibeJournalFs | undefined;
  /** Required: every way the reader gives up is reported once here. */
  log: VibeJournalLogger;
}

/**
 * The bytes of `path` from `offset` to the size seen when it was opened. Loops over short
 * reads (at most `maxChunk` bytes each; the platform's own limit otherwise), so an intent is
 * never returned without a result that was already written after it.
 */
export async function readFileFrom(path: string, offset: number, maxChunk = Number.MAX_SAFE_INTEGER): Promise<Buffer> {
  const fh = await open(path, 'r');
  try {
    const { size } = await fh.stat();
    if (size <= offset) return Buffer.alloc(0);
    const buf = Buffer.alloc(size - offset);
    let got = 0;
    while (got < buf.length) {
      const { bytesRead } = await fh.read(buf, got, Math.min(maxChunk, buf.length - got), offset + got);
      if (bytesRead === 0) break; // truncated under us: return what is there
      got += bytesRead;
    }
    return buf.subarray(0, got);
  } finally {
    await fh.close();
  }
}

const DEFAULT_FS: VibeJournalFs = {
  readFile: (p) => readFile(p),
  readdir: (p) => readdir(p),
  readFrom: (p, offset) => readFileFrom(p, offset),
};

const ABORTED = Symbol('aborted');

const TIMED_OUT = Symbol('timed-out');

/**
 * Resolves with the operation's result, with ABORTED as soon as the signal aborts, or with
 * TIMED_OUT once `deadline` (epoch ms) passes, when one is given.
 */
function unlessAborted<T>(op: Promise<T>, signal: AbortSignal, deadline?: number): Promise<T | typeof ABORTED | typeof TIMED_OUT> {
  if (signal.aborted) { op.catch(() => {}); return Promise.resolve(ABORTED); }
  return new Promise((resolve, reject) => {
    const timer = deadline === undefined ? undefined : setTimeout(() => { cleanup(); op.catch(() => {}); resolve(TIMED_OUT); }, Math.max(0, deadline - Date.now()));
    const onAbort = (): void => { cleanup(); op.catch(() => {}); resolve(ABORTED); };
    const cleanup = (): void => { if (timer !== undefined) clearTimeout(timer); signal.removeEventListener('abort', onAbort); };
    signal.addEventListener('abort', onAbort, { once: true });
    op.then(
      (v) => { cleanup(); resolve(v); },
      (e: unknown) => { cleanup(); reject(e); },
    );
  });
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const errCode = (err: unknown): string => (isRecord(err) && typeof err['code'] === 'string' ? err['code'] : String(err));

/** Resolves after `ms`, or at once when the signal aborts. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = (): void => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

/**
 * Yields one VibeToolStart per `action_intent` of kind `tool` whose `request.turn_id` is
 * `vibeTurnId`, in journal order, each call id at most once, and never one whose
 * `action_result` is already in the journal. Ends (never throws) when aborted or when the
 * journal is unusable.
 */
export async function* readVibeJournalToolStarts(opts: ReadVibeJournalOptions): AsyncGenerator<VibeToolStart> {
  const fs = opts.fs ?? DEFAULT_FS;
  const pollMs = opts.pollMs ?? 250;
  const waitMs = opts.waitMs ?? 5000;
  const { signal } = opts;
  const warn = (why: string): void => opts.log.warn(`[chat:vibe] session journal unavailable for ${opts.sessionId} (${why}); tool rows appear when each tool finishes`);
  const sessionDir = join(opts.vibeHome, 'logs', 'session', 'unified', opts.sessionId);
  const journalDir = join(sessionDir, 'journal');

  // 1. Wait (bounded) for the session folder, then check the store format.
  let current: Buffer | undefined;
  const deadline = Date.now() + waitMs;
  for (;;) {
    if (signal.aborted) return;
    if (Date.now() >= deadline) return warn('session folder not found');
    try {
      // the startup wait bounds this read too: a stalled CURRENT read gives up at the deadline
      const got = await unlessAborted(fs.readFile(join(sessionDir, 'CURRENT')), signal, deadline);
      if (got === ABORTED) return;
      if (got === TIMED_OUT || Date.now() > deadline) return warn('CURRENT read did not complete');
      current = got;
      break;
    } catch (err) {
      if (errCode(err) !== 'ENOENT') return warn(`CURRENT unreadable: ${errCode(err)}`);
      // never sleep past the deadline; the loop head gives up once it has passed
      await sleep(Math.min(pollMs, Math.max(0, deadline - Date.now())), signal);
    }
  }
  let format: unknown;
  try {
    const parsed: unknown = JSON.parse(current.toString('utf8'));
    format = isRecord(parsed) ? parsed['store_format'] : undefined;
  } catch {
    return warn('CURRENT is not JSON');
  }
  if (format !== VIBE_STORE_FORMAT) {
    const seen = typeof format === 'string' ? JSON.stringify(format.slice(0, 120)) : typeof format;
    return warn(`unknown store format ${seen}`);
  }

  // 2. Poll the journal files, each from its own byte offset; parse complete lines only.
  const offsets = new Map<string, number>();
  const yielded = new Set<string>();
  const finished = new Set<string>(); // action_ids that already have an action_result
  while (!signal.aborted) {
    let names: string[];
    try {
      const got = await unlessAborted(fs.readdir(journalDir), signal);
      if (got === ABORTED) return;
      if (got === TIMED_OUT) return; // no deadline given: unreachable
      names = got.filter((n) => n.endsWith('.jsonl')).sort();
    } catch (err) {
      if (errCode(err) !== 'ENOENT') return warn(`journal folder unreadable: ${errCode(err)}`);
      // the journal folder went away after it had been read: the session is gone
      if (offsets.size > 0) return warn('journal folder removed');
      names = [];
    }
    // A journal file already read that is no longer listed: the session's journal was removed.
    for (const seen of offsets.keys()) if (!names.includes(seen)) return warn(`journal file ${seen} removed`);
    // A session folder whose journal never gets a .jsonl file within the wait is unusable.
    if (names.length === 0 && offsets.size === 0 && Date.now() >= deadline) return warn('journal has no .jsonl file');
    const pending: Array<{ actionId: string; start: VibeToolStart }> = [];
    for (const name of names) {
      const from = offsets.get(name) ?? 0;
      let buf: Buffer;
      try {
        const got = await unlessAborted(fs.readFrom(join(journalDir, name), from), signal);
        if (got === ABORTED) return;
        if (got === TIMED_OUT) return; // no deadline given: unreachable
        buf = got;
      } catch (err) {
        return warn(`journal file ${name} unreadable: ${errCode(err)}`);
      }
      // only complete lines: up to and including the last newline; a partial tail is re-read next poll
      const end = buf.lastIndexOf(0x0a) + 1;
      if (end === 0) continue;
      offsets.set(name, from + end);
      for (const line of buf.subarray(0, end).toString('utf8').split('\n')) {
        if (line.trim() === '') continue;
        let rec: unknown;
        try { rec = JSON.parse(line); } catch { continue; }
        if (!isRecord(rec) || !isRecord(rec['payload'])) continue;
        const payload = rec['payload'];
        const actionId = payload['action_id'];
        if (typeof actionId !== 'string') continue;
        if (rec['type'] === 'action_result') { finished.add(actionId); continue; }
        if (rec['type'] !== 'action_intent' || payload['kind'] !== 'tool') continue;
        const request = payload['request'];
        if (!isRecord(request) || request['turn_id'] !== opts.vibeTurnId) continue;
        const call = request['call'];
        const callId = request['call_id'];
        if (!isRecord(call) || typeof call['name'] !== 'string' || typeof callId !== 'string' || callId === '') continue;
        const input = isRecord(call['arguments']) ? call['arguments'] : {};
        pending.push({ actionId, start: { callId, toolName: call['name'], input } });
      }
    }
    for (const { actionId, start } of pending) {
      if (finished.has(actionId) || yielded.has(start.callId)) continue;
      yielded.add(start.callId);
      if (signal.aborted) return;
      yield start;
    }
    await sleep(pollMs, signal);
  }
}
