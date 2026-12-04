import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runFocusedJUnit } from '../test-bridge/run-focused-junit.js';

let report: string | undefined;
function verifyKotlinCase(title: string): void {
  if (report === undefined) {
    const name = 'ai.insors.insrc.jetbrains.installer.InstallerStartupTest';
    runFocusedJUnit([name], process.env, directory => { report = readFileSync(join(directory, `TEST-${name}.xml`), 'utf8'); });
  }
  assert.ok(report, 'the focused startup suite did not produce a report');
  assert.match(report, /failures="0"/);
  assert.match(report, /errors="0"/);
  assert.match(report, /skipped="0"/);
  assert.ok(report.includes(`<testcase name="${title}`), `missing startup case: ${title}`);
}

for (const title of [
  'project startup starts a verified stopped daemon once and follows later ready instances',
  'only explicitly legacy states permit ordinary fallback and active work receives no new start',
  'managed reads and writes use only the selected socket when the legacy fixture is also reachable',
  'competing project activations cannot start an installation before corrupt inspection recovers',
  'a late RPC reply cannot replace a new verified daemon binding',
]) test(title, { timeout: 300_000 }, () => verifyKotlinCase(title));
