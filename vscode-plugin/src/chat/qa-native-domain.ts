import { readFileSync, readlinkSync } from 'node:fs';

export function nativeQaDomain(): string {
  if (process.platform !== 'linux' || !process.getuid) return 'unavailable';
  try { return JSON.stringify({ namespace: readlinkSync('/proc/self/ns/pid'), boot: readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(), uid: process.getuid() }); }
  catch { return 'unavailable'; }
}
export function verifyQaCensusDomain(recorded: unknown): void {
  const current = nativeQaDomain();
  if (current === 'unavailable') throw Error('native process domain is unavailable');
  if (recorded === current) return;
  const now = JSON.parse(current) as { namespace: string; boot: string; uid: number };
  let old: { namespace?: unknown; boot?: unknown; uid?: unknown } | undefined;
  try { old = typeof recorded === 'string' ? JSON.parse(recorded) as typeof old : undefined; } catch { /* refuse below */ }
  // An actual new boot proves old processes are gone. A containing/sibling
  // namespace from the SAME boot is never treated as empty.
  const changedBoot = old && typeof old.boot === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(old.boot) && old.boot !== now.boot && old.uid === now.uid;
  if (changedBoot && old?.namespace === now.namespace) return;
  const mapping = readFileSync('/proc/self/uid_map', 'utf8').trim().split(/\s+/).map(Number);
  const init = readFileSync('/proc/1/comm', 'utf8').trim();
  const initial = mapping[0] === 0 && mapping[1] === 0 && mapping[2] === 4294967295 && ['systemd', 'init'].includes(init);
  if (initial && (recorded === undefined || changedBoot)) return;
  throw Error('queue PID domain is unknown or outside the native census; controlled native maintenance is required');
}
