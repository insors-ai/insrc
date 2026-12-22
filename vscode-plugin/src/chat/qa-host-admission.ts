/** One native admission fence across every physical head root in an insrc home. */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { acquireVibeConfigLock, nodeVibeConfigFs } from '../../../src/shared/vibe-config-access.js';
import { nativeQaDomain, verifyQaCensusDomain } from './qa-native-domain.js';
import { observeProcess } from './session-lock.js';

const pathOf = (home: string) => join(home, '.chat-head-admission.lock');
function read(path: string): string | undefined {
  try { return readFileSync(path, 'utf8'); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
}
const nativeAdmissions=new WeakMap<QaHostAdmission,string>();
export function assertQaNativeHostAdmission(admission:QaHostAdmission,home:string):void {if(nativeAdmissions.get(admission)!==home||!admission.holds())throw Error('Native chat maintenance admission is unavailable');}
export interface QaHostAdmission { readonly id: string; holds(): boolean; release(): void }
export function acquireQaHostAdmission(home: string): QaHostAdmission | undefined {
  const path = pathOf(home), existing = read(path), domain = nativeQaDomain();
  if (domain === 'unavailable') return undefined;
  if (existing !== undefined) {
    try {
      const old = (JSON.parse(existing) as { domain?: unknown }).domain;
      if (old !== domain) {
        verifyQaCensusDomain(old);
        const oldBoot = (JSON.parse(String(old)) as { boot: string }).boot, boot = (JSON.parse(domain) as { boot: string }).boot;
        if (oldBoot === boot) return undefined;
        const reclaim = acquireVibeConfigLock(path + '.reboot-' + boot, nodeVibeConfigFs);
        if (!('release' in reclaim)) return undefined;
        try { if (read(path) !== existing) return undefined; rmSync(path); } finally { reclaim.release(); }
      }
    } catch { return undefined; }
  }
  const lock = acquireVibeConfigLock(path, nodeVibeConfigFs);
  if (!('release' in lock)) return undefined;
  try {
    const original = read(path)!;
    const record = JSON.parse(original) as Record<string, unknown>;
    const text = JSON.stringify({ ...record, domain }); writeFileSync(path, text, { mode: 0o600 });
    let held = true;
    const admission:QaHostAdmission={ id: String(record['token']), holds: () => held && read(path) === text, release() {
      if (held) { held = false; if (read(path) === text) { writeFileSync(path, original); lock.release(); } }
    } };
    nativeAdmissions.set(admission,home);return admission;
  } catch (error) { lock.release(); throw error; }
}
/** New hosts recheck this before every physical mutation, including ordinary saves/repair. */
export function qaHostWritesAllowed(lockRoot: string | undefined): boolean {
  if (!lockRoot) return true; // Such legacy stores cannot advertise Q&A write capability.
  const home = dirname(lockRoot), path = pathOf(home);
  try {
    const text = read(path); if (text === undefined) return true;
    const record = JSON.parse(text) as { domain?: unknown; pid?: unknown };
    if (record.domain !== nativeQaDomain()) {
      const lock = acquireQaHostAdmission(home); if (!lock) return false; lock.release(); return true;
    }
    if (typeof record.pid !== 'number' || observeProcess(record.pid).kind !== 'absent') return false;
    // Recover only a proven departed owner in this exact native PID domain.
    const lock = acquireQaHostAdmission(home); if (!lock) return false; lock.release(); return true;
  } catch { return false; }
}
