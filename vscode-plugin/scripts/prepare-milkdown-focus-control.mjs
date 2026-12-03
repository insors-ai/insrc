/** Owned independent upstream installation; never mutates the candidate install. */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRun } from '../../scripts/test-harness/context.mjs';
import { withRun } from '../../scripts/test-harness/process.mjs';
import { npmEntrypoint, withWriter, fingerprint } from '../../scripts/test-harness/build.mjs';
import { verifyMilkdownArtifact, verifyUpstreamFocusControl } from './verify-milkdown-components-artifact.mjs';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export async function prepareFocusControl(run, scope) {
  verifyMilkdownArtifact(run.root);
  const tree = join(run.workspace, 'upstream-control');
  mkdirSync(join(tree, 'vscode-plugin'), { recursive: true });
  for (const path of ['src', 'vscode-plugin/src', 'vscode-plugin/vendor', 'vscode-plugin/scripts', 'vscode-plugin/esbuild.mjs', 'vscode-plugin/package.json', 'vscode-plugin/package-lock.json']) cpSync(join(run.root, path), join(tree, path), { recursive: true });
  const vendor = 'vendor/milkdown-components/7.23.0/', plugin = join(tree, 'vscode-plugin');
  const manifest = JSON.parse(readFileSync(join(plugin, vendor, 'provenance.json')));
  const pkg = JSON.parse(readFileSync(join(plugin, 'package.json'))), lock = JSON.parse(readFileSync(join(plugin, 'package-lock.json')));
  const spec = 'file:' + vendor + 'components-7.23.0.tgz';
  pkg.dependencies['@milkdown/components'] = spec;
  lock.packages[''].dependencies['@milkdown/components'] = spec;
  Object.assign(lock.packages['node_modules/@milkdown/components'], { version: '7.23.0', resolved: spec, integrity: manifest.original.integrity });
  for (const [path, body] of [['package.json', pkg], ['package-lock.json', lock]]) writeFileSync(join(plugin, path), JSON.stringify(body, null, 2) + '\n');
  const results = [];
  for (const args of [['ci', '--ignore-scripts', '--no-audit', '--no-fund'], ['ls', '@milkdown/components', '@milkdown/kit', '@milkdown/crepe', '--all', '--json']]) {
    const result = await scope.start(run.runtime.executable, [npmEntrypoint(run.environment()), ...args], { cwd: plugin, budgetMs: run.budgets.buildMs }); results.push(result);
    if (result.code !== 0 || result.timedOut || result.interrupted || result.launchError) throw Error('Upstream control clean install failed: ' + JSON.stringify(result));
  }
  const sourcePaths = ['src', 'vscode-plugin/src'];
  if (fingerprint(tree, sourcePaths) !== fingerprint(run.root, sourcePaths)) throw Error('Causal control source differs');
  const installed = join(plugin, 'node_modules/@milkdown/components');
  for (const [path, expected] of Object.entries(manifest.original.files)) {
    if (sha(readFileSync(join(installed, path))) !== expected.sha256) throw Error('Upstream control payload mismatch: ' + path);
  }
  const receipt = { tree, ownerRunId: run.runId, sourceFingerprint: fingerprint(tree, sourcePaths), archiveSha256: manifest.original.sha256,
    installedReceipt: verifyUpstreamFocusControl(tree), results };
  writeFileSync(join(run.workspace, 'upstream-control.json'), JSON.stringify(receipt, null, 2) + '\n');
  return receipt;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const run = createRun(ROOT, { mode: 'build' });
  process.stdout.write(JSON.stringify(await withRun(run, scope => withWriter(run, scope, () => prepareFocusControl(run, scope))), null, 2) + '\n');
}
