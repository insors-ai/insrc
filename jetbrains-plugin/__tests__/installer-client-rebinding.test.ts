import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runFocusedJUnit } from '../test-bridge/run-focused-junit.js';

test('alternate home rebinding reaches Connections Debug onboarding and managed MCP', { timeout: 300_000 }, () => {
  const name = 'ai.insors.insrc.jetbrains.installer.InstallerClientRebindingTest';
  const debug = 'ai.insors.insrc.jetbrains.debug.DebugStatusCardReaderTest';
  const onboarding = 'ai.insors.insrc.jetbrains.onboarding.OnboardingLifecycleTest';
  runFocusedJUnit([name, debug, onboarding], process.env, directory => {
    for (const suite of [name, debug, onboarding]) {
      const report = readFileSync(join(directory, `TEST-${suite}.xml`), 'utf8');
      assert.match(report, /failures="0"/);
      assert.match(report, /errors="0"/);
      assert.match(report, /skipped="0"/);
      if (suite === name) {
        assert.match(report, /tests="3"/);
        for (const title of [
          'Connections retires an in-flight legacy lane before using the alternate home',
          'debug and onboarding discard state captured before an alternate daemon is ready',
          'managed MCP registration uses the verified runtime and never falls back without an entry',
        ]) assert.ok(report.includes(`<testcase name="${title}`), `missing rebind case: ${title}`);
      }
    }
  });
});
