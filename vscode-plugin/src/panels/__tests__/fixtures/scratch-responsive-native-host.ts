import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { scratchProofProbe } from './scratch-proof-probe.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';

export function activate() {}
export async function run() {
  const root = process.env['INSRC_NATIVE_FIXTURE_ROOT']!, port = Number(process.env['INSRC_NATIVE_DEBUG_PORT']);
  const panels: vscode.WebviewPanel[] = [], warnings: string[] = [], proof = scratchProofProbe();
  const windowApi = new Proxy(vscode.window, { get(target, key) {
    if (key !== 'registerCustomEditorProvider') return Reflect.get(target, key, target);
    return (type: string, provider: vscode.CustomTextEditorProvider, options: Parameters<typeof vscode.window.registerCustomEditorProvider>[2]) => target.registerCustomEditorProvider(type, {
      resolveCustomTextEditor: async (doc, panel, token) => { panels.push(panel); await provider.resolveCustomTextEditor(doc, panel, token); },
    }, options);
  } });
  const api = new Proxy(vscode, { get(target, key) { return key === 'window' ? windowApi : Reflect.get(target, key, target); } });
  const store = createScratchStore({ root: join(root, 'scratches') });
  const host = registerScratchEditor({ api, extensionPath: process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!, store,
    preference: new ScratchLockPreference({ get: <T>() => false as T, update: async () => {} }),
    recovery: new ScratchRecoveryStore(join(root, 'recovery')), warn: message => warnings.push(message) });
  const source = '# Dirty\n\nEditable body.\n', observations: unknown[] = [];
  const until = async (predicate: () => boolean, label: string) => {
    const end = Date.now() + 20000;
    while (!predicate()) { assert.ok(Date.now() < end, label); await new Promise(resolve => setTimeout(resolve, 25)); }
  };
  const current = () => {
    const panel = panels.find(p => p.active); assert.ok(panel);
    const session = /data-pane-session="([^"]+)"/.exec(panel.webview.html)?.[1]; assert.ok(session);
    return `main[data-pane-session="${session}"]`;
  };
  const geometry = async (selector: string) => {
    const identity = await nativeBrowserAction(port, selector, { mode: 'observe', expression: 'return true;' });
    return (await nativeBrowserAction(port, selector, { mode: 'observe', contextFence: identity.contextFence,
      expression: 'const editor=el.querySelector(".ProseMirror"),h=editor.querySelector("h1"),p=editor.querySelector("p");return {viewport:innerWidth,heading:h.getBoundingClientRect().toJSON(),body:p.getBoundingClientRect().toJSON(),padding:getComputedStyle(editor).paddingInlineStart,editable:editor.getAttribute("contenteditable"),headingText:h.textContent};' })).value;
  };
  try {
    const note = await store.createScratch('Narrow native editing', source), resolved = await store.resolveScratch(note.id), uri = vscode.Uri.file(resolved.filePath);
    await host.openDocument(note.id);
    const doc = await vscode.workspace.openTextDocument(uri), wideSelector = current();
    const wide = await geometry(wideSelector); observations.push(wide);
    assert.ok(wide.viewport > 600); assert.equal(wide.padding, '120px'); assert.ok(wide.heading.width >= 120);
    await nativeBrowserAction(port, `${wideSelector} .ProseMirror p`, { click: true, screenshot: join(root, 'wide.png') });
    for (let i = 0; i < 3; i++) await vscode.commands.executeCommand('vscode.openWith', uri, 'insrc.scratchpad.editor', { viewColumn: vscode.ViewColumn.Beside });
    await host.openDocument(note.id);
    await vscode.commands.executeCommand('workbench.action.evenEditorWidths');
    const narrowSelector = current(), narrow = await geometry(narrowSelector); observations.push(narrow);
    assert.ok(narrow.viewport <= 320, JSON.stringify(narrow));
    assert.ok(narrow.heading.width >= 120 && narrow.body.width >= 120, JSON.stringify(narrow));
    assert.ok(narrow.heading.left >= 0 && narrow.heading.right <= narrow.viewport, JSON.stringify(narrow));
    assert.equal(narrow.headingText, 'Dirty'); assert.equal(narrow.editable, 'true');
    const input = await nativeBrowserAction(port, `${narrowSelector} .ProseMirror p`, { click: true,
      expression: 'globalThis.__responsiveTrusted=[];el.closest(".ProseMirror").addEventListener("input",event=>globalThis.__responsiveTrusted.push(event.isTrusted),{capture:true,once:true});return true;',
      keys: [{ key: 'End' }], text: 'x', screenshot: join(root, 'narrow.png'), afterInputExpression: 'return globalThis.__responsiveTrusted;' });
    assert.deepEqual(input, [true]);
    await until(() => doc.getText().includes('Editable body.x') && proof.events.some(event => event.phase === 'confirm' && event.allowed), 'Narrow trusted edit independently confirmed');
    const edited = doc.getText();
    await nativeBrowserAction(port, `${narrowSelector} .ProseMirror p`, { keys: [{ key: 'z', ctrl: true }] });
    await until(() => doc.getText() === source, 'Narrow native exact Undo');
    await nativeBrowserAction(port, `${narrowSelector} .ProseMirror p`, { keys: [{ key: 'Z', ctrl: true, shift: true }] });
    await until(() => doc.getText() === edited, 'Narrow native exact Redo');
    const beforeFindVersion = doc.version;
    await nativeBrowserAction(port, `${narrowSelector} [aria-label="Find in note"]`, { click: true });
    await nativeBrowserAction(port, `${narrowSelector} .scratch-find-bar input`, { text: 'Editable' });
    const findIdentity = await nativeBrowserAction(port, narrowSelector, { mode: 'observe', expression: 'return true;' });
    let find: any;
    const findDeadline = Date.now() + 15000;
    do {
      find = (await nativeBrowserAction(port, narrowSelector, { mode: 'observe', contextFence: findIdentity.contextFence,
        expression: 'const input=el.querySelector(".scratch-find-bar input"),marker=el.querySelector(".scratch-find-prose.scratch-find-current"),r=marker?.getBoundingClientRect();return {count:el.querySelector(".scratch-find-status")?.textContent,focused:document.activeElement===input,from:input?.selectionStart,to:input?.selectionEnd,visible:!!r&&r.width>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight};' })).value;
      if (find.count === '1 of 1' && find.visible) break;
      assert.ok(Date.now() < findDeadline, JSON.stringify(find)); await new Promise(resolve => setTimeout(resolve, 25));
    } while (true);
    assert.equal(find.focused, true); assert.equal(find.from, 8); assert.equal(find.to, 8);
    assert.equal(doc.version, beforeFindVersion); assert.equal(doc.getText(), edited);
    assert.equal(await readFile(resolved.filePath, 'utf8'), source); assert.equal(doc.isDirty, true); assert.equal(warnings.length, 0);
    await writeFile(join(root, 'responsive.json'), JSON.stringify({ passed: true, vscode: vscode.version, observations, trustedTyping: true, independentProof: true, exactUndoRedo: true, narrowFind: find, noImplicitSave: true, source, edited, proof: proof.events }, null, 2));
  } catch (error) {
    await writeFile(join(root, 'responsive.json'), JSON.stringify({ passed: false, error: String(error), stack: error instanceof Error ? error.stack : undefined, observations, warnings }, null, 2)); throw error;
  } finally { for (const panel of panels) panel.dispose(); await host.dispose(); proof.dispose(); }
}
