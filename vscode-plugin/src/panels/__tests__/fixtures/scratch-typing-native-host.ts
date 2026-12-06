import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
import { nativeTypingSource, NATIVE_TYPING_BYTES } from './scratch-typing-native-corpus.js';
import { scratchProofProbe } from './scratch-proof-probe.js';
import { activateNativeFind } from './scratch-native-find-controls.js';

export function activate() {}
export async function run() {
  const root = process.env['INSRC_NATIVE_FIXTURE_ROOT']!, role = process.env['INSRC_NATIVE_ROLE']!, port = Number(process.env['INSRC_NATIVE_DEBUG_PORT']);
  assert.ok(['rich', 'dense', 'ui', 'empty-list'].includes(role)); assert.equal(process.env['INSRC_NATIVE_PRIVATE_DISPLAY'], '1');
  const corpus = role === 'ui' || role === 'empty-list' ? undefined : await nativeTypingSource(role as 'rich' | 'dense');
  const source = corpus?.source ?? (role==='empty-list'?'# Native UI\n\n## 2026-12-06\n\n### 2026-12-06T10:00:00.000+05:30\n\n':'# Native UI\n\n')+'Selectable body.\n\n```typescript\nconst value = 1;\n```\n';
  const store = createScratchStore({ root: join(root, role, 'scratches') }), recovery = new ScratchRecoveryStore(join(root, role, 'recovery'));
  const proof = scratchProofProbe(() => performance.now()), warnings: string[] = [], selections: string[] = [], timings: unknown[] = [];
  let stored = false;
  const workspace = new Proxy(vscode.workspace, { get(target, key) {
    if (key === 'applyEdit') return async (...args: Parameters<typeof target.applyEdit>) => { const start = performance.now(); try { return await target.applyEdit(...args); } finally { timings.push({ kind: 'native-apply', start, elapsedMs: performance.now() - start }); } };
    return Reflect.get(target, key, target);
  } });
  let chooseJournalCopy: (()=>void)|undefined;
  const windowApi=new Proxy(vscode.window,{get(target,key){
    if(key==='showWarningMessage'&&role==='empty-list')return (message:string,...items:string[])=>message.startsWith('Pending scratchpad edits are available.')?new Promise<string>(resolve=>{chooseJournalCopy=()=>resolve('Open recovery copy');}):target.showWarningMessage(message,...items);
    return Reflect.get(target,key,target);
  }});
  const api = new Proxy(vscode, { get(target, key) { return key === 'workspace' ? workspace : key==='window'?windowApi:Reflect.get(target, key, target); } });
  const host = registerScratchEditor({ api, extensionPath: process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!, store, recovery,
    preference: new ScratchLockPreference({ get: <T>() => stored as T, update: async (_key, value) => { stored = value as boolean; } }),
    warn: message => warnings.push(message), sendSelection: async (text, assertCurrent) => { assertCurrent(); selections.push(text); } });
  const selector = '.scratch-pane .ProseMirror';
  const observe = async (target: string, expression: string) => (await nativeBrowserAction(port, target, { mode: 'observe', timeoutMs: 90000, expression })).value;
  const act = (target: string, options: Parameters<typeof nativeBrowserAction>[2]) => nativeBrowserAction(port, target, { timeoutMs: 90000, ...options });
  const until = async (check: () => boolean | Promise<boolean>, label: string, ms = 90000) => {
    const end = Date.now() + ms; while (!await check()) { assert.ok(Date.now() < end, label); await new Promise(r => setTimeout(r, 20)); }
  };
  let currentRecord:any,expectedEmpty:string|undefined;
  let document: vscode.TextDocument | undefined, result: Record<string, any> = { passed: false, role, vscode: vscode.version, privateDisplay: true, corpus: corpus && { ...corpus, source: undefined }, warnings, proof: proof.events, timings, selections }, failure: unknown;
  try {
    await writeFile(join(root, `${role}-original.md`), source);
    const note = await store.createScratch(`Native typing ${role}`, source), path = await store.resolveScratch(note.id), uri = vscode.Uri.file(path.filePath);
    const opening = performance.now(); await host.openDocument(note.id); result['openMs'] = performance.now() - opening;
    document = await vscode.workspace.openTextDocument(uri); assert.equal(document.getText(), source); assert.equal(document.isDirty, false);
    if ((await vscode.commands.getCommands(true)).includes('notifications.clearAll')) await vscode.commands.executeCommand('notifications.clearAll');
    result['positive'] = await act(selector, { expression: 'return globalThis.__scratchNativeTypingTrace.install();' });
    assert.equal(result['positive'].passed, true); assert.equal(document.getText(), source, 'Counter controls never edit the source');
    if(role==='empty-list'){
      const settled=()=>observe(selector,'const s=globalThis.__scratchNativeTypingTrace.inspect().state;return !s.failed&&!s.pending&&!s.epochChanging;');
      const snapshot=async(expected:string)=>{
        assert.equal(document!.getText(),expected,'Complete expected native source');
        const value=await observe(selector,`return globalThis.__scratchNativeTypingTrace.pane.crepe.editor.action(ctx=>{const doc=ctx.get('editorView').state.doc,expected=ctx.get('parser')(${JSON.stringify(expected)}),intent=globalThis.__scratchNativeTypingFunctions.intent;return {model:doc.toJSON(),expectedModel:expected.toJSON(),serialized:ctx.get('serializer')(doc),sameIntent:intent(doc,doc.type.schema)===intent(expected,doc.type.schema)};});`);
        assert.equal(value.sameIntent,true,'Complete expected model structure/text/marks/meaningful attributes');assert.equal(value.serialized,expected);
        return {source:expected,...value};
      };
      await observe(selector,`globalThis.emptyListInputs=[];for(const type of ['keydown','beforeinput'])el.addEventListener(type,e=>globalThis.emptyListInputs.push({type,key:e.key,data:e.data,trusted:e.isTrusted,at:performance.now()}),true);return true;`);
      proof.hold();
      await act('.ProseMirror > p',{click:true,keys:[{key:'End'},{key:'Enter'}]});
      await act(selector,{text:'-',afterTextKeys:[{key:' '}]});
      const capturedSequence=await observe(selector,'return globalThis.__scratchNativeTypingTrace.inspect().state.sequence;');
      await until(()=>proof.events.some(e=>e.phase==='result'&&e.allowed&&(e.identity as any)?.draftSeq===capturedSequence),'Real native proof result held after durable capture');
      const captured=await recovery.listJournals(uri.toString());
      currentRecord=captured.records.find(r=>r.durableThroughSeq===capturedSequence&&r.frames.length>0);assert.ok(currentRecord,'Actual coherent3 durable input prefix captured before application');
      proof.release();
      await until(async()=>document!.getText().includes('* <br />')&&await observe(selector,'const s=globalThis.__scratchNativeTypingTrace.inspect().state;return !s.failed&&!s.pending&&!s.epochChanging;'),'Exact empty bullet reaches native proof/application');
      const observed=await observe(selector,'return {inputs:globalThis.emptyListInputs,trace:globalThis.__scratchNativeTypingTrace.inspect()};');
      assert.ok(observed.inputs.some((e:any)=>e.type==='keydown'&&e.key==='Enter'&&e.trusted));
      assert.ok(observed.inputs.some((e:any)=>e.type==='keydown'&&e.key===' '&&e.trusted));
      assert.ok(observed.inputs.some((e:any)=>e.type==='beforeinput'&&e.data==='-'&&e.trusted));
      assert.ok(observed.inputs.every((e:any)=>e.trusted));
      const lastInput=Math.max(...observed.inputs.map((e:any)=>e.at));
      const firstCompile=observed.trace.messages.find((m:any)=>m.type==='compile'&&m.at>=lastInput);
      assert.ok(firstCompile&&firstCompile.at-lastInput>=2000,'Compilation follows actual two-second typing silence');
      assert.deepEqual(observed.trace.calls.filter((c:any)=>c.at>=lastInput&&c.at<firstCompile.at&&['parse','serialize','intent','hash','document-json','proof'].includes(c.kind)),[],'No full main-thread work in the typing gap');
      assert.ok(proof.events.some(e=>e.phase==='confirm'&&e.allowed));
      assert.equal(await readFile(path.filePath,'utf8'),source,'Idle compilation never implicitly saves');
      expectedEmpty=source.replace('Selectable body.\n\n','Selectable body.\n\n* <br />\n\n');
      const snapshots=[await snapshot(expectedEmpty)];
      result['emptyList']={trusted:true,idleMs:firstCompile.at-lastInput,source:document.getText(),observed,snapshots,currentRecord};
      await act(selector,{text:'item'});
      const continued=expectedEmpty.replace('* <br />','* item');
      await until(()=>document!.getText()===continued,'Exact continuation of original bullet');
      await until(settled,'Bullet continuation settles');snapshots.push(await snapshot(continued));
      await act(selector,{keys:[{key:'Enter'},{key:'Enter'}],text:'After list'});
      const exited=continued.replace('\n\n```typescript','\n\nAfter list\n\n```typescript');
      await until(()=>document!.getText()===exited,'Exact list exit to a separate paragraph');
      await until(settled,'List exit settles');snapshots.push(await snapshot(exited));
      await act('.ProseMirror > p',{click:true,keys:[{key:'End'},{key:'s',ctrl:true}]});await until(()=>!document!.isDirty,'Save complete list-edit golden');
      assert.equal(await readFile(path.filePath,'utf8'),exited);
      await act('.ProseMirror > p',{click:true,keys:[{key:'End'}],text:' history-check'});
      const changed=exited.replace('Selectable body.','Selectable body. history-check');
      await until(()=>document!.getText()===changed,'One exact additional native history edit');await until(settled,'History edit acknowledged');
      await act(selector,{keys:[{key:'z',ctrl:true}]});await until(()=>document!.getText()===exited,'Exact native Undo restores entire list/date golden');await until(settled,'Exact Undo model acknowledged');
      snapshots.push(await snapshot(exited));
      await act(selector,{keys:[{key:'Z',ctrl:true,shift:true}]});await until(()=>document!.getText()===changed,'Exact native Redo restores entire intended edit');await until(settled,'Exact Redo model acknowledged');snapshots.push(await snapshot(changed));
      result['emptyList'].exactHistory={before:exited,after:changed,undo:exited,redo:changed};
      const find=await activateNativeFind(port,'After list');assert.equal(find.phase,'ready');assert.equal(find.count,'1 of 1');assert.equal(document.getText(),changed);
      await act('.scratch-find-bar input',{keys:[{key:'a',ctrl:true},{key:'Backspace'}]});await until(async()=>await observe('.scratch-find-bar input','return el.value;')==='','Find cleared');
      const labels=await observe(selector,'return [...el.querySelectorAll(".scratch-date-label")].map(e=>e.textContent);');assert.ok(labels.some((s:string)=>s.includes('December')&&s.includes('2026')));
      await act('.ProseMirror > h1',{click:true});
      await act('.scratch-day-toggle',{click:true});await until(async()=>await observe('.scratch-day-toggle','return el.getAttribute("aria-expanded");')==='false','Dated group collapses');assert.equal(document.getText(),changed);
      await act('.scratch-day-toggle',{click:true});await until(async()=>await observe('.scratch-day-toggle','return el.getAttribute("aria-expanded");')==='true','Dated group expands');
      assert.equal(document.getText(),changed);assert.ok(changed.includes('### 2026-12-06T10:00:00.000+05:30'));
      result['emptyList'].findAndDate={find,labels,collapseExpand:true,sourceUnchanged:true};
      assert.equal(selections.length,0,'No implicit Send during list/history/Find/date actions');
      result['emptyList'].continueAndExit=true;
    }
    if (corpus) {
      await observe(selector, 'globalThis.__scratchNativeTypingTrace.collect=true;return true;');
      for (let id = 1; id <= 20; id++) {
        await until(async () => { const state = await observe(selector, 'return globalThis.__scratchNativeTypingTrace.inspect().state;'); return !state.epochChanging && !state.pending && !state.failed; }, 'Native epoch accepts the next edit');
        await act(selector, { expression: `el.focus();const node=document.createTreeWalker(el.querySelector('p'),NodeFilter.SHOW_TEXT).nextNode();const r=document.createRange();r.setStart(node,0);r.setEnd(node,1);getSelection().removeAllRanges();getSelection().addRange(r);return true;`, text: id % 2 ? 'x' : 'y', profilePath: join(root, `${role}-input-${id}.cpuprofile`),
          afterInputExpression: 'return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))));' });
        await until(async () => { const sample = (await observe(selector, 'return globalThis.__scratchNativeTypingTrace.inspect();')).samples[id - 1]; return Number.isFinite(sample?.ackMs) && Number.isFinite(sample?.renderMs); }, 'Exact native acknowledgement for edit ' + id);
        assert.equal(Buffer.byteLength(document.getText()), NATIVE_TYPING_BYTES);
        const body = source.indexOf('Editable body'); assert.equal(document.getText().slice(body, body + 1), id % 2 ? 'x' : 'y');
      }
      const trace = await observe(selector, 'globalThis.__scratchNativeTypingTrace.collect=false;return globalThis.__scratchNativeTypingTrace.inspect();');
      assert.equal(trace.samples.length, 20);
      for (const sample of trace.samples) {
        assert.ok(sample.trusted && sample.focused && sample.visibility === 'visible');
        assert.ok(Number.isFinite(sample.receiptMs) && sample.receiptMs < sample.compileMs && sample.compileMs >= 2000);
        assert.deepEqual(trace.calls.filter((call: any) => call.at >= sample.started && call.at < sample.started + sample.compileMs && ['parse', 'serialize', 'intent', 'hash', 'document-json', 'proof'].includes(call.kind)), [], 'No full main-thread procedure/proof before the actual two-second idle compilation');
        assert.deepEqual(trace.calls.filter((call: any) => call.at >= sample.started && call.at < sample.started + sample.compileMs && call.kind === 'crypto-digest' && call.bytes >= NATIVE_TYPING_BYTES), [], 'No alternate full-source WebCrypto digest on the input path');
      }
      assert.equal(trace.messages.filter((message: any) => message.type === 'compile').length, 20);
      assert.ok(trace.messages.filter((message: any) => message.type === 'validate').length >= 20);
      const render = trace.samples.map((s: any) => s.renderMs).sort((a: number, b: number) => a - b), processing = trace.samples.map((s: any) => s.ackMs - s.compileMs).sort((a: number, b: number) => a - b);
      const medianRenderMs = (render[9] + render[10]) / 2;
      result = { ...result, trace, medianRenderMs, p95ProcessingMs: processing[18], renderBoundMs: 150, deliberateIdleMs: 2000, bytes: Buffer.byteLength(source) };
      assert.equal(await readFile(path.filePath, 'utf8'), source, 'Typing does not implicitly save the file');
      await act(selector, { keys: [{ key: 's', ctrl: true }] }); await until(() => !document!.isDirty, 'Explicit native Save');
      assert.equal(await readFile(path.filePath, 'utf8'), document.getText());
      assert.ok(medianRenderMs <= 150, `Original render bound exceeded: ${medianRenderMs}ms`);
    } else {
      const cursor = async () => {
        let value: any;
        await until(async () => {
          value = await observe(selector, `const port=el.closest('.scratch-content').getBoundingClientRect(),range=getSelection()?.rangeCount?getSelection().getRangeAt(0).getBoundingClientRect():null;
            const visible=[...document.querySelectorAll('.prosemirror-virtual-cursor,.cm-cursor')].filter(c=>{const s=getComputedStyle(c),r=c.getBoundingClientRect();return c.checkVisibility({checkVisibilityCSS:true})&&Number(s.opacity)>0&&r.width>0&&r.height>0;});
            const token=getComputedStyle(el).getPropertyValue('--vscode-editorCursor-foreground').trim()||getComputedStyle(el).color,p=document.createElement('span');p.style.color=token;
            return {rects:visible.map(c=>c.getBoundingClientRect().toJSON()),colors:visible.map(c=>getComputedStyle(c).borderLeftColor),expected:p.style.color,native:getComputedStyle(document.activeElement).caretColor,port:port.toJSON(),range:range?.toJSON()};`);
          // CodeMirror measures its cursor in a later animation frame. Observe
          // that real paint, rather than comparing its previous-frame cursor
          // to the already-updated DOM selection immediately after input.
          const rect = value.rects[0];
          return value.rects.length === 1 && value.range && Math.abs(rect.left - value.range.left) <= 3 && Math.abs(rect.top - value.range.top) <= 3;
        }, 'One blink-visible native cursor at the current insertion point', 3000);
        result['lastCursor'] = value;
        assert.deepEqual(value.colors, [value.expected]); assert.equal(value.native, 'rgba(0, 0, 0, 0)');
        const rect = value.rects[0]; assert.ok(rect.top >= value.port.top - 1 && rect.bottom <= value.port.bottom + 1);
        assert.ok(Math.abs(rect.left - value.range.left) <= 3 && Math.abs(rect.top - value.range.top) <= 3);
        return value;
      };
      const carets: unknown[] = []; result['carets'] = carets;
      for (const target of ['.ProseMirror > p', '.cm-content']) {
        result['uiStep'] = target + ': ordinary typing';
        await act(target, { click: true, keys: [{ key: 'End' }], text: 'x' }); carets.push(await cursor());
        result['uiStep'] = target + ': composition';
        await act(target, { imeText: '文' }); carets.push(await cursor());
        result['uiStep'] = target + ': composition commit';
        await act(target, { text: '文' }); carets.push(await cursor());
      }
      await until(() => document!.getText().includes('文') && document!.getText().split('文').length === 3, 'Both native IME commits reach source');
      const geometry = 'const r=el.querySelector(".scratch-message-rail").getBoundingClientRect(),p=el.querySelector(".scratch-content"),h=el.querySelector("h1").getBoundingClientRect();return {height:r.height,bottom:r.bottom,root:el.getBoundingClientRect().bottom,title:h.toJSON(),scroll:p.scrollTop};';
      const before = await observe('.scratch-pane', geometry);
      await observe(selector, `globalThis.__scratchNativeTypingTrace.pane.actionError('Long native diagnostic. '.repeat(300));return true;`);
      const after = await observe('.scratch-pane', geometry); assert.deepEqual(after, before); assert.equal(after.height, 48); assert.equal(after.bottom, after.root);
      await act('.scratch-message-rail', { click: true, keys: [{ key: 'PageDown' }] });
      await until(async () => await observe('.scratch-message-rail', 'return el.scrollTop>0&&document.activeElement===el;'), 'Long native footer is keyboard scrollable');
      await act('.ProseMirror > p', { click: true, keys: [{ key: 's', ctrl: true }] }); await until(() => !document!.isDirty, 'Native UI Save');
      const saved = document.getText(); await act(selector, { keys: [{ key: 'z', ctrl: true }] }); await until(() => document!.getText() !== saved, 'Native document Undo');
      await act(selector, { keys: [{ key: 'Z', ctrl: true, shift: true }] }); await until(() => document!.getText() === saved, 'Native document Redo');
      await until(async () => { const state = await observe(selector, 'return globalThis.__scratchNativeTypingTrace.inspect().state;'); return !state.epochChanging && !state.pending && !state.failed; }, 'Renderer acknowledges native Redo before a new selection');
      result['uiStep'] = 'native keyboard selection and explicit Send';
      await act('.ProseMirror > p', { click: true, keys: [{ key: 'Home' }, ...Array.from({ length: 3 }, () => ({ key: 'ArrowRight', shift: true }))] });
      await until(async () => await observe(selector, 'return getSelection().toString();') === 'Sel', 'Exact native keyboard selection');
      result['sendSelection'] = await observe(selector, 'return {text:getSelection().toString(),phase:globalThis.__scratchNativeTypingTrace.inspect().state};');
      await act('.scratch-selection-send', { click: true }); await until(() => selections.length === 1, 'Explicit native Send'); assert.deepEqual(selections, ['Sel']);
      await act('.scratch-lock-toggle', { click: true }); await until(async () => stored === true && await observe('.scratch-lock-toggle', 'return el.title==="Unlock scratchpad"&&el.getAttribute("aria-busy")==="false";'), 'Native lock acknowledgement');
      assert.equal(await observe(selector, 'return el.getAttribute("contenteditable");'), 'false');
      // CodeMirror readOnly deliberately preserves focus/selection and its
      // contenteditable surface. Qualify refusal of real input, not an
      // incorrect DOM-attribute assumption about its public readOnly facet.
      const lockedSource = document.getText(), lockedVersion = document.version, lockedCode = await observe('.cm-content', 'return el.textContent;');
      await act('.cm-content', { click: true, inputGuard: 'focus', text: 'FORBIDDEN', afterInputExpression: 'return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))));' });
      assert.equal(await observe('.cm-content', 'return el.textContent;'), lockedCode); assert.equal(document.getText(), lockedSource); assert.equal(document.version, lockedVersion);
      await act('.scratch-lock-toggle', { click: true }); await until(async () => stored === false && await observe(selector, 'return el.getAttribute("contenteditable")==="true";'), 'Native unlock');
      await act('.ProseMirror > p', { click: true, keys: [{ key: 's', ctrl: true }] }); await until(() => !document!.isDirty, 'Save before actual close');
      const trace = await observe(selector, 'return globalThis.__scratchNativeTypingTrace.inspect();');
      // Chromium's Input.insertText commits an active protocol composition with
      // an untrusted compositionend. Require genuine start/update and retain
      // that end flag, matching the existing native CodeMirror IME probe.
      for (const code of [false, true]) {
        for (const type of ['compositionstart', 'compositionupdate']) assert.ok(trace.compositions.some((e: any) => e.type === type && e.code === code && e.trusted));
        assert.ok(trace.compositions.some((e: any) => e.type === 'compositionend' && e.code === code));
      }
      await act(selector, { mode: 'observe', screenshot: join(root, 'ui.png') });
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
      await until(() => !(vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputCustom), 'Actual native editor close');
      result = { ...result, trace, carets, footer: { before, after, keyboardScroll: true }, saveUndoRedo: true, explicitSend: true, lockUnlock: true, actualClose: true };
      if(role==='empty-list'){
        const legacyBytes=await readFile(process.env['INSRC_EMPTY_LIST_LEGACY']!,'utf8'),legacySha=createHash('sha256').update(legacyBytes).digest('hex');
        assert.equal(legacySha,process.env['INSRC_EMPTY_LIST_LEGACY_SHA256']);result['legacyFixtureSha256']=legacySha;
        const legacy=JSON.parse(legacyBytes),recovered=[];
        for(const item of [{codec:2,record:legacy.record,expected:legacy.expectedMarkdown},{codec:3,record:currentRecord,expected:expectedEmpty}]){
        chooseJournalCopy=undefined;
        const historical=await store.createScratch('Historical empty list '+item.codec,item.record.header.markdown),resolved=await store.resolveScratch(historical.id),historicalUri=vscode.Uri.file(resolved.filePath);
        const header={...item.record.header,documentUri:historicalUri.toString(),windowSessionId:recovery.windowSessionId};
        const {type:_,markdown:__,startSeq:___,...identity}=header;
        await recovery.beginJournal(header);for(const frame of item.record.frames)await recovery.appendJournal({...frame,...identity});await recovery.releaseJournal(header);
        const recoveryRoot=join(root,role,'recovery'),names=await readdir(recoveryRoot),before=await Promise.all(names.map(async name=>[name,await readFile(join(recoveryRoot,name),'utf8')] as const));
        await host.openDocument(historical.id);await until(()=>!!chooseJournalCopy,'Native explicit recovery choice is offered');
        const original=await vscode.workspace.openTextDocument(historicalUri);assert.equal(original.getText(),header.markdown);assert.equal(original.isDirty,false);
        assert.equal(vscode.workspace.textDocuments.some(doc=>doc.isUntitled&&doc.getText()===item.expected),false,'No automatic recovery copy before explicit choice');
        (chooseJournalCopy as unknown as ()=>void)();await until(()=>vscode.workspace.textDocuments.some(doc=>doc.isUntitled&&doc.getText()===item.expected),'Actual versioned worker output opens exact untitled native copy');
        assert.equal(original.getText(),header.markdown);assert.equal(await readFile(resolved.filePath,'utf8'),header.markdown);
        for(const [name,bytes]of before)assert.equal(await readFile(join(recoveryRoot,name),'utf8'),bytes,'Original retained journal stays byte-identical');
        recovered.push({codec:item.codec,explicitCopy:true,exactCopy:true,sourceUnchanged:true,recordsUnchanged:true});
        }result['versionedRecovery']=recovered;
      }
    }
    result['passed'] = true;
  } catch (error) {
    failure = error; result['error'] = String(error); result['stack'] = error instanceof Error ? error.stack : undefined;
    try {
      result['trace'] = await observe(selector, 'return globalThis.__scratchNativeTypingTrace.inspect();');
      result['status'] = await observe('.scratch-message-rail', 'return el.textContent;');
      result['nativeDocument'] = document && { bytes: Buffer.byteLength(document.getText()), dirty: document.isDirty, text: corpus ? undefined : document.getText() };
      await act(selector, { mode: 'observe', screenshot: join(root, `${role}-failure.png`) });
    } catch (diagnosticError) { result['diagnosticError'] = String(diagnosticError); }
  }
  finally {
    proof.release();
    try { await host.dispose(); } catch (error) { failure ??= error; result['passed'] = false; result['disposeError'] = String(error); }
    proof.dispose(); await writeFile(join(root, `${role}.json`), JSON.stringify(result, null, 2));
  }
  if (failure) throw failure;
}
