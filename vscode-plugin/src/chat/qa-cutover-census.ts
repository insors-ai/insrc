/** Concrete Linux cold-start census. Unknown inventory is refusal, never an empty census. */
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { QaCutoverAuthority, QaCutoverInventory, QaLegacyWriter } from './qa-queue-schema.js';
import { observeProcess } from './session-lock.js';

export interface QaColdStartScope {
  readonly queuePath: string;
  readonly workspaceRoots: readonly string[];
  readonly insrcHome: string;
  /** VS Code's extension globalStorage roots; all fallback workspace keys are enumerated. */
  readonly globalStorageRoots: readonly string[];
}
const authorities = new WeakSet<object>();
export const isNativeQaCutoverAuthority = (value: unknown): value is QaCutoverAuthority =>
  !!value && typeof value === 'object' && authorities.has(value);
export function nativeQaDomain(): string {
  if (process.platform !== 'linux' || !process.getuid) return 'unavailable';
  try { return JSON.stringify({ namespace: readlinkSync('/proc/self/ns/pid'), boot: readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(), uid: process.getuid() }); }
  catch { return 'unavailable'; } // Optional Q&A census cannot break ordinary queue creation.
}
/** A nested census cannot qualify a queue created in the containing PID domain. */
export function verifyQaCensusDomain(recorded: unknown): void {
  const current = nativeQaDomain();
  if (current === 'unavailable') return fail('native process domain is unavailable');
  if (recorded === current && current !== 'unavailable') return;
  // Pre-feature queues have no domain marker. Only the native initial Linux
  // user/PID domain may adopt one after the full cold-start census succeeds.
  const mapping = readFileSync('/proc/self/uid_map', 'utf8').trim().split(/\s+/).map(Number);
  const init = readFileSync('/proc/1/comm', 'utf8').trim();
  if (recorded === undefined && mapping[0] === 0 && mapping[1] === 0 && mapping[2] === 4294967295 && ['systemd', 'init'].includes(init)) return;
  return fail('queue PID domain is unknown or outside the native census; controlled native maintenance is required');
}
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
interface NativeProcess { readonly pid: number; readonly group: number; readonly startedAt: number; readonly command: string }
function processes(): NativeProcess[] {
  if (process.platform !== 'linux' || !process.getuid) return fail('native process census is unavailable on this runtime');
  const ownUid = process.getuid(), entries: NativeProcess[] = [];
  for (const name of readdirSync('/proc').filter(name => /^[0-9]+$/.test(name)).sort()) {
    const root = '/proc/' + name;
    try {
      if (lstatSync(root).uid !== ownUid) continue;
      const stat = readFileSync(join(root, 'stat'), 'utf8'), rest = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      const pid = Number(name), group = Number(rest[2]), observation = observeProcess(pid);
      if (observation.kind === 'absent') continue;
      if (observation.kind !== 'present' || !Number.isSafeInteger(group) || group < 0) fail('unknown process identity');
      const command = readFileSync(join(root, 'cmdline'), 'utf8').replace(/\0/g, ' ');
      entries.push({ pid, group, startedAt: observation.startedAt, command });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ESRCH') continue;
      return fail('unreadable native process census');
    }
  }
  return entries;
}
/** No injected "complete" boolean or caller-supplied proof labels are accepted. */
export function createQaColdStartAuthority(input: QaColdStartScope): QaCutoverAuthority {
  if (!input.workspaceRoots.length || !input.globalStorageRoots.length) fail('all workspace and global storage roots are required');
  const scope = { queuePath: canonical(input.queuePath), workspaceRoots: input.workspaceRoots.map(canonical).sort(),
    insrcHome: canonical(input.insrcHome), globalStorageRoots: input.globalStorageRoots.map(canonical).sort() };
  const inspect = (queuePath: string): QaCutoverInventory => {
    if (canonical(queuePath) !== scope.queuePath) return fail('queue scope mismatch');
    const census = processes(), locks: FileEntry[] = [], heads: FileEntry[] = [];
    files(join(scope.insrcHome, 'chat-locks'), locks);
    files(join(scope.insrcHome, 'chat-file-locks'), locks);
    for (const root of [...scope.workspaceRoots.map(root => join(root, '.insrc', 'chat-sessions')), join(scope.insrcHome, 'chat-sessions'),
      ...scope.globalStorageRoots.map(root => join(root, 'chat-sessions'))]) files(root, heads);
    const writers: QaLegacyWriter[] = [], groups = new Set<number>();
    const writer = (kind: QaLegacyWriter['kind'], reference: string, pid: unknown, startedAt?: unknown): void => {
      if (!number(pid) || startedAt != null && !number(startedAt)) return fail('damaged process receipt');
      writers.push({ kind, reference, pid, ...(typeof startedAt === 'number' ? { startedAt } : {}) });
      if (kind === 'cli') groups.add(pid);
    };
    for (const entry of census) {
      // A cold start closes every potential IDE/CLI writer for this user. It never
      // signals unrelated sessions or assumes an unregistered host is harmless.
      if (entry.pid !== process.pid && /(?:^|[ /])(?:code(?:-insiders)?|codium|electron|claude|codex|vibe)(?:[ /]|$)|--type=extensionHost|extensionHostProcess/i.test(entry.command))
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
    // Retain group descendants even when their old CLI leader has exited.
    for (const entry of census) if (groups.has(entry.group)) writer('cli', 'native-group:' + entry.pid, entry.pid, entry.startedAt);
    const kernel = { boot: readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(), namespace: readlinkSync('/proc/self/ns/pid'), uid: process.getuid!() };
    return { queuePath: scope.queuePath, mode: 'controlled-cold-start', generation: hash({ scope, kernel, census, locks, heads }),
      hostRegistryProof: hash({ kernel, census }), sessionLockProof: hash(locks), headWriterProof: hash(heads), writers };
  };
  const authority: QaCutoverAuthority = Object.freeze({ capture: inspect,
    holds(inventory: QaCutoverInventory) { try { return inspect(inventory.queuePath).generation === inventory.generation; } catch { return false; } } });
  authorities.add(authority);
  return authority;
}
