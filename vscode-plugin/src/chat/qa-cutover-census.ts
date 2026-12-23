/** Concrete Linux cold-start census. Unknown inventory is refusal, never an empty census. */
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { QaCutoverAuthority, QaCutoverInventory, QaLegacyWriter } from './qa-queue-schema.js';
import { observeProcess } from './session-lock.js';
import { acquireQaHostAdmission, type QaHostAdmission } from './qa-host-admission.js';
import { captureQaStorageCoverage } from './qa-storage-inventory.js';
import { fileURLToPath } from 'node:url';
import { dirname, basename } from 'node:path';
export { nativeQaDomain, verifyQaCensusDomain } from './qa-native-domain.js';

export interface QaColdStartScope {
  readonly queuePath: string;
}
const authorities = new WeakSet<object>();
export const isNativeQaCutoverAuthority = (value: unknown): value is QaCutoverAuthority =>
  !!value && typeof value === 'object' && authorities.has(value);
const hash = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail = (message: string): never => { throw Error('Q&A cold-start inventory: ' + message); };
const number = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
function canonical(path: string): string {
  const full = resolve(path);
  // Missing roots are explicit absent roots, not an unreadable root mistaken for empty.
  try { if (realpathSync(full) !== full) fail('ambiguous storage root'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  return full;
}
type FileEntry = readonly [path: string, kind: 'absent' | 'directory' | 'file', text?: string];
function files(root: string, list: FileEntry[]): void {
  let names: string[];
  try { names = readdirSync(root).sort(); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') { list.push([root, 'absent']); return; }
    return fail('unreadable physical inventory');
  }
  list.push([root, 'directory']);
  for (const name of names) {
    const path = join(root, name), stat = lstatSync(path);
    if (stat.isSymbolicLink()) fail('symbolic physical inventory');
    if (stat.isDirectory()) files(path, list);
    else if (stat.isFile()) list.push([path, 'file', readFileSync(path, 'utf8')]);
    else fail('unsupported physical inventory entry');
    if (list.length > 100000) fail('inventory too large to establish complete coverage');
  }
}
export interface NativeProcess { readonly pid: number; readonly group: number; readonly startedAt: number; readonly command: string }
export function captureQaNativeProcesses(): NativeProcess[] {
  if (process.platform !== 'linux' || !process.getuid) return fail('native process census is unavailable on this runtime');
  const ownUid = process.getuid(), entries: NativeProcess[] = [];
  for (const name of readdirSync('/proc').filter(name => /^[0-9]+$/.test(name)).sort()) {
    const root = '/proc/' + name;
    try {
      if (lstatSync(root).uid !== ownUid) continue;
      const stat = readFileSync(join(root, 'stat'), 'utf8'), rest = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      const pid = Number(name), group = Number(rest[2]), observation = observeProcess(pid);
      // A process can exit between reading stat and observing its lifetime.
      // Only a fresh, positive absence observation may resolve that race.
      if (observation.kind === 'absent' || observation.kind === 'unknown' && observeProcess(pid).kind === 'absent') continue;
      if (observation.kind !== 'present' || !Number.isSafeInteger(group) || group < 0) return fail('unknown process identity');
      const command = readFileSync(join(root, 'cmdline'), 'utf8').replace(/\0/g, ' ');
      entries.push({ pid, group, startedAt: observation.startedAt, command });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ESRCH') continue;
      return fail('unreadable native process census');
    }
  }
  return entries;
}
export const isQaPotentialWriter = (command: string): boolean => /(?:^|[ /])(?:code(?:-insiders)?|codium|electron|claude|codex|vibe)(?:[ /]|$)|--type=extensionHost|extensionHostProcess/i.test(command);
/** The actual self-locating headless helper is a maintenance controller, not a
 * legacy client. Its Code profile path arguments must not classify it as VS Code.
 * Every other process, including any real IDE/CLI parent, remains in the census. */
export function isQaPotentialWriterProcess(entry:NativeProcess):boolean {
  if(entry.pid===process.pid&&process.argv[1]&&process.versions['electron']===undefined){
    try{const main=realpathSync(process.argv[1]);if(/^qa-maintenance\.(?:c?js)$/.test(basename(main))&&main===realpathSync(fileURLToPath(import.meta.url)))return false;}catch{/* Unknown identity is not exempt. */}
  }
  return isQaPotentialWriter(entry.command);
}
/** No injected "complete" boolean or caller-supplied proof labels are accepted. */
export function createQaColdStartAuthority(input: QaColdStartScope): QaCutoverAuthority {
  const queuePath = canonical(input.queuePath);
  if (basename(dirname(queuePath)) !== 'chat-queue') fail('queue must use the native insrc-home layout');
  const scope = { queuePath, insrcHome: dirname(dirname(queuePath)) };
  let admission: QaHostAdmission | undefined;
  let sqlGroups: readonly number[] = [];
  let sqlPids: readonly number[] = [];
  let refusalReason: string | undefined;
  const inspect = (queuePath: string): QaCutoverInventory => {
    if (canonical(queuePath) !== scope.queuePath) return fail('queue scope mismatch');
    if (!admission?.holds()) return fail('exclusive head-writer admission is not held');
    const census = captureQaNativeProcesses(), locks: FileEntry[] = [], heads: FileEntry[] = [];
    files(join(scope.insrcHome, 'chat-locks'), locks);
    files(join(scope.insrcHome, 'chat-file-locks'), locks);
    const storage = captureQaStorageCoverage(queuePath);
    for (const root of storage.roots) files(canonical(root), heads);
    const writers: QaLegacyWriter[] = [], groups = new Set<number>();
    const writer = (kind: QaLegacyWriter['kind'], reference: string, pid: unknown, startedAt?: unknown): void => {
      if (!number(pid) || startedAt != null && !number(startedAt)) return fail('damaged process receipt');
      writers.push({ kind, reference, pid, ...(typeof startedAt === 'number' ? { startedAt } : {}) });
      if (kind === 'cli') groups.add(pid);
    };
    for (const entry of census) {
      // A cold start closes every potential IDE/CLI writer for this user. It never
      // signals unrelated sessions or assumes an unregistered host is harmless.
      if (isQaPotentialWriterProcess(entry))
        writer('host', 'native-process:' + entry.pid, entry.pid, entry.startedAt);
    }
    for (const [path, kind, text] of locks) {
      if (kind !== 'file') continue;
      if (text === undefined) return fail('unreadable physical lock');
      let record: Record<string, unknown>; try { record = JSON.parse(text) as Record<string, unknown>; } catch { return fail('damaged physical lock'); }
      if (!record || typeof record !== 'object') return fail('damaged physical lock');
      if (Object.hasOwn(record, 'hostPid')) {
        if (typeof record['sessionId'] !== 'string' || typeof record['token'] !== 'string' || !record['token']) return fail('damaged session lock');
        writer('session-lock', path, record['hostPid']);
        if (record['cliPid'] == null) return fail('session lock has no verified CLI lifetime receipt');
        writer('cli', path, record['cliPid'], record['startedAt']);
      } else {
        if (typeof record['token'] !== 'string' || !record['token'] || typeof record['acquiredAt'] !== 'number' || !Number.isFinite(record['acquiredAt'])) return fail('damaged head-writer lock');
        writer('head-writer', path, record['pid']);
      }
    }
    for (const [path, kind, text] of heads) {
      if (!path.endsWith('.head.json') || kind !== 'file') continue;
      if (text === undefined) return fail('unreadable session head');
      let head: Record<string, unknown>; try { head = JSON.parse(text) as Record<string, unknown>; } catch { return fail('damaged session head'); }
      if (!head || head['v'] !== 1 || typeof head['id'] !== 'string') return fail('unsupported session head');
      const turn = head['liveTurn'];
      if (turn === undefined) continue;
      if (!turn || typeof turn !== 'object') return fail('damaged live checkpoint');
      const live = turn as Record<string, unknown>;
      writer('head-writer', path, live['ownerHostPid']);
      if (live['pid'] == null) return fail('live checkpoint has no verified CLI lifetime receipt');
      writer('cli', path, live['pid'], live['startedAt']);
    }
    // SQL receipts also cover CLI groups whose local/fallback head is elsewhere.
    for (const pid of sqlGroups) groups.add(pid);
    // Retain group descendants even when their old CLI leader has exited.
    for (const entry of census) if (groups.has(entry.group)) writer('cli', 'native-group:' + entry.pid, entry.pid, entry.startedAt);
    // Scan the complete native domain every time, but bind the permit only to
    // processes that can write this store or are named in its lifetime proofs.
    // Ordinary desktop/daemon subprocess churn cannot change writer ownership.
    const writerPids = new Set([...sqlPids, ...sqlGroups, ...writers.map(w => w.pid)]);
    const relevantProcesses = census.filter(entry => writerPids.has(entry.pid) || groups.has(entry.group));
    const kernel = { boot: readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(), namespace: readlinkSync('/proc/self/ns/pid'), uid: process.getuid!() };
    return { queuePath: scope.queuePath, mode: 'controlled-cold-start', generation: hash({ scope, kernel, relevantProcesses, locks, heads, storage, admission: admission.id }),
      hostRegistryProof: hash({ kernel, relevantProcesses, storage }), sessionLockProof: hash(locks), headWriterProof: hash({ heads, storage, admission: admission.id, home: scope.insrcHome }), writers };
  };
  const authority: QaCutoverAuthority = Object.freeze({ capture(queuePath: string, cliGroups: readonly number[] = [], recordedPids: readonly number[] = []) {
      if (!admission) admission = acquireQaHostAdmission(scope.insrcHome);
      if (!admission) return fail('exclusive head-writer admission is unavailable');
      sqlGroups = [...cliGroups];
      sqlPids = [...recordedPids];
      refusalReason = undefined;
      return inspect(queuePath);
    },
    holds(inventory: QaCutoverInventory) {
      try {
        if (admission?.holds() !== true) { refusalReason = 'exclusive admission lost'; return false; }
        const current = inspect(inventory.queuePath);
        if (current.generation === inventory.generation) { refusalReason = undefined; return true; }
        refusalReason = current.sessionLockProof !== inventory.sessionLockProof ? 'session locks changed'
          : current.hostRegistryProof !== inventory.hostRegistryProof ? 'writer identities or storage inventory changed'
          : current.headWriterProof !== inventory.headWriterProof ? 'session heads or admission changed'
          : 'inventory generation changed';
        return false;
      } catch { refusalReason = 'native census or storage verification failed'; return false; }
    },
    refusalReason: () => refusalReason,
    release() { admission?.release(); admission = undefined; } });
  authorities.add(authority);
  return authority;
}
