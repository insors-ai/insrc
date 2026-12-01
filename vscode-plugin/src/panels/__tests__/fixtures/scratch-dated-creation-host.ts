/** S004/t4 trusted source guards and real native history; no later day UI. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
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
  const source = '# Native creation\n\n_legacy 🧪_\n';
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
    preference: new ScratchLockPreference({ get: <T>() => true as T, update: async () => {} }),
    recovery: new ScratchRecoveryStore(join(root, 'recovery')), warn: message => warnings.push(message) });
  try {
    const note = await store.createScratch('Native creation', source), resolved = await store.resolveScratch(note.id);
    await host.openDocument(note.id);
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(resolved.filePath));
    assert.equal(doc.getText(), source); assert.equal(doc.isDirty, false);
    await nativeBrowserAction(port, '.scratch-pane .scratch-new-entry:not(:disabled)', { mode: 'observe', expression: "globalThis.__creationClicks=[];el.addEventListener('click',event=>globalThis.__creationClicks.push(event.isTrusted),{once:true});return true;" });
    const clicked = await nativeBrowserAction(port, '.scratch-pane .scratch-new-entry', { click: true, expression: 'return globalThis.__creationClicks;' });
    assert.ok(clicked.includes(true), 'Trusted bottom-button input');
    await until(() => doc.getText().includes('<br />') && proof.events.some(event => event.phase === 'confirm' && event.allowed), 'Independent native creation confirmation');
    const created = doc.getText(), stamp = /### ([^\n]+)/.exec(created)?.[1];
    assert.ok(stamp); assert.ok(created.endsWith('\n\n_legacy 🧪_\n')); assert.ok(created.includes('## Undated'));
    await nativeBrowserAction(port, '.scratch-pane .ProseMirror[contenteditable="true"] p', { mode: 'observe', expression: "if(el.textContent)throw Error('New body is not empty');return {focused:document.activeElement?.classList.contains('ProseMirror')};" });
    const typed = await nativeBrowserAction(port, '.scratch-pane .ProseMirror[contenteditable="true"] p', { click: true,
      expression: "globalThis.__creationInputs=[];window.addEventListener('input',event=>globalThis.__creationInputs.push(event.isTrusted),{once:true,capture:true});return true;",
      text: 'New body', afterInputExpression: 'return globalThis.__creationInputs;' });
    assert.ok(typed.includes(true), 'Trusted body input');
    await until(() => doc.getText().includes('New body') && !doc.getText().includes('<br />') && frames.filter(frame => frame.type === 'apply-ack').length >= 2, 'Independently confirmed body typing');
    const edited = doc.getText(); assert.ok(edited.includes(stamp));
    const key = async (redo = false) => nativeBrowserAction(port, '.scratch-pane .ProseMirror h1', { click: true, keys: [{ key: redo ? 'Z' : 'z', ctrl: true, ...(redo ? { shift: true } : {}) }] });
    await key(); await until(() => doc.getText() === created, 'Typing Undo restores exact empty entry');
    await key(); await until(() => doc.getText() === source, 'Creation Undo restores exact legacy bytes in one native event');
    await key(true); await until(() => doc.getText() === created, 'Creation Redo retains same timestamp');
    await key(true); await until(() => doc.getText() === edited, 'Typing Redo is separate');
    for (const key of ['Enter', ' ']) {
      const before = (doc.getText().match(/^### /gm) ?? []).length;
      await nativeBrowserAction(port, '.scratch-pane .scratch-new-entry:not(:disabled)', { mode: 'observe', expression: 'return true;' });
      await nativeBrowserAction(port, '.scratch-pane .scratch-new-entry', { expression: 'el.focus();return true;', keys: [{ key }] });
      await until(() => (doc.getText().match(/^### /gm) ?? []).length === before + 1, 'Native keyboard entry creation');
      await nativeBrowserAction(port, '.scratch-pane .scratch-new-entry:not(:disabled)', { mode: 'observe', expression: 'return true;' });
      assert.ok(doc.getText().includes(stamp));
    }
    assert.equal(await readFile(resolved.filePath, 'utf8'), source, 'No implicit disk Save'); assert.equal(doc.isDirty, true);
    assert.equal(warnings.length, 0, warnings.join('\n'));
    await writeFile(evidence, JSON.stringify({ passed: true, vscode: vscode.version, platform: process.platform,
      trustedBottomClick: true, keyboardCreation: true, lockedCreation: true, trustedTyping: true, independentSourceProof: true, exactCreationUndoRedo: true,
      separateTypingHistory: true, noImplicitSave: true, original: source, created, edited, stamp, proofLifecycle: proof.events, warnings }, null, 2));
  } catch (error) { await writeFile(evidence, JSON.stringify({ passed: false, error: String(error), stack: error instanceof Error ? error.stack : undefined, warnings, frames, proofLifecycle: proof.events }, null, 2)); throw error; }
  finally { panel?.dispose(); await host.dispose(); proof.dispose(); }
}
