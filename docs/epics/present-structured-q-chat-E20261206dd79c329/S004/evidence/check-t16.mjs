/** Affected predecessor regression; reuses the canonical owned coordinator.
 * This is T16 evidence, not final frozen-source or authenticated-CLI qualification. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, runHarness } from '../../../../../scripts/test-harness/run.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../../..');
const previous = JSON.parse(readFileSync(join(root, 'docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json'), 'utf8'));
const chat = name => 'vscode-plugin/src/chat/__tests__/' + name + '.test.ts';
const predecessors = previous.report.selectedFiles;
assert.equal(predecessors.length, 45, 'Retain the full S001/S002/S003 affected selection.');
const current = readdirSync(join(root, 'vscode-plugin/src/chat/__tests__')).filter(name => /^qa-.*\.test\.ts$/.test(name)).map(name => 'vscode-plugin/src/chat/__tests__/' + name);
const files = [...new Set([...predecessors, ...current, ...['approval-subscribe', 'chat-queue-outbox-host', 'chat-queue-routing', 'attachment-store', 'extension-chat-wiring', 'docs-review-decision', 'transcript-pager', 'transcript-window'].map(chat)])];
process.env.INSRC_QA_EVIDENCE_DIR = join(here, 'T16/predecessor-s2');
process.env.INSRC_QA_S003_EVIDENCE_DIR = join(here, 'T16/predecessor-s3');
process.env.INSRC_QA_RECOVERY_EVIDENCE_DIR = join(here, 'T16/recovery-browser');
const selection = parseArgs(root, ['--concurrency=1', ...files]);
const result = await runHarness(root, selection, {
  testArgs: file => ['--import', 'tsx', '--test', '--test-concurrency=1', ...(file === chat('chat-panel') ? ['--test-force-exit'] : []), '--test-reporter=tap', file],
});
assert.equal(result.code, 0, 'All selected predecessor/current cases must pass.');
const report = JSON.parse(readFileSync(join(result.workspace, 'results.json'), 'utf8'));
assert.ok(report, 'Coordinator report required.'); assert.equal(report.incomplete, false);
const totals = { tests: 0, pass: 0, fail: 0, skipped: 0, cancelled: 0, todo: 0 };
const logs = {};
for (const entry of report.results) {
  assert.equal(entry.code, 0, entry.file); assert.equal(entry.timedOut, false, entry.file); assert.equal(entry.coverageIncomplete, false, entry.file);
  assert.equal(entry.coverage.status, 'reported', entry.file);
  for (const key of Object.keys(totals)) totals[key] += entry.coverage.counts[key];
  const bytes = readFileSync(join(root, entry.log)); logs[entry.file] = { path: entry.log, sha256: createHash('sha256').update(bytes).digest('hex') };
  for (const required of previous.mappedTaskCases.filter(item => item.file === entry.file)) assert.ok(bytes.toString().includes('# Subtest: ' + required.title), 'Missing predecessor case: ' + required.title);
}
assert.equal(totals.tests, totals.pass); for (const key of ['fail', 'skipped', 'cancelled', 'todo']) assert.equal(totals[key], 0, key);
mkdirSync(join(here, 'T16'), { recursive: true });
writeFileSync(join(here, 'T16/regression.json'), JSON.stringify({ schemaVersion: 1, task: 's4/t16', completedAt: new Date().toISOString(), sourceCommit: process.env.INSRC_QA_SOURCE_COMMIT ?? null, runtime: report.runtime, runId: report.runId, totals, predecessorFiles: predecessors, report, logs, driver: relative(root, fileURLToPath(import.meta.url)), limits: ['Offline provider fixtures; authenticated live CLI qualification remains T20-T23.', 'Only legacy chat-panel forces exit; coordinator closure is not natural fixture disposal.', 'Historical evidence is not overwritten; this run is not final frozen-source readiness.'] }, null, 2) + '\n');
process.stdout.write(JSON.stringify({ runId: report.runId, files: report.results.length, totals }) + '\n');
