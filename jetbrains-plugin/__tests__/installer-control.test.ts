import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { runFocusedJUnit } from '../test-bridge/run-focused-junit.js';

let report: string | undefined;
function verifyKotlinCase(title: string): void {
  if (report === undefined) {
    const name = 'ai.insors.insrc.jetbrains.installer.InstallerControlTest';
    const env = { ...process.env, INSRC_FIXTURE_NODE: process.execPath,
      PATH: [dirname(process.execPath), process.env['PATH']].filter(Boolean).join(delimiter) };
    runFocusedJUnit([name], env, directory => { report = readFileSync(join(directory, `TEST-${name}.xml`), 'utf8'); });
  }
  assert.ok(report, 'the focused installer suite did not produce a report');
  assert.match(report, /failures="0"/);
  assert.match(report, /errors="0"/);
  assert.match(report, /skipped="0"/);
  assert.ok(report.includes(`<testcase name="${title}`), `missing installer case: ${title}`);
}

for (const title of [
  'fresh selected state gates requests and rejects invalid owner snapshots',
  'JetBrains inspection admits bundle, legacy dev, and timestamped dev selections',
  'JetBrains inspection rejects invalid dev paths and unrelated owner frames',
  'exact retry launch and immediate proof must link to the observed owner',
  'packaged script is extracted only after verification of the target and embedded digests',
  'private manager finishes after its observer times out or is interrupted',
  'manager diagnostics stay bounded without an observer and reopen reaps only retired spools',
]) test(title, { timeout: 300_000 }, () => verifyKotlinCase(title));
