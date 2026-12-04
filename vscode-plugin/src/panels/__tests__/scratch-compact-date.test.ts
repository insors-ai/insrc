import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
async function qualify() {
  const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync); assert.ok(chrome);
  const dir = mkdtempSync(join(tmpdir(), 'insrc-compact-date-'));
  try {
    await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-compact-date-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',loader:{'.woff':'file','.woff2':'file','.ttf':'file'},logLevel:'silent'});
    writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
    const output=await runScratchBrowser(chrome,dir),match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);
    return JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
  } finally { rmSync(dir,{recursive:true,force:true}); }
}
let result:ReturnType<typeof qualify>|undefined;const get=()=>result??=qualify();
test('ScratchDateLabelEditor: production labels Find copy Send source history and failure recovery agree',async()=>{assert.equal((await get()).editor,true);});
test('ScratchCompactDateLayout: actual locked and editable headings insets wrapping and gutters match',async()=>{const result=await get();assert.equal(result.layout,true);assert.equal(result.geometry.length,12);});
