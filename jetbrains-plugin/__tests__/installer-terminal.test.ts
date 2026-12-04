import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { jetbrainsPluginRoot, runFocusedJUnit } from '../test-bridge/run-focused-junit.js';

test('JetBrains terminal keeps one active widget with exact owner completion and explicit fresh retry', { timeout: 300_000 }, () => {
  const name = 'ai.insors.insrc.jetbrains.installer.InstallerTerminalTest';
  runFocusedJUnit([name], process.env, directory => {
    const report = readFileSync(join(directory, `TEST-${name}.xml`), 'utf8');
    assert.match(report, /tests="4" skipped="0" failures="0" errors="0"/);
    for (const title of [
      'duplicate focuses exact widget and command completion leaves the interactive shell available',
      'correlation rejects a foreign outcome and terminal completion alone never proves readiness',
      'retry preflight rejects changed cleanup and passes only a fresh literal launch identity',
      'uncertain delivery focuses the original widget without replay and a close releases only its binding',
    ]) assert.ok(report.includes(`<testcase name="${title}`), `missing terminal case: ${title}`);
  });
});

test('JetBrains Terminal host is registered only through an optional dependency', () => {
  const meta = join(jetbrainsPluginRoot, 'src/main/resources/META-INF');
  const primary = readFileSync(join(meta, 'plugin.xml'), 'utf8');
  const terminal = readFileSync(join(meta, 'insrc-terminal.xml'), 'utf8');
  assert.match(primary, /<depends optional="true" config-file="insrc-terminal\.xml">org\.jetbrains\.plugins\.terminal<\/depends>/);
  assert.doesNotMatch(primary, /JetBrainsInstallerTerminal/);
  assert.match(terminal, /serviceImplementation="ai\.insors\.insrc\.jetbrains\.installer\.JetBrainsInstallerTerminal"/);
});
