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
  const original = await readFile(sourcePath, 'utf8');
  const factory = '  crepe.editor.config(configureScratchSchema);\n  return crepe;';
  const focus = 'if (!this.failed && this.crepe) this.crepe.editor.action(ctx => ctx.get(editorViewCtx).focus());';
  assert.equal(original.split(factory).length, 2); assert.equal(original.split(focus).length, 2);
  const patched = `import { attachFocusCandidate, explicitFocusCandidate } from ${JSON.stringify(helperPath)};\n` + original
    .replace(factory, '  crepe.editor.config(configureScratchSchema);\n  attachFocusCandidate(crepe);\n  return crepe;')
    .replace(focus, 'if (!this.failed && this.crepe) this.crepe.editor.action(ctx => { const view=ctx.get(editorViewCtx); explicitFocusCandidate(view,!this.disposed&&!this.deleting&&!this.state!.hasPending&&!this.state!.conflicted&&this.state!.snapshot.version===msg.docVersion&&this.state!.draftSeq===msg.draftSeq,()=>view.focus()); });');
  const workers = await build({ entryPoints: { validator: join(tree, 'vscode-plugin/src/panels/scratch-validation-browser-worker.ts'), 'find-worker': join(tree, 'vscode-plugin/src/panels/scratch-find-worker.ts') },
    bundle: true, platform: 'browser', conditions: ['worker'], format: 'iife', target: 'chrome120', outdir, minify: true, metafile: true, logLevel: 'silent' });
  const editor = await build({ entryPoints: { editor: sourcePath }, bundle: true, platform: 'browser', format: 'iife', globalName: 'InsrcScratchEditor', target: 'chrome120', outdir, minify: true, metafile: true,
    loader: { '.woff': 'file', '.woff2': 'file', '.ttf': 'file', '.svg': 'dataurl' }, assetNames: 'assets/[name]-[hash]', logLevel: 'silent',
    plugins: [{ name: 'fixed-public-focus-fixture', setup(builder) { builder.onLoad({ filter: /scratch-editor-webview\.ts$/ }, args => args.path === sourcePath ? { contents: patched, loader: 'ts', resolveDir: dirname(sourcePath) } : undefined); } }] });
  const final = upstream ? verifyUpstreamFocusControl(tree) : verifyMilkdownArtifact(tree);
  assert.deepEqual(final, receipt, 'No dependency drift during fixture build');
  const basis = { originalSha256: hash(original), fixtureSourceSha256: hash(patched), helperSha256: hash(await readFile(helperPath)), receipt,
    workers: { verification: verifyMilkdownBundle(workers, receipt), metafile: workers.metafile },
    editor: { verification: verifyMilkdownBundle(editor, receipt, { requireBridge: true }), metafile: editor.metafile },
    scope: 'Own-source fixture factory registration and bound explicit command only; original/upstream and downstream package inputs are explicitly isolated. No runtime private fields/prototype patch/selection compensation.' };
  await writeFile(join(outdir, 'focus-fixture-provenance.json'), JSON.stringify(basis, null, 2));
  return basis;
}
