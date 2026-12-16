import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readVSCodeInstallerDiagnostic } from '../installer-exact-desktop.mjs';

test('exact VS Code qualification retains the latest installer notification from the renderer log', async t => {
  const root = await mkdtemp(join(tmpdir(), 'iq-vscode-diagnostic-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'desktop.log');
  await writeFile(path, [
    'unrelated startup logs '.repeat(4_000),
    '[123:1216/130212.285478:INFO:CONSOLE:6226] "insrc: The installation could not be selected", source: vscode-file://workbench (6226)',
    '[123:1216/130212.295478:INFO:CONSOLE:6226] "insrc: Installer control timed out", source: vscode-file://workbench (6226)',
    '[123:1216/130212.300000:INFO:CONSOLE:6226] "unrelated notification", source: vscode-file://workbench (6226)',
  ].join('\n'));
  assert.equal(await readVSCodeInstallerDiagnostic(path), 'Installer control timed out');
  await writeFile(path, '');
  assert.equal(await readVSCodeInstallerDiagnostic(path), undefined);
});
