import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditSavedTimings, createSavedPerformanceCorpus, CORPUS_BYTES, FULL_BYTES, nearestP95, savedPerformanceQueries } from './fixtures/scratch-list-performance-data.js';
test('saved qualification corpus has exactly 1000 notes at64MiB plus20 full1MiB notes and prescribed literal query mix', async () => {
  const rows = await createSavedPerformanceCorpus(await mkdtemp(join(tmpdir(), 'saved-corpus-')));
  assert.equal(rows.length, 1020); assert.equal(rows.slice(0, 1000).reduce((n, row) => n + row.bytes, 0), CORPUS_BYTES);
  assert.ok(rows.slice(1000).every(row => row.bytes === FULL_BYTES)); assert.equal(savedPerformanceQueries().length, 80);
});
test('timing audit retains the exact sample counts and rejects missing invalid failed and over-budget outcomes', () => {
  const cold = Array.from({ length: 20 }, () => ({ passed: true, elapsedMs: 50 }));
  const warm = savedPerformanceQueries().map(row => ({ passed: true, queryMs: 999, paintMs: 1499, kind: row.kind }));
  assert.equal(auditSavedTimings(cold, warm).passed, true); assert.equal(nearestP95(Array.from({ length: 80 }, (_, i) => i + 1)), 76);
  assert.throws(() => auditSavedTimings(cold.slice(1), warm)); assert.throws(() => auditSavedTimings(cold, warm.slice(1)));
  assert.throws(() => auditSavedTimings(cold, warm.map((row, i) => ({ ...row, passed: i !== 79 }))));
  assert.throws(() => auditSavedTimings(cold, warm.map(row => ({ ...row, queryMs: NaN }))));
  assert.throws(() => auditSavedTimings(cold.map(row=>({...row,elapsedMs:NaN})),warm));
  assert.throws(() => auditSavedTimings(cold,warm.map(row=>({...row,kind:'broad'}))));
  assert.equal(auditSavedTimings(cold, warm.map(row => ({ ...row, queryMs: 1001 }))).passed, false);
  assert.equal(auditSavedTimings(cold, warm.map(row => ({ ...row, paintMs: 1501 }))).passed, false);
});
