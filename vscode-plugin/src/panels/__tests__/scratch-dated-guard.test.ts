import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';

test('production dated guards reject marker hidden and forged edits while canonical history and recovery retain exact source', async () => {
  const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync); assert.ok(chrome);
  const dir = mkdtempSync(join(tmpdir(), 'insrc-dated-guard-'));
  try {
    await build({ entryPoints: [fileURLToPath(new URL('./fixtures/scratch-dated-guard-browser.ts', import.meta.url))], outfile: join(dir, 'fixture.js'),
      bundle: true, platform: 'browser', format: 'iife', target: 'chrome120', loader: { '.woff': 'file', '.woff2': 'file', '.ttf': 'file' }, logLevel: 'silent' });
    writeFileSync(join(dir, 'index.html'), '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./fixture.css"><script defer src="./fixture.js"></script>');
    const output = await runScratchBrowser(chrome, dir), match = /<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output); assert.ok(match, output.slice(-3000));
    const data = JSON.parse(match[1]!.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    if (process.env['INSRC_DATED_GUARD_EVIDENCE']) writeFileSync(process.env['INSRC_DATED_GUARD_EVIDENCE'], JSON.stringify(data, null, 2));
    for (const key of ['partialAndForgedRefused', 'selectionNoop', 'bodyEnterImeAndProof', 'hiddenEditsAtomic', 'hiddenCodeResynchronized', 'conflictRecovery', 'wholeEntryCanonicalUndoRedo', 'wholeDocumentDeletion', 'genuineRootAppendProved', 'crossPaneVisibilityAndFind']) assert.equal(data[key], true, key);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
