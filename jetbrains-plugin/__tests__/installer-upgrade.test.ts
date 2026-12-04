import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runFocusedJUnit } from '../test-bridge/run-focused-junit.js';

let report: string | undefined;
for (const title of [
  'upgrade check waits for startup retries transient errors and dismisses once without a launch',
  'accepted bundle and dev offers pass only the original exact id after fresh selection',
  'upgrade completion joins the exact owner launch to the accepted ready candidate',
]) test(title, { timeout: 300_000 }, () => {
  if (report === undefined) {
    const name = 'ai.insors.insrc.jetbrains.installer.InstallerUpgradeTest';
    runFocusedJUnit([name], process.env, directory => {
      report = readFileSync(join(directory, `TEST-${name}.xml`), 'utf8');
    });
  }
  assert.ok(report);
  assert.match(report, /tests="3" skipped="0" failures="0" errors="0"/);
  assert.ok(report.includes(`<testcase name="${title}`), `missing upgrade case: ${title}`);
});
