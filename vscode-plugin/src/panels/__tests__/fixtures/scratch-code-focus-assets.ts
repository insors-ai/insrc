/** Test-only configured assets: explicit isolated dependency identity, no production bypass. */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
const { verifyMilkdownArtifact, verifyUpstreamFocusControl, verifyMilkdownBundle } = await import(new URL('../../../../scripts/verify-milkdown-components-artifact.mjs', import.meta.url).href);
const hash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export async function buildFocusAssets(tree: string, upstream: boolean, outdir: string) {
  const receipt = upstream ? verifyUpstreamFocusControl(tree) : verifyMilkdownArtifact(tree);
  const sourcePath = join(tree, 'vscode-plugin/src/panels/scratch-editor-webview.ts');
  const helperPath = join(tree, 'vscode-plugin/src/panels/__tests__/fixtures/scratch-code-focus-candidate.ts');
  const modePath = join(tree, 'vscode-plugin/src/panels/scratch-code-mode.ts');
  const original = await readFile(sourcePath, 'utf8');
  const factory = '  attachScratchCodeFocus(crepe);';
  const constructor = '  const mode = configureScratchCodeMode(config);\n  const crepe = new Crepe({ ...mode.config, features: { ...config.features, [CrepeFeature.AI]: false } });\n  crepe.editor.use(mode.plugin);';
  const focus = 'focusScratchCode(view, !this.disposed && !this.deleting && !this.lockTransition && !this.state!.hasPending && !this.state!.conflicted && this.state!.snapshot.version === msg.docVersion && this.state!.draftSeq === msg.draftSeq, () => view.focus());';
  for (const target of [factory, constructor, focus]) assert.equal(original.split(target).length, 2);
  // Explicit negative-control package builds use the same source body. Only this fixture
  // substitutes its passive audit registration and original/adapted bootstrap choice.
  const patched = `import { attachFocusCandidate, explicitFocusCandidate, focusAudit } from ${JSON.stringify(helperPath)};\n` + original
    .replace(constructor, `  const mode = focusAudit.enabled ? configureScratchCodeMode(config) : undefined;\n  const crepe = new Crepe({ ...(mode?.config ?? config), features: { ...config.features, [CrepeFeature.AI]: false } });\n  if (mode) crepe.editor.use(mode.plugin);`)
    .replace(factory, '  attachFocusCandidate(crepe);')
    .replace(focus, focus.replace('focusScratchCode(', 'explicitFocusCandidate('));
  const workers = await build({ entryPoints: { validator: join(tree, 'vscode-plugin/src/panels/scratch-validation-browser-worker.ts'), 'find-worker': join(tree, 'vscode-plugin/src/panels/scratch-find-worker.ts') },
    bundle: true, platform: 'browser', conditions: ['worker'], format: 'iife', target: 'chrome120', outdir, minify: true, metafile: true, logLevel: 'silent' });
  const editor = await build({ entryPoints: { editor: sourcePath }, bundle: true, platform: 'browser', format: 'iife', globalName: 'InsrcScratchEditor', target: 'chrome120', outdir, minify: true, metafile: true,
    loader: { '.woff': 'file', '.woff2': 'file', '.ttf': 'file', '.svg': 'dataurl' }, assetNames: 'assets/[name]-[hash]', logLevel: 'silent',
    plugins: [{ name: 'fixed-public-focus-fixture', setup(builder) { builder.onLoad({ filter: /scratch-editor-webview\.ts$/ }, args => args.path === sourcePath ? { contents: patched, loader: 'ts', resolveDir: dirname(sourcePath) } : undefined); } }] });
  const final = upstream ? verifyUpstreamFocusControl(tree) : verifyMilkdownArtifact(tree);
  assert.deepEqual(final, receipt, 'No dependency drift during fixture build');
  const basis = { originalSha256: hash(original), fixtureSourceSha256: hash(patched), helperSha256: hash(await readFile(helperPath)), policySha256: hash(await readFile(join(tree,'vscode-plugin/src/panels/scratch-code-focus.ts'))), modeSha256: hash(await readFile(modePath)), receipt,
    workers: { verification: verifyMilkdownBundle(workers, receipt), metafile: workers.metafile },
    editor: { verification: verifyMilkdownBundle(editor, receipt, { requireBridge: true }), metafile: editor.metafile },
    scope: 'Own-source fixture factory registration, public code-mode coordination and bound explicit command; original/upstream and downstream package inputs are explicitly isolated. No runtime private fields/prototype patch/selection compensation.' };
  await writeFile(join(outdir, 'focus-fixture-provenance.json'), JSON.stringify(basis, null, 2));
  return basis;
}
