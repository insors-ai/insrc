import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { DATED_SEAMS_PNG } from './fixtures/scratch-dated-seams-source.js';

test('dated public view compatibility preserves configured source selection history and real code mounts', async () => {
  const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync); assert.ok(chrome);
  const dir = mkdtempSync(join(tmpdir(), 'insrc-dated-seams-'));
  try {
    await build({ entryPoints: [fileURLToPath(new URL('./fixtures/scratch-dated-seams-browser.ts', import.meta.url))], outfile: join(dir, 'fixture.js'),
      bundle: true, platform: 'browser', format: 'iife', target: 'chrome120', loader: { '.woff': 'file', '.woff2': 'file', '.ttf': 'file' }, logLevel: 'silent' });
    writeFileSync(join(dir, 'index.html'), '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./fixture.css"><script defer src="./fixture.js"></script>');
    mkdirSync(join(dir, 'assets')); writeFileSync(join(dir, 'assets', 'dated-probe.png'), Buffer.from(DATED_SEAMS_PNG, 'base64'));
    const output = await runScratchBrowser(chrome, dir), match = /<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output); assert.ok(match, output.slice(-3000));
    const data = JSON.parse(match[1]!.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    if (process.env['INSRC_DATED_BROWSER_EVIDENCE']) writeFileSync(process.env['INSRC_DATED_BROWSER_EVIDENCE'], JSON.stringify(data, null, 2));
    for (const key of ['sourceAdmitted', 'commonImageLoaded', 'zeroViewChanges', 'compositionRefused', 'editorCompositionObserved', 'caretRefused', 'wholeEntryUndoRedo', 'deletedAdmitted', 'initiallyLazyCode', 'realCodeMountAndFold', 'actualFindCodeReveal', 'actualFindCaptionReveal', 'finalSourceExact']) assert.equal(data[key], true, key);
    assert.equal(data.modes.length, 2); assert.equal(data.refused, 2);
    for (const mode of data.modes) { assert.equal(mode.unchanged, true); assert.ok(mode.hidden > 5); for (const kind of ['paragraph', 'heading', 'bullet_list', 'table', 'image-block']) assert.ok(mode.types.includes(kind), kind); }
    assert.ok(data.sourceBytes < 4096, 'This is a small feasibility probe, not full-bound qualification');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
