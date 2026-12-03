import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const vendor = 'vscode-plugin/vendor/milkdown-components/7.23.0';
const script = 'vscode-plugin/scripts/build-milkdown-components-artifact.mjs';
const { verifyMilkdownArtifact, verifyMilkdownBundle } = await import(new URL('../../../scripts/verify-milkdown-components-artifact.mjs', import.meta.url).href);

// Copies independent files, never modifies or repairs the installed dependency tree.
function fixture(): string {
  const destination = mkdtempSync(join(tmpdir(), 'insrc-dependency-negative-'));
  for (const path of [vendor, script, 'vscode-plugin/package.json', 'vscode-plugin/package-lock.json']) {
    mkdirSync(dirname(join(destination, path)), { recursive: true }); cpSync(join(root, path), join(destination, path), { recursive: true });
  }
  const receipt = verifyMilkdownArtifact(root);
  for (const [name, identity] of Object.entries(receipt.identities) as [string, { path: string }][]) {
    const path = 'vscode-plugin/' + identity.path;
    mkdirSync(dirname(join(destination, path)), { recursive: true });
    if (name === '@milkdown/components') cpSync(join(root, path), join(destination, path), { recursive: true });
    else { mkdirSync(join(destination, path)); cpSync(join(root, path, 'package.json'), join(destination, path, 'package.json')); }
  }
  return destination;
}

test('pinned component admission binds clean installed bytes and rejects drift without repair', async t => {
  const baseline = verifyMilkdownArtifact(root);
  assert.equal(baseline.version, '7.23.0-insrc.1');
  assert.deepEqual(verifyMilkdownArtifact(root), baseline);
  for (const [name, corrupt] of [
    ['changed archive', (dir: string) => writeFileSync(join(dir, vendor, 'milkdown-components-7.23.0-insrc.1.tgz'), 'wrong')],
    ['changed patch', (dir: string) => writeFileSync(join(dir, vendor, 'selection-direction.patch'), 'wrong')],
    ['missing provenance', (dir: string) => rmSync(join(dir, vendor, 'provenance.json'))],
    ['changed ESM', (dir: string) => writeFileSync(join(dir, 'vscode-plugin/node_modules/@milkdown/components/lib/code-block/index.js'), 'wrong')],
    ['changed recipe', (dir: string) => writeFileSync(join(dir, script), 'wrong')],
    ['changed source', (dir: string) => writeFileSync(join(dir, 'vscode-plugin/node_modules/@milkdown/components/src/code-block/view/node-view.ts'), 'wrong')],
    ['stale published map', (dir: string) => writeFileSync(join(dir, 'vscode-plugin/node_modules/@milkdown/components/lib/code-block/index.js.map'), '{}')],
    ['duplicate CM identity', (dir: string) => { const nested = join(dir, 'vscode-plugin/node_modules/@milkdown/components/node_modules/@codemirror/state'); mkdirSync(nested, { recursive: true }); cpSync(join(dir, 'vscode-plugin/node_modules/@codemirror/state/package.json'), join(nested, 'package.json')); }],
    ['shared install symlink', (dir: string) => { const path = join(dir, 'vscode-plugin/node_modules'); rmSync(path, { recursive: true }); symlinkSync(join(root, 'vscode-plugin/node_modules'), path); }],
    ['wrong locked integrity', (dir: string) => { const path = join(dir, 'vscode-plugin/package-lock.json'), lock = JSON.parse(readFileSync(path, 'utf8')); lock.packages['node_modules/@milkdown/components'].integrity = 'wrong'; writeFileSync(path, JSON.stringify(lock)); }],
  ] as const) await t.test(name, () => {
    const dir = fixture();
    try { verifyMilkdownArtifact(dir); corrupt(dir); assert.throws(() => verifyMilkdownArtifact(dir)); }
    finally { rmSync(dir, { recursive: true, force: true }); }
    assert.deepEqual(verifyMilkdownArtifact(root), baseline, 'negative admission never repairs or mutates the real install');
  });
});

test('actual editor and worker bundles bind dependency inputs, output bytes and retained license', async () => {
  const out = mkdtempSync(join(tmpdir(), 'insrc-dependency-bundle-'));
  try {
    const { bundleScratchEditor } = await import('../../../esbuild.mjs');
    const result = await bundleScratchEditor(out);
    const receipt = verifyMilkdownArtifact(root);
    assert.equal(verifyMilkdownBundle(result, receipt, { requireBridge: true }).bridge, 'present');
    const emitted = JSON.parse(readFileSync(join(out, 'dependency-provenance.json'), 'utf8'));
    assert.equal(emitted.editorInputs.bridge, 'present');
    assert.equal(emitted.workerInputs.bridge, 'present', 'Worker graph is recorded as actually parsed, independently of emission');
    assert.ok(Number.isSafeInteger(emitted.workerInputs.bridgeBytesInOutput));
    assert.equal(emitted.workerInputs.bridgeEmission, emitted.workerInputs.bridgeBytesInOutput > 0 ? 'included' : 'tree-shaken');
    for (const [name, hash] of Object.entries(emitted.outputs)) assert.equal(createHash('sha256').update(readFileSync(join(out, name))).digest('hex'), hash);
    assert.equal(emitted.archiveSha256, receipt.archiveSha256);
    assert.deepEqual(readFileSync(join(out, 'milkdown-components.LICENSE')), readFileSync(join(root, vendor, 'LICENSE')));
    const foreign = join(out, 'node_modules/@codemirror/state/dist/index.js');
    mkdirSync(dirname(foreign), { recursive: true });
    cpSync(join(receipt.identities['@codemirror/state'].realpath, 'dist/index.js'), foreign);
    assert.throws(() => verifyMilkdownBundle({ metafile: { inputs: { [foreign]: {} } } }, receipt), /foreign runtime identity/);
    assert.throws(() => verifyMilkdownBundle({ metafile: { inputs: {} } }, receipt, { requireBridge: true }));
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test('backend preparation stays independent of plugin installs while editor readers fail closed', async () => {
  const { inputFingerprint } = await import(new URL('../../../../scripts/test-harness/build.mjs', import.meta.url).href);
  const dir = fixture();
  try {
    const source = join(dir, 'vscode-plugin/src/panels/scratch-editor-webview.ts');
    mkdirSync(dirname(source), { recursive: true }); writeFileSync(source, '// configured editor marker');
    const backend = inputFingerprint(dir, ['src/backend.test.ts']);
    const readers = ['vscode-plugin/src/panels/__tests__/scratch-dependency-artifact.test.ts'];
    assert.notEqual(inputFingerprint(dir, readers), backend);
    rmSync(join(dir, 'vscode-plugin/node_modules'), { recursive: true });
    assert.equal(inputFingerprint(dir, ['src/backend.test.ts']), backend);
    assert.throws(() => inputFingerprint(dir, readers));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
