import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
test('trusted input rejects occluded and unfocused targets before altering source', async t => {
  const chrome = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync); assert.ok(chrome);
  const root = await mkdtemp(join(tmpdir(), 'insrc-input-contract-')); t.diagnostic('Retained input contract: ' + root);
  await writeFile(join(root, 'index.html'), `<!doctype html><meta charset="utf-8"><textarea id="expected" style="position:absolute;left:0;top:0;width:200px;height:50px">original</textarea><div style="position:absolute;left:0;top:0;width:250px;height:100px;z-index:10">Overlay</div><input id="sibling" style="position:absolute;left:350px;top:120px"><div class="ProseMirror" contenteditable="true" tabindex="0" style="position:absolute;left:0;top:250px;width:500px;height:80px">document<span contenteditable="false" style="position:absolute;right:0"><input id="innerField" value="inside"></span></div><script>globalThis.events=[];document.addEventListener('input',e=>events.push({id:e.target.id,trusted:e.isTrusted}),true);</script>`);
  const html = await runScratchBrowser(chrome, root, 'scratch-result', '', async port => {
    await assert.rejects(nativeBrowserAction(port, '#expected', { click: true, text: 'wrong' }), /covered or not visible/);
    await assert.rejects(nativeBrowserAction(port, '#expected', { text: 'wrong' }), /focus precondition/);
    await nativeBrowserAction(port, '.ProseMirror', { click: true });
    await assert.rejects(nativeBrowserAction(port, '#innerField', { text: 'wrong' }), /focus precondition/);
    const result = await nativeBrowserAction(port, '#sibling', { click: true, text: 'allowed', afterInputExpression: `const result={expected:document.querySelector('#expected').value,actual:el.value,events:globalThis.events,innerValue:document.querySelector('#innerField').value,outerText:document.querySelector('.ProseMirror').textContent};const output=document.createElement('pre');output.id='scratch-result';output.textContent=JSON.stringify(result);document.body.append(output);return result;` });
    assert.equal(result.expected, 'original'); assert.equal(result.actual, 'allowed'); assert.equal(result.innerValue, 'inside'); assert.equal(result.outerText, 'document'); assert.deepEqual(result.events, [{ id: 'sibling', trusted: true }]);
  });
  await writeFile(join(root, 'result.html'), html);
});
