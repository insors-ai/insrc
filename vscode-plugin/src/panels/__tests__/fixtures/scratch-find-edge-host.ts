import { createNativeBrowserObserver } from './scratch-native-observation.js';
/** Separate trusted edge fixture; original authoring and timing inputs stay intact. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
export function activate() {}
export async function run() {
  const root = process.env['INSRC_NATIVE_FIXTURE_ROOT']!, port = Number(process.env['INSRC_NATIVE_DEBUG_PORT']);
  const extensionPath = process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!;
  const store = createScratchStore({ root: join(root, 'scratches') });
  const host = registerScratchEditor({ api: vscode, extensionPath, store, recovery: new ScratchRecoveryStore(join(root, 'recovery')),
    preference: new ScratchLockPreference({ get: <T>() => true as T, update: async () => {} }), warn: () => {} });
  const source = '# Find edges\n\nalpha alpha alpha\n\n' + Array.from({ length: 40 }, (_, i) => `Source padding ${i}.`).join('\n\n') + '\n\n```text\nalpha code\n```\n';
  const result: any = { passed: false, vscode: vscode.version, privateDisplay: process.env['INSRC_NATIVE_PRIVATE_DISPLAY'] === '1', shortcuts: [] };
  const act = (selector: string, options: Parameters<typeof nativeBrowserAction>[2] = {}) => nativeBrowserAction(port, selector, { timeoutMs: 15000, ...options });
  const observe=createNativeBrowserObserver(act);
  const read = observe;
  const until = async (check: () => Promise<boolean>): Promise<void> => { const end = Date.now() + 15000; while (!await check()) { assert.ok(Date.now() < end, 'Native Find edge deadline'); await new Promise(resolve => setTimeout(resolve, 30)); } };
  const query = '.scratch-find-bar input';
  const state = () => read('.scratch-pane', `return {count:el.querySelector('.scratch-find-status').textContent,phase:el.querySelector('.scratch-find-bar').dataset.phase,disabled:el.querySelector('[aria-label="Next match (Enter)"]').disabled,scroll:el.querySelector('.scratch-content').scrollTop,cmScroll:el.querySelector('.cm-scroller')?.scrollTop};`);
  try {
    const note = await store.createScratch('Find edges', source), resolved = await store.resolveScratch(note.id);
    await host.openDocument(note.id);
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(resolved.filePath)), version = document.version;
    await act('.scratch-find-bar input:not(:disabled)', { click: true });
    await act(query, { keys: [{ key: 'a', ctrl: true }], text: 'alpha' });
    await until(async () => (await state()).count === '1 of 4');
    await observe('.scratch-pane', `const events=[];globalThis.__findEdges={events};for(const type of ['keydown','compositionstart','compositionend','pointerdown','wheel','click'])document.addEventListener(type,e=>{const row={type,key:e.key,composing:e.isComposing,trusted:e.isTrusted,prevented:false,target:(e.target?.closest?.('button')??e.target)?.getAttribute?.('aria-label'),disabled:(e.target?.closest?.('button')??e.target)?.disabled};events.push(row);setTimeout(()=>row.prevented=e.defaultPrevented,0);},true);return true;`);
    await act(query, { keys: [{ key: 'a', ctrl: true }], imeText: 'alpha' });
    const before = await state(); assert.equal(before.disabled, true);
    await act('[aria-label="Next match (Enter)"]', { click: true });
    const afterPointer = await state(); assert.equal(afterPointer.count, before.count, 'Pointer on a composing/disabled control cannot navigate');
    // Chromium may commit composition when a disabled control is clicked.
    // Start a fresh real composition to test keyboard ownership independently.
    await act(query, { click: true, keys: [{ key: 'a', ctrl: true }], imeText: 'alpha' });
    await act(query, { keys: [{ key: 'Enter' }, { key: 'Escape' }] });
    const composing = await state(); assert.equal(composing.count, before.count); assert.equal(composing.disabled, true); assert.notEqual(composing.phase, 'closed');
    await act(query, { text: 'alpha' }); await until(async () => !(await state()).disabled);
    result.composition = { before, afterPointer, composing, committed: await state(), method: 'Trusted Chromium composition and pointer/key input; disabled-button click may commit composition, keyboard tested in fresh composition; no OS IME engine claim' };
    await act('[aria-label="Next match (Enter)"]', { click: true }); await until(async () => (await state()).count === '2 of 4');
    await act('[aria-label="Previous match (Shift+Enter)"]', { click: true }); await until(async () => (await state()).count === '1 of 4');
    result.pointerAfterCommit = true;
    for (let i = 0; i < 3; i++) await act(query, { keys: [{ key: 'Enter' }] });
    await until(async () => !!await read('.cm-content', 'return !!el.querySelector(".scratch-find-current");'));
    const beforeScroll = await read('.scratch-pane', "return el.querySelector('.scratch-content').scrollTop;"); assert.ok(beforeScroll > 100);
    result.cancelledReveal = { beforeScroll };
    // CodeMirror contains wheel overscroll; use visible ordinary note text
    // when asserting movement of the outer document rather than CM's scroller.
    await act('.ProseMirror > p:last-of-type', { wheel: { deltaY: -240 } });
    result.cancelledReveal.afterWheel = await read('.scratch-pane', "return el.querySelector('.scratch-content').scrollTop;");
    // Some native hosts contain wheel overscroll. Also exercise an actual
    // source scroll key and assert its visible position survives readonly paint.
    await act('.ProseMirror > p:last-of-type', { click: true, afterInputExpression: 'return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))));' });
    await act('.ProseMirror', { keys: [{ key: 'PageUp' }] });
    let userScroll = -1, settled = 0;
    await until(async () => {
      const position = await read('.scratch-pane', "return el.querySelector('.scratch-content').scrollTop;");
      settled = Math.abs(position - userScroll) <= 1 ? settled + 1 : 0; userScroll = position;
      return position < beforeScroll - 50 && settled >= 3;
    });
    result.cancelledReveal.userScroll = userScroll;
    await act('.scratch-lock-toggle', { click: true });
    await until(async () => await read('.ProseMirror', 'return el.getAttribute("contenteditable");') === 'true');
    const afterUnlock = await read('.scratch-pane', "return el.querySelector('.scratch-content').scrollTop;"); result.cancelledReveal.afterUnlock = afterUnlock; assert.ok(Math.abs(afterUnlock - userScroll) <= 2, 'Readonly repaint cannot replay a consumed/cancelled reveal');
    await act('[aria-label="Lock scratchpad"]', { click: true });
    await until(async () => await read('.ProseMirror', 'return el.getAttribute("contenteditable");') === 'false');
    const afterLock = await read('.scratch-pane', "return el.querySelector('.scratch-content').scrollTop;"); assert.ok(Math.abs(afterLock - userScroll) <= 2);
    Object.assign(result.cancelledReveal, { userScroll, afterUnlock, afterLock });
    await read('.monaco-workbench',"globalThis.__nativeSearchFocus=[];document.addEventListener('focusin',event=>globalThis.__nativeSearchFocus.push({at:performance.now(),target:event.target?.outerHTML?.slice(0,240),trusted:event.isTrusted}),true);return true;");
    await read('.scratch-pane',"globalThis.__nativeRendererFocus=[];document.addEventListener('focusin',event=>globalThis.__nativeRendererFocus.push({at:performance.now(),target:event.target?.outerHTML?.slice(0,240),stack:new Error().stack}),true);return true;");
    for (const locked of [true, false]) {
      if (!locked) await act('.scratch-lock-toggle', { click: true });
      for (const timing of (process.env['INSRC_NATIVE_RAPID_SEARCH']==='1'?['rapid','settled']:['settled'])) for (const selector of ['.ProseMirror p', '.cm-content', query]) {
        const shortcut: any = { locked, selector, timing }; result.shortcuts.push(shortcut);
        shortcut.origin = await act(selector, { click: true, afterInputExpression: `return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({focused:(el.matches('.ProseMirror p')?el.closest('.ProseMirror'):el)===document.activeElement||el.contains(document.activeElement),active:document.activeElement?.outerHTML.slice(0,240)}))));` });
        assert.equal(shortcut.origin.focused, true, 'Confirm actual originating editor focus before the trusted shortcut');
        // VS Code's native webview focus relay polls at 250ms. An inner
        // focused element alone is not a settled originating native context.
        // Observe both documents continuously across that relay interval;
        // never focus either document from this precondition/read path.
        if(timing==='settled'){
        let stableSince=0;
        await until(async()=>{
          const inner=await read(selector,"return {focused:(el.matches('.ProseMirror p')?el.closest('.ProseMirror'):el)===document.activeElement||el.contains(document.activeElement),documentFocus:document.hasFocus()};");
          const outer=await read('.monaco-workbench',"return {webview:document.activeElement?.matches('iframe.webview')===true,documentFocus:document.hasFocus()};");
          if(!inner.focused||!inner.documentFocus||!outer.webview||!outer.documentFocus){stableSince=0;return false;}
          stableSince ||= performance.now();shortcut.originReady={inner,outer,stableMs:performance.now()-stableSince};return shortcut.originReady.stableMs>=300;
        });
        }
        await act(selector, { keys: [{ key: 'F', ctrl: true, shift: true }] });
        let searchFocusedSince=0;
        await until(async () => {
          shortcut.search = await read('.search-view', 'return {visible:el.getBoundingClientRect().width>0,focused:el.contains(document.activeElement),active:document.activeElement?.outerHTML.slice(0,240)};');
          if(!shortcut.search.visible||!shortcut.search.focused){searchFocusedSince=0;return false;}
          searchFocusedSince ||= performance.now();shortcut.search.stableMs=performance.now()-searchFocusedSince;
          // Correctness observation only: keep Search open beyond the native focus relay.
          // No focus mutation, performance-input delay or first-focused-frame success.
          return shortcut.search.stableMs>=500;
        });
        await vscode.commands.executeCommand('workbench.action.closeSidebar');
        await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
        // Commands resolve before every workbench focus/layout callback has
        // settled. Confirm the previous Search is closed, then cross a real
        // layout boundary before delivering a new originating click/shortcut.
        await until(async()=>await read('.monaco-workbench',"const search=el.querySelector('.search-view');return !search||search.getBoundingClientRect().width===0;")===true);
        shortcut.afterClose=await read('.monaco-workbench',"return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({active:document.activeElement?.outerHTML.slice(0,240),focusEvents:globalThis.__nativeSearchFocus.slice(-12)}))));");
      }
    }
    assert.equal(document.getText(), source); assert.equal(document.version, version); assert.equal(document.isDirty, false);
    assert.equal(await readFile(resolved.filePath, 'utf8'), source);
    result.rendererFocus=await read('.scratch-pane','return globalThis.__nativeRendererFocus;');
    if(process.env['INSRC_NATIVE_CODE_FOCUS_TESTS']==='1')result.focusCandidate=await read('.scratch-pane','return globalThis.__scratchCodeFocusAudit;');
    result.events = await read('.scratch-pane', 'return globalThis.__findEdges.events;');
    assert.ok(result.events.some((event: any) => event.type === 'compositionstart' && event.trusted));
    // VS Code's preload may synthesize the ending event after actual protocol
    // commit. Retain its trust flag honestly, as in the original native probe.
    assert.ok(result.events.some((event: any) => event.type === 'compositionend'));
    assert.ok(result.events.some((event: any) => event.type === 'pointerdown' && event.target === 'Next match (Enter)' && event.trusted && event.disabled && event.prevented));
    assert.ok(result.events.some((event: any) => event.type === 'wheel' && event.trusted));
    result.sourceSha256 = createHash('sha256').update(source).digest('hex'); result.passed = true;
  } catch (error) { if(process.env['INSRC_NATIVE_CODE_FOCUS_TESTS']==='1')result.focusCandidate=await read('.scratch-pane','return globalThis.__scratchCodeFocusAudit;').catch(()=>undefined); result.error = String(error); result.stack = error instanceof Error ? error.stack : undefined; result.probe = await state().catch(() => undefined); result.workbenchFocus=await read('.monaco-workbench','return globalThis.__nativeSearchFocus;').catch(()=>undefined);result.rendererFocus=await read('.scratch-pane','return globalThis.__nativeRendererFocus;').catch(()=>undefined); result.events = await read('.scratch-pane', 'return globalThis.__findEdges?.events;').catch(() => undefined); throw error; }
  finally { await writeFile(join(root, 'find-edges.json'), JSON.stringify(result, null, 2)); await host.dispose(); }
}
