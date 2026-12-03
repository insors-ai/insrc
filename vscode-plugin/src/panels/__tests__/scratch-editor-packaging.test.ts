import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, existsSync, rmSync, cpSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { createScratchHostValidator } from '../scratch-validation-host.js';
import { scratchDigest } from '../scratch-editor-provider.js';
import { scratchSourceCodec, checkScratchMarkdownEdit } from '../scratch-markdown.js';
import { supportedScratchMarkdown, unsupportedScratchMarkdown } from './fixtures/scratch-markdown-corpus.js';
import { createVSIX, listFiles, PackageManager } from '@vscode/vsce';
import { scratchEditorHtml } from '../scratch-editor-html.js';
import { shellCsp } from '../shell.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));

test('Milkdown lockfile pins one compatible dependency graph', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  for (const name of ['@milkdown/crepe', '@milkdown/kit']) assert.equal(manifest.dependencies[name], '7.23.0');
  const packages = Object.entries(lock.packages) as [string, { version?: string }][];
  const milkdown = packages.filter(([name]) => name.includes('node_modules/@milkdown/'));
  assert.ok(milkdown.length > 10);
  for (const [path, entry] of milkdown) {
    assert.equal(entry.version, path === 'node_modules/@milkdown/components' ? '7.23.0-insrc.1' : '7.23.0', path);
    assert.equal(path.split('node_modules/').length, 2, `deduplicated ${path}`);
  }
  for (const name of ['prosemirror-model', 'prosemirror-state', 'prosemirror-view']) {
    assert.equal(packages.filter(([path]) => path.endsWith(`node_modules/${name}`)).length, 1, `${name}: one instance`);
  }
});

test('scratch editor emits local browser JS/CSS alongside CJS and includes them in a real VSIX', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'insrc-milkdown-package-'));
  try {
    const out = join(dir, 'out');
    const mod = await import('../../../esbuild.mjs');
    await mod.bundle(out);
    const js = readFileSync(join(out, 'scratch-editor/editor.js'), 'utf8');
    const css = readFileSync(join(out, 'scratch-editor/editor.css'), 'utf8');
    assert.match(js, /InsrcScratchEditor/);
    assert.doesNotMatch(js, /\brequire\(["'](?:node:|@milkdown|prosemirror)/);
    assert.match(css, /\.milkdown/);
    assert.doesNotMatch(css, /@import\s|url\(\s*["']?https?:/);
    assert.equal(JSON.parse(readFileSync(join(out, 'package.json'), 'utf8')).type, 'commonjs');
    // The approved plain-CLI adapter story retires the separate Vibe worker.
    // Keep the active host entries and both scratch validators mandatory.
    for (const name of ['extension.js', 'uninstall.js', 'scratch-validation-host-worker.js']) assert.ok(existsSync(join(out, name)));
    assert.ok(existsSync(join(out, 'scratch-editor/validator.js')));
    for (const runtime of ['extension.js','uninstall.js','scratch-validation-host-worker.js','scratch-editor/editor.js','scratch-editor/validator.js']) assert.doesNotMatch(readFileSync(join(out,runtime),'utf8'), /__scratchIdleProbe|insrc-qualification/, `${runtime}: native fault instrumentation is fixture-only`);
    const analysis = await mod.bundleScratchEditor(join(dir, 'inspect'));
    for (const [name, output] of Object.entries(analysis.metafile.outputs) as [string, { imports: { path: string; external?: boolean }[] }][]) {
      assert.equal(output.imports.filter(i => i.external).length, 0, name);
    }
    assert.ok(!Object.keys(analysis.metafile.inputs).some(path => path.includes('/llm-providers/')), 'no library cloud providers bundled');
    const currentBrowserAssets = Object.fromEntries(['editor.js','editor.css','validator.js','find-worker.js'].map(name => [`scratch-editor/${name}`,createHash('sha256').update(readFileSync(join(dir,'inspect',name))).digest('hex')]));
    // This second analysis build is test instrumentation, not package content.
    rmSync(join(dir, 'inspect'), { recursive: true, force: true });
    // Snapshot the actual production package and its selected runtime files.
    // Omit only prepublish so packaging cannot mutate the canonical checkout;
    // emitted binaries above, contribution metadata and uninstall stay real.
    const productionFiles = await listFiles({ cwd: root, packageManager: PackageManager.None });
    for (const file of productionFiles) if (!file.startsWith('out/') && file !== 'package.json') {
      const destination = join(dir, file); mkdirSync(join(destination, '..'), { recursive: true });
      cpSync(join(root, file), destination, { recursive: true });
    }
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    delete manifest.scripts['vscode:prepublish'];
    assert.equal(manifest.main, './out/extension.js');
    assert.equal(manifest.scripts['vscode:uninstall'], 'node ./out/uninstall.js');
    writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
    writeFileSync(join(dir, '.vscodeignore'), readFileSync(join(root, '.vscodeignore')));
    mkdirSync(join(dir, 'node_modules/unshipped'), { recursive: true });
    writeFileSync(join(dir, 'node_modules/unshipped/index.js'), 'do not ship');
    const files = await listFiles({ cwd: dir, packageManager: PackageManager.None });
    assert.ok(files.includes('out/scratch-editor/editor.js'));
    assert.ok(files.includes('out/scratch-editor/editor.css'));
    assert.ok(files.includes('out/scratch-editor/validator.js'));
    assert.ok(files.includes('out/scratch-editor/find-worker.js'));
    assert.ok(files.includes('out/scratch-validation-host-worker.js'));
    assert.ok(!files.some(path => path.startsWith('node_modules/')));
    await createVSIX({ cwd: dir, packagePath: join(dir, 'fixture.vsix'), dependencies: false, allowUnusedFilesPattern: true });
    const archive = join(dir, 'fixture.vsix'); assert.ok(existsSync(archive));
    // Read the written archive, not only the pre-package file list. yauzl is
    // already a dependency of the pinned VSCE package used to create it.
    const yauzl = createRequire(import.meta.url)('yauzl');
    const archived = await new Promise<Map<string, Buffer>>((resolve, reject) => {
      yauzl.open(archive, { lazyEntries: true }, (error: Error | null, zip: any) => {
        if (error) { reject(error); return; }
        const bytes = new Map<string, Buffer>();
        const fail = (error: Error) => { zip.close(); reject(error); };
        zip.on('error', fail); zip.on('end', () => resolve(bytes));
        zip.on('entry', (entry: { fileName: string }) => {
          zip.openReadStream(entry, (error: Error | null, stream: any) => {
            if (error) { fail(error); return; }
            const chunks: Buffer[] = [];
            stream.on('error', fail);
            stream.on('data', (chunk: Buffer) => chunks.push(chunk));
            stream.on('end', () => {
              if (bytes.has(entry.fileName)) { fail(new Error(`Duplicate archive entry ${entry.fileName}`)); return; }
              bytes.set(entry.fileName, Buffer.concat(chunks)); zip.readEntry();
            });
          });
        }); zip.readEntry();
      });
    });
    const required = ['package.json', 'out/extension.js', 'out/uninstall.js', 'out/package.json', 'out/scratch-editor/editor.js', 'out/scratch-editor/editor.css', 'out/scratch-editor/validator.js', 'out/scratch-editor/find-worker.js', 'out/scratch-validation-host-worker.js', 'out/scratch-editor/dependency-provenance.json', 'out/scratch-editor/milkdown-components.LICENSE'];
    for (const name of required) {
      assert.ok(archived.has(`extension/${name}`), name);
      assert.deepEqual(archived.get(`extension/${name}`), readFileSync(join(dir, name)), `${name}: actual archived bytes`);
    }
    const names = [...archived.keys()];
    assert.ok(!names.some(path => path.includes('/node_modules/') || path.includes('/__tests__/') || path.endsWith('.ts') || path.includes('/vendor/') || path.includes('/scripts/')));
    for (const [name, bytes] of archived) if (name.endsWith('.js')) {
      assert.doesNotMatch(bytes.toString('utf8'), /__scratchCodeFocusMode|__scratchCodeFocusAudit|__scratchCodeFocusProbe|__scratchIdleProbe|__scratchPerfWorker|__scratchFindTrace|__findSampleObserver|__findEdges|__findPerf|__findResource|__insrc_result|__savedDeleteButton|__savedPerf|__savedSearchInput|__scratchFindNativeProbe|__scratchNativeEvents|__scratchPerf|retirement-entered|candidate-probe|Fixture accept delivery failed|insrc-qualification/, `${name}: fixture instrumentation must not ship`);
    }
    // S003's immutable native qualification describes older runtime bytes.
    // This audit binds the actual current archive to a fresh independent build;
    // final both-host native binding is recorded separately by S004/task10.
    const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
    const assetHashes: Record<string, string> = {};
    for (const [name, expected] of Object.entries(currentBrowserAssets)) {
      const key = `extension/out/${name}`;
      const bytes = archived.get(key); assert.ok(bytes, key);
      assetHashes[name] = hash(bytes); assert.equal(hash(bytes), expected, `${name}: current reproducible production bytes`);
    }
    // Load the actual VSCE archive worker under its shipped CJS package marker.
    // The native fixture targets node22; this release wrapper targets node20.
    // Browser bytes must match qualification, host wrapper bytes need not.
    const extracted = join(dir, 'archived-host'); mkdirSync(extracted);
    for (const name of ['package.json', 'scratch-validation-host-worker.js']) writeFileSync(join(extracted, name), archived.get(`extension/out/${name}`)!);
    const executor = createScratchHostValidator(join(extracted, 'scratch-validation-host-worker.js'));
    let corpusCases = 0;
    try {
      await executor.client.ready;
      const dated = '# Portable dated\n\n## 2026-12-01\n\n### 2026-12-01T20:15:00.000+05:30\n\n<br />\n';
      for (const source of [...supportedScratchMarkdown, ...unsupportedScratchMarkdown, dated, dated.replaceAll('\n','\r\n'), dated.replace('<br />','<br onload="x" />')]) {
        const draft = source + (source.includes('\r\n') ? '\r\nAdded text.\r\n' : '\nAdded text.\n');
        const expected = checkScratchMarkdownEdit(source, draft, scratchSourceCodec, scratchSourceCodec.parse(draft));
        const result = await executor.client.run({source, draft, baseKey:`${++corpusCases}:${scratchDigest(source)}`});
        assert.equal(result.allowed, expected.allowed, source);
        if (!expected.allowed) assert.equal(result.reason, expected.reason);
      }
      const source = '# Base\n', draft = '# Candidate\n';
      const identity = {paneSessionId:'archive',draftSeq:1,editId:'edit_1',baseVersion:1,baseDigest:scratchDigest(source)};
      const result = await executor.client.run({source,draft,baseKey:`1:${identity.baseDigest}`,identity});
      assert.equal(result.allowed,true); assert.ok(result.ticket);
      assert.equal(executor.client.acceptCandidate({...result.ticket, identity:{...identity,paneSessionId:'forged'}}),false);
      assert.equal(executor.client.acceptCandidate(result.ticket),true);
      assert.equal(executor.client.confirmCandidate(result.ticket,{...identity,version:2,digest:scratchDigest(draft),markdown:draft}),true);
      assert.equal(executor.client.acceptCandidate(result.ticket),false, 'consumed ticket cannot replay');
      executor.client.invalidateBase();
      const nextIdentity = {...identity,draftSeq:2,editId:'edit_2'};
      const next = await executor.client.run({source,draft,baseKey:`1:${identity.baseDigest}`,identity:nextIdentity});
      assert.ok(next.ticket); executor.client.discardCandidate();
      assert.equal(executor.client.acceptCandidate(next.ticket),false, 'discarded ticket cannot replay');
    } finally { await executor.dispose(); }
    const editorDependencyClosure = Object.fromEntries(Object.keys(analysis.metafile.inputs).map(path => [relative(root,resolve(path)),hash(readFileSync(resolve(path)))]));
    const evidence = process.env['INSRC_SCRATCH_PACKAGE_EVIDENCE'];
    if (evidence) writeFileSync(evidence, JSON.stringify({archiveSha256:hash(readFileSync(archive)),editorDependencyClosure,assetHashes,hostWorkerSha256:hash(archived.get('extension/out/scratch-validation-host-worker.js')!),hostTarget:'node20',hostWrapper:'CJS import_meta_url banner; out/package.json commonjs',corpusCases,archivedRuntimeJavaScriptScanned:names.filter(name=>name.endsWith('.js')),candidateControls:'forged identity refused; accept/confirm; consumed and discarded replay refused; invalidateBase',selectedFiles:files,archiveEntries:names},null,2));
    const retained = process.env['INSRC_SCRATCH_VSIX_PATH']; if (retained) cpSync(archive, retained);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('scratch editor HTML permits local assets while blocking connections and untrusted policy input', () => {
  const html = scratchEditorHtml({ script: 'vscode-webview://host/editor.js', style: 'vscode-webview://host/editor.css', cspSource: 'vscode-webview://host' }, 'nonce_123');
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /script-src 'nonce-nonce_123'/);
  assert.match(html, /style-src 'unsafe-inline' vscode-webview:\/\/host/);
  assert.match(html, /<script defer nonce="nonce_123" src="vscode-webview:\/\/host\/editor.js"/);
  assert.match(html, /href="vscode-webview:\/\/host\/editor.css"/);
  assert.doesNotMatch(html, /https?:|unsafe-eval/);
  assert.equal(shellCsp('N'), "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-N';");
  assert.throws(() => scratchEditorHtml({ script: '', style: '', cspSource: "*; script-src *" }, 'N'));
  assert.throws(() => scratchEditorHtml({ script: '', style: '', cspSource: 'vscode-webview://host' }, "N'"));
  assert.throws(() => scratchEditorHtml({ script: 'https://example.test/editor.js', style: 'vscode-webview://host/editor.css', cspSource: 'vscode-webview://host' }, 'N'));
  assert.throws(() => scratchEditorHtml({ script: 'javascript:alert(1)', style: 'vscode-webview://host/editor.css', cspSource: 'vscode-webview://host' }, 'N'));
  assert.ok(scratchEditorHtml({ script: 'https://file+.vscode-resource.vscode-cdn.net/editor.js', style: 'https://file+.vscode-resource.vscode-cdn.net/editor.css', cspSource: 'https://*.vscode-cdn.net' }, 'N'));
});


test('scratch production manifest keeps scratch-only opt-in association and native uninstall entry', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const editor = manifest.contributes.customEditors.find((entry: { viewType: string }) => entry.viewType === 'insrc.scratchpad.editor');
  assert.ok(editor); assert.equal(editor.priority, 'option');
  assert.deepEqual(editor.selector, [{ filenamePattern: '**/.insrc/scratches/*.md' }]);
  assert.equal(manifest.contributes.configurationDefaults?.['workbench.editorAssociations'], undefined);
  assert.equal(manifest.main, './out/extension.js');
  assert.equal(manifest.scripts['vscode:uninstall'], 'node ./out/uninstall.js');
});
