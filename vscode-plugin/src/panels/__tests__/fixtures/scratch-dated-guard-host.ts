/** S004/t4 trusted source guards and real native history; no later day UI. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { storeScratchImage } from '../../scratch-editor-assets.js';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { scratchProofProbe } from './scratch-proof-probe.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
import { DATED_SEAMS_SOURCE, DATED_SEAMS_PNG } from './scratch-dated-seams-source.js';
import type { ScratchHostToEditor } from '../../scratch-editor-protocol.js';

export function activate() {}
const until = async (predicate: () => boolean, label: string) => {
  for (let n = 0; n < 400 && !predicate(); n++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(predicate(), label);
};
export async function run(): Promise<void> {
  const root = process.env['INSRC_NATIVE_FIXTURE_ROOT']!;
  const evidence = join(root, `${process.env['INSRC_NATIVE_ROLE']}.json`);
  const port = Number(process.env['INSRC_NATIVE_DEBUG_PORT']);
  const source = DATED_SEAMS_SOURCE;
  const ready = async (text: string) => nativeBrowserAction(port, '.scratch-pane', { mode: 'observe',
    expression: `return new Promise((resolve,reject)=>{const check=()=>!el.classList.contains('scratch-dated-pending')&&el.querySelector('.ProseMirror')?.textContent.includes(${JSON.stringify(text)});if(check()){resolve(true);return;}const observer=new MutationObserver(()=>{if(check()){clearTimeout(timer);observer.disconnect();resolve(true);}});const timer=setTimeout(()=>{observer.disconnect();reject(Error('Current dated document not ready'));},5000);observer.observe(el,{attributes:true,childList:true,subtree:true,characterData:true});});` });

  const proof = scratchProofProbe(), frames: ScratchHostToEditor[] = [], warnings: string[] = [];
  let panel: vscode.WebviewPanel | undefined;
  const windowApi = new Proxy(vscode.window, { get(target, key) {
    if (key !== 'registerCustomEditorProvider') return Reflect.get(target, key, target);
    return (type: string, provider: vscode.CustomTextEditorProvider, options: Parameters<typeof vscode.window.registerCustomEditorProvider>[2]) =>
      vscode.window.registerCustomEditorProvider(type, { resolveCustomTextEditor: async (doc, actual, token) => {
        panel = actual;
        const webview = new Proxy(actual.webview, { get(inner, name) {
          if (name === 'postMessage') return async (message: ScratchHostToEditor) => { frames.push(message); return await inner.postMessage(message); };
          const value = Reflect.get(inner, name, inner); return typeof value === 'function' ? value.bind(inner) : value;
        }, set(inner, name, value) { return Reflect.set(inner, name, value, inner); } });
        const wrapped = new Proxy(actual, { get(inner, name) { if (name === 'webview') return webview; const value = Reflect.get(inner, name, inner); return typeof value === 'function' ? value.bind(inner) : value; } });
        await provider.resolveCustomTextEditor(doc, wrapped, token);
      } }, options);
  } });
  const api = new Proxy(vscode, { get(target, key) { return key === 'window' ? windowApi : Reflect.get(target, key, target); } });
  const store = createScratchStore({ root: join(root, 'scratches') });
  const host = registerScratchEditor({ api, extensionPath: process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!, store,
    preference: new ScratchLockPreference({ get: <T>() => false as T, update: async () => {} }),
    recovery: new ScratchRecoveryStore(join(root, 'recovery')), warn: message => warnings.push(message) });
  try {
    const note = await store.createScratch('Dated native compatibility', source), resolved = await store.resolveScratch(note.id);
    const image = await storeScratchImage(resolved.filePath, Buffer.from(DATED_SEAMS_PNG, 'base64'), 'image/png', () => 'dated-probe');
    assert.equal(image.href, 'assets/dated-probe.png');
    await host.openDocument(note.id);
    await until(() => frames.some(frame => frame.type === 'document-state'), 'Native document handshake');
    const uri = vscode.Uri.file(resolved.filePath), doc = await vscode.workspace.openTextDocument(uri);
    assert.equal(doc.getText(), source); assert.equal(doc.isDirty, false);
    const imageLoaded = await nativeBrowserAction(port, '.scratch-pane .scratch-owned-image img', { mode: 'observe',
      expression: "return new Promise(resolve=>{if(el.complete&&el.naturalWidth){resolve({width:el.naturalWidth});return;}const done=()=>resolve({width:el.naturalWidth});const timer=setTimeout(done,2000);for(const type of ['load','error'])el.addEventListener(type,()=>{clearTimeout(timer);done();},{once:true});});" });
    assert.equal(imageLoaded.value.width, 1, 'Common scratch-owned image actually loads in native renderer');
    const typed = await nativeBrowserAction(port, '.scratch-pane .ProseMirror p', { click: true,
      expression: "if(el.textContent!=='Body release.')return null;globalThis.__datedTrusted=[];for(const type of ['beforeinput','input'])window.addEventListener(type,event=>globalThis.__datedTrusted.push({type,trusted:event.isTrusted}),{once:true,capture:true});el.focus();const range=document.createRange();range.selectNodeContents(el);range.collapse(false);getSelection().removeAllRanges();getSelection().addRange(range);return true;",
      text: 'x', afterInputExpression: 'return {events:globalThis.__datedTrusted,text:el.textContent};' });
    assert.ok(typed.events.some((event: { type: string; trusted: boolean }) => event.type === 'input' && event.trusted), JSON.stringify(typed));
    await until(() => doc.getText().includes('Body release.x') && frames.some(frame => frame.type === 'apply-ack'), 'Actual independently verified native edit');
    const edited = doc.getText();
    for (const stamp of ['2026-12-01T20:15:00.000+05:30', '2026-11-30T18:30:00.000+05:30']) assert.ok(edited.includes(stamp));
    assert.ok(proof.events.some(event => event.phase === 'confirm' && event.allowed), 'Native independent source proof confirmed');
    await nativeBrowserAction(port, '.scratch-pane .ProseMirror h1', { click: true, keys: [{ key: 'z', ctrl: true }] });
    await until(() => doc.getText() === source, 'Native Undo restores exact original source');
    await nativeBrowserAction(port, '.scratch-pane .ProseMirror h1', { click: true, keys: [{ key: 'Z', ctrl: true, shift: true }] });
    await until(() => doc.getText() === edited, 'Native Redo restores same timestamps and body');
    await ready('Body release.x');
    const proofStart = proof.events.length;
    const deletionInput = await nativeBrowserAction(port, '.scratch-pane .ProseMirror', { click: true,
      expression: "const rows=[...el.querySelectorAll('h3')];const start=rows.find(node=>(node.querySelector('.scratch-date-source')?.textContent??node.textContent)==='2026-12-01T20:15:00.000+05:30'),end=rows.find(node=>(node.querySelector('.scratch-date-source')?.textContent??node.textContent)==='2026-12-01T18:30:00.000+05:30');if(!start||!end)throw Error('Common rich entry bounds missing');globalThis.__datedDeleteTrusted=[];window.addEventListener('keydown',event=>globalThis.__datedDeleteTrusted.push({trusted:event.isTrusted,key:event.key}),{once:true,capture:true});el.focus();const range=document.createRange();range.setStartBefore(start);range.setEndBefore(end);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('DOM selection did not synchronize')),2000);document.addEventListener('selectionchange',()=>requestAnimationFrame(()=>{clearTimeout(timer);resolve(true);}),{once:true});getSelection().removeAllRanges();getSelection().addRange(range);});",
      keys: [{ key: 'Backspace' }], afterInputExpression: "return {events:globalThis.__datedDeleteTrusted,status:document.querySelector('.scratch-status')?.textContent,selection:{anchor:getSelection().anchorNode?.parentElement?.tagName,anchorOffset:getSelection().anchorOffset,focus:getSelection().focusNode?.parentElement?.tagName,focusOffset:getSelection().focusOffset}};" });
    await writeFile(join(root,'deletion-input.json'),JSON.stringify(deletionInput,null,2));
    assert.ok(deletionInput.events.some((event: { trusted: boolean; key: string }) => event.trusted && event.key === 'Backspace'), JSON.stringify(deletionInput));
    await until(() => !doc.getText().includes('2026-12-01T20:15:00.000+05:30') && !doc.getText().includes('Body release.') && proof.events.slice(proofStart).some(event => event.phase === 'confirm' && event.allowed), 'Renderer-originated whole rich entry deletion independently confirmed');
    const deletionProof = proof.events.slice(proofStart);
    for (const phase of ['start', 'result', 'accept', 'confirm']) assert.ok(deletionProof.some(event => event.phase === phase && (phase === 'start' || event.allowed)), `Deletion independent ${phase} proof`);
    assert.ok(doc.getText().includes('2026-12-01T18:30:00.000+05:30') && doc.getText().includes('Older body.'), 'Other entry original stamps and text retained');
    await nativeBrowserAction(port, '.scratch-pane .ProseMirror h1', { click: true, keys: [{ key: 'z', ctrl: true }] });
    await until(() => doc.getText() === edited, 'Whole dated block exact native inverse');
    await ready('2026-12-01T20:15:00.000+05:30');
    const finalEntryProofStart = proof.events.length;
    const finalEntryInput = await nativeBrowserAction(port, '.scratch-pane .ProseMirror', { click: true,
      expression: "const start=[...el.querySelectorAll('h3')].find(node=>(node.querySelector('.scratch-date-source')?.textContent??node.textContent)==='2026-11-30T18:30:00.000+05:30'),end=el.querySelector('.scratch-day-toggle[data-day=\"Undated\"]')?.closest('h2');if(!start||!end)throw Error('Final entry bounds missing');el.focus();const range=document.createRange();range.setStartBefore(start);range.setEndBefore(end);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('DOM selection did not synchronize')),2000);document.addEventListener('selectionchange',()=>requestAnimationFrame(()=>{clearTimeout(timer);resolve(true);}),{once:true});getSelection().removeAllRanges();getSelection().addRange(range);});",
      keys: [{ key: 'Backspace' }] });
    await until(() => !doc.getText().includes('2026-11-30') && proof.events.slice(finalEntryProofStart).some(event => event.phase === 'confirm' && event.allowed), 'Final entry and empty day independently deleted');
    const withoutDay = doc.getText(); assert.ok(withoutDay.includes('## Undated') && withoutDay.includes('Legacy body.'));
    await nativeBrowserAction(port, '.scratch-pane .ProseMirror h1', { click: true, keys: [{ key: 'z', ctrl: true }] });
    await until(() => doc.getText() === edited, 'Final-entry deletion exact native Undo');
    await nativeBrowserAction(port, '.scratch-pane .ProseMirror h1', { click: true, keys: [{ key: 'Z', ctrl: true, shift: true }] });
    await until(() => doc.getText() === withoutDay, 'Final-entry deletion exact native Redo');
    await nativeBrowserAction(port, '.scratch-pane .ProseMirror h1', { click: true, keys: [{ key: 'z', ctrl: true }] });
    await until(() => doc.getText() === edited, 'Restore before full deletion');
    await ready('Older body.');
    const fullProofStart = proof.events.length;
    await nativeBrowserAction(port, '.scratch-pane .ProseMirror h1', { click: true, keys: [{ key: 'a', ctrl: true }],
      afterInputExpression: "return new Promise(resolve=>requestAnimationFrame(()=>resolve({selected:getSelection().toString()})));" });
    const wholeInput = await nativeBrowserAction(port, '.scratch-pane .ProseMirror', { keys: [{ key: 'Backspace' }],
      afterInputExpression: "return {text:el.textContent,status:document.querySelector('.scratch-status')?.textContent};" });
    await writeFile(join(root,'whole-input.json'),JSON.stringify(wholeInput,null,2));
    await until(() => !doc.getText().trim() && proof.events.slice(fullProofStart).some(event => event.phase === 'confirm' && event.allowed), 'Whole source independently deleted');
    const empty = doc.getText();
    await nativeBrowserAction(port, '.scratch-pane .ProseMirror', { click: true, keys: [{ key: 'z', ctrl: true }] });
    await until(() => doc.getText() === edited, 'Whole-source deletion exact native Undo');
    await nativeBrowserAction(port, '.scratch-pane .ProseMirror h1', { click: true, keys: [{ key: 'Z', ctrl: true, shift: true }] });
    await until(() => doc.getText() === empty, 'Whole-source deletion exact native Redo');
    assert.ok(finalEntryInput);
    assert.equal(warnings.length, 0, warnings.join('\n'));
    await writeFile(evidence, JSON.stringify({ passed: true, vscode: vscode.version, platform: process.platform,
      trustedTyping: true, inputEvents: typed.events, independentSourceProof: true, exactUndoRedo: true, exactWholeBlockInverse: true,
      unchangedOriginalStamps: true, noOpenRewrite: true, commonImageLoaded: true, rendererDeletionVerified: true, deletionInputEvents: deletionInput.events,
      deletionProof, commonSource: source, sourceBytes: Buffer.byteLength(source), proofLifecycle: proof.events,
      sourceAuthority: 'production TextDocument and fixed independent host verifier', lastEntryDayUndoRedo: true, wholeDocumentUndoRedo: true, sourceTransitions: { source, edited, withoutDay, empty }, scope: 'S004/t4 native guards and source history', warnings }, null, 2));
  } catch (error) { await writeFile(evidence, JSON.stringify({ passed: false, error: String(error), stack: error instanceof Error ? error.stack : undefined, warnings, frames, proofLifecycle: proof.events }, null, 2)); throw error; }
  finally { panel?.dispose(); await host.dispose(); proof.dispose(); }
}
