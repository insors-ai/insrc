import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { qaRuntimeFixture } from './qa-runtime-fixture.js';
import { observeProcess } from '../session-lock.js';
/** Real asynchronous full hashing and owned version children during browser IO.
 * This stand-in measures interference, not vendor/API or permission correctness. */
export async function startQaBrowserRuntimeProbes(phase: () => string) {
  const f = await qaRuntimeFixture(true), samples: { startEpoch: number; ms: number; ok: boolean; phase: string }[] = [];
  let active = true, ordinal = 0;
  const work = (async () => {
    while (active) {
      const start = performance.now(), startEpoch = performance.timeOrigin + start, currentPhase = phase();
      const ok = await f.preparer.prepare({ sessionId: 'owned-browser-runtime', epoch: String(++ordinal) }, f.intent, f.spec);
      samples.push({ startEpoch, ms: performance.now() - start, ok, phase: currentPhase });
      if (!ok) throw Error('Owned browser runtime preparation failed');
      await new Promise(r => setTimeout(r, 25));
    }
  })();
  void work.catch(() => {});
  return { samples, root: f.root, async stop() {
    active = false;
    try {
      await work;
      const children = (await readFile(f.runs, 'utf8')).trim().split('\n').filter(Boolean).map(row => JSON.parse(row));
      assert.ok(children.length > 0);
      for (const child of children) { assert.equal(child.ppid, process.pid); assert.equal(observeProcess(child.pid).kind, 'absent'); }
      return { root: f.root, samples, children: children.map(c => ({ ...c, closed: true })), vendorQualification: false };
    } finally { await f.close(); }
  } };
}
