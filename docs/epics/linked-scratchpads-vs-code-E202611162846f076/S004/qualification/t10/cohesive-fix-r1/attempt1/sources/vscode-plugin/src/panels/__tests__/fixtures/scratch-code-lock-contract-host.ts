/** Actual pane lock propagation, without source edits, selection repair or injected focus. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
import { createNativeBrowserObserver } from './scratch-native-observation.js';
export function activate() {}
export async function run() {
  const root = process.env['INSRC_NATIVE_FIXTURE_ROOT']!, port = Number(process.env['INSRC_NATIVE_DEBUG_PORT']);
  const source = '# Lock contract\n\nBefore code.\n\n```text\nalpha code\n```\n\nAfter code.\n';
  const store = createScratchStore({ root: join(root, 'scratches') });
  const host = registerScratchEditor({ api: vscode, extensionPath: process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!, store,
    recovery: new ScratchRecoveryStore(join(root, 'recovery')), preference: new ScratchLockPreference({ get: <T>() => true as T, update: async () => {} }), warn: () => {} });
  const rows: unknown[] = [], result: any = { passed: false, vscode: vscode.version, rows };
  const act = (selector: string, options: Parameters<typeof nativeBrowserAction>[2] = {}) => nativeBrowserAction(port, selector, { timeoutMs: 15000, ...options });
  const read = createNativeBrowserObserver(act);
  try {
    const note = await store.createScratch('Lock contract', source), file = await store.resolveScratch(note.id);
    await host.openDocument(note.id);
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(file.filePath));
    const version = doc.version;
    // Lazy initialization is visibility-driven; the real click also proves the surface exists.
    await act('.scratch-pane :is(.milkdown-code-block-placeholder,.cm-content)', { click: true });
    for (const [name, locked] of [['initially-locked', true], ['unlock-without-document-change', false], ['relock-without-document-change', true], ['second-unlock-without-document-change', false]] as const) {
      if (name !== 'initially-locked') await act(locked ? '[aria-label="Lock scratchpad"]' : '[aria-label="Edit scratchpad"]', { click: true });
      await read('.scratch-pane', `return new Promise((resolve,reject)=>{const end=performance.now()+5000;const check=()=>{if(el.dataset.locked===${JSON.stringify(String(locked))})return requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)));if(performance.now()>end)return reject(Error('Lock acknowledgement missing'));setTimeout(check,20);};check();});`);
      const probe = await read('.scratch-pane', 'return {locked:el.dataset.locked,active:document.activeElement?.className,views:globalThis.__scratchCodeFocusProbe?.()};');
      const mounted = probe.views?.[0]?.code?.[0];
      rows.push({ name, locked, probe, expected: { editable: !locked, codeReadonly: locked }, passed: !!mounted && probe.views.length === 1 && probe.views[0].editable === !locked && mounted.readonly === locked,
        sourceUnchanged: doc.getText() === source && doc.version === version && !doc.isDirty });
    }
    assert.equal(doc.getText(), source); assert.equal(doc.version, version); assert.equal(doc.isDirty, false); assert.equal(await readFile(file.filePath, 'utf8'), source);
    result.passed = rows.every((row: any) => row.passed && row.sourceUnchanged);
    result.source = source; result.documentVersion = version;
    assert.equal(result.passed, true, JSON.stringify(rows));
  } catch (error) { result.error = String(error); throw error; }
  finally { await writeFile(join(root, 'code-lock-contract.json'), JSON.stringify(result, null, 2)); await host.dispose(); }
}
