import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { runFocusedJUnit } from '../test-bridge/run-focused-junit.js';

let report: string | undefined;
for (const title of [
  'lifecycle success joins the exact owner operation and a restart requires a new incarnation',
  'retry migration sends the eligible operation and verifies the owner selected candidate',
  'graceful default remains active until verified exit and only exact confirmed drain reaches immediate dispatch',
]) test(title, { timeout: 300_000 }, () => {
  if (report === undefined) {
    const name = 'ai.insors.insrc.jetbrains.installer.InstallerLifecycleTest';
    const env = { ...process.env, INSRC_FIXTURE_NODE: process.execPath,
      PATH: [dirname(process.execPath), process.env['PATH']].filter(Boolean).join(delimiter) };
    runFocusedJUnit([name], env, directory => {
      report = readFileSync(join(directory, `TEST-${name}.xml`), 'utf8');
    });
  }
  assert.ok(report);
  assert.match(report, /tests="3" skipped="0" failures="0" errors="0"/);
  assert.ok(report.includes(`<testcase name="${title}`), `missing daemon lifecycle case: ${title}`);
});
