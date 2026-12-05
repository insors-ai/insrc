import { createNativeBrowserObserver } from './scratch-native-observation.js';
/** Native qualification only: real VS Code models/panes; deterministic delays
 * surround public bridge/apply APIs, never replace the native document model. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { registerScratchEditor, SCRATCH_EDITOR_VIEW_TYPE } from '../../scratch-editor-native.js';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { ScratchRecoveryStore, SCRATCH_RECOVERY_BYTES } from '../../scratch-editor-recovery.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import {scratchProofProbe} from './scratch-proof-probe.js';
import { scratchIdleProbeAssets } from './scratch-idle-native-assets.js';
import { focusNativeScratchEditor, nativeBrowserAction } from './scratch-native-cdp.js';
import {activateNativeFind} from './scratch-native-find-controls.js';
import type { ScratchHostToEditor } from '../../scratch-editor-protocol.js';

const tick = () => new Promise<void>(r => setTimeout(r, 30));
async function until(check: () => boolean | Promise<boolean>, label: string) { for (let n = 0; n < 1000; n++) { if (await check()) return; await tick(); } throw new Error(label); }
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; };
export function activate() {}
export async function run() {
  const root = process.env['INSRC_NATIVE_FIXTURE_ROOT']!, role = process.env['INSRC_NATIVE_ROLE']!, port = Number(process.env['INSRC_NATIVE_DEBUG_PORT']);
  const observe=createNativeBrowserObserver((selector,options)=>nativeBrowserAction(port,selector,options));
  const proof=scratchProofProbe();
  const checks: Record<string, unknown> = {}, warnings: string[] = [];
  let completed = false;
  const evidence = (passed: boolean, extra = {}) => { completed = passed; return writeFile(join(root, `${role}.json`), JSON.stringify({ passed, vscode: vscode.version, platform: process.platform, node: process.version, role, privateDisplay: process.env['INSRC_NATIVE_PRIVATE_DISPLAY'] === '1', display: process.env['DISPLAY'], proofLifecycle:proof.events, checks, warnings, ...extra }, null, 2)); };
  const store = createScratchStore({ root: process.env['INSRC_NATIVE_SAVED_DAEMON']==='1'?process.env['INSRC_NATIVE_SAVED_SOURCE']!:join(root, 'scratches') });
  const recovery = new ScratchRecoveryStore(join(root, 'recovery'));
  const panes = new Map<string, { panel: vscode.WebviewPanel; session: string }>();
  const frames: ScratchHostToEditor[] = [], deliveredFrames: ScratchHostToEditor[] = [];
  let chooseJournalCopy: (()=>void) | undefined;
  const incoming: {type?:string;paneSessionId?:string;rendererSessionId?:string}[] = [];
  let delay: { type: 'receipt' | 'apply' | 'apply-ack'; gate: ReturnType<typeof deferred>; hit: boolean } | undefined;
  const windowApi = new Proxy(vscode.window, { get(target, key) {
    if(key==='showWarningMessage'&&role==='verify_idle')return (message:string,...items:string[])=>message.startsWith('Pending scratchpad edits are available.')?new Promise<string>(resolve=>{chooseJournalCopy=()=>resolve('Open recovery copy');}):target.showWarningMessage(message,...items);
    if (key !== 'registerCustomEditorProvider') return Reflect.get(target, key, target);
    return (viewType: string, provider: vscode.CustomTextEditorProvider, options: unknown) => target.registerCustomEditorProvider(viewType, { resolveCustomTextEditor: async (doc, panel, token) => {
      const webview = new Proxy(panel.webview, { get(target, key) {
        if (key === 'onDidReceiveMessage') return (fn: (message: unknown) => unknown) => target.onDidReceiveMessage(message => { incoming.push(message); return fn(message); });
        if (key === 'postMessage') return async (message: ScratchHostToEditor) => { frames.push(message); const waiting = delay; if (message.type === waiting?.type) { waiting.hit = true; await waiting.gate.promise; } const delivered=await target.postMessage(message);if(delivered)deliveredFrames.push(message);return delivered; };
        const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value;
      }, set(target, key, value) {
        const changed = Reflect.set(target, key, value, target);
        if (key === 'html' && typeof value === 'string') {
          const session = value.match(/data-pane-session="([^"]+)"/)?.[1];
          if (session) { for (const [id, current] of panes) if (current.panel === panel) panes.delete(id); panes.set(session, { panel, session }); }
        }
        return changed;
      } });
      const wrapped = new Proxy(panel, { get(target, key) { if (key === 'webview') return webview; const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value; } });
      await provider.resolveCustomTextEditor(doc, wrapped, token);
      const session = panel.webview.html.match(/data-pane-session="([^"]+)"/)![1]!;
      panes.set(session, { panel, session }); panel.onDidDispose(() => { for (const [id, current] of panes) if (current.panel === panel) panes.delete(id); });
    } }, options as Parameters<typeof target.registerCustomEditorProvider>[2]);
  } });
  const workspaceApi = new Proxy(vscode.workspace, { get(target, key) {
    if (key === 'applyEdit') return async (...args: Parameters<typeof target.applyEdit>) => { const waiting = delay; if (waiting?.type === 'apply') { waiting.hit = true; await waiting.gate.promise; } return await target.applyEdit(...args); };
    return Reflect.get(target, key, target);
  } });
  const api = new Proxy(vscode, { get(target, key) { return key === 'window' ? windowApi : key === 'workspace' ? workspaceApi : Reflect.get(target, key, target); } });
  const probePhase = role.startsWith('pending_') && ['idle','validation','result'].includes(role.slice(8)) ? role.slice(8) as 'idle'|'validation'|'result' : undefined;
  const probeAssets = await scratchIdleProbeAssets(process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!,root,probePhase??'observe',role);
  if(probeAssets)checks['probeAssets']=probeAssets.evidence;
  const host = registerScratchEditor({ api, extensionPath: probeAssets?.extensionPath ?? process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!, store, recovery, preference: new ScratchLockPreference({ get: <T>() => false as T, update: async () => {} }), warn: m => warnings.push(m) });
  const activeFind:unknown[]=[];checks['activeFind']=activeFind;
  const openWithFind=async(id:string)=>{await host.openDocument(id);if(process.env['INSRC_NATIVE_FIND_TESTS']==='1')activeFind.push(await activateNativeFind(port));};
  const text = async (uri: vscode.Uri, value: string) => { const doc = await vscode.workspace.openTextDocument(uri); const edit = new vscode.WorkspaceEdit(); edit.replace(uri, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), value); assert.equal(await vscode.workspace.applyEdit(edit), true); return doc; };
  try {
    if (probePhase) {
      const type=probePhase,item=await store.createScratch(`Crash during ${type}`,'# Original interrupted file\n');
      const resolved=await store.resolveScratch(item.id),uri=vscode.Uri.file(resolved.filePath);
      await openWithFind(item.id);
      const marker=`Interrupted${type}`,selector='.scratch-pane .ProseMirror[contenteditable="true"]';
      const inspect="return {probe:globalThis.__scratchIdleProbe,text:el.textContent,editable:el.getAttribute('contenteditable'),status:document.querySelector('.scratch-status')?.textContent??''};";
      let visible=await nativeBrowserAction(port,selector,{expression:"el.focus();const node=(el.querySelector('h1,p')??el).firstChild;const range=document.createRange();range.setStart(node,0);range.collapse(true);getSelection().removeAllRanges();getSelection().addRange(range);return true;",text:marker,afterInputExpression:inspect});
      let finalMarker=marker;
      if(type!=='idle') {
        await until(async()=>{visible=await observe(selector, inspect);return visible?.probe?.held?.phase===type;},`Actual worker parked at ${type}`);
        await until(()=>proof.events.some(e=>e.phase==='result'&&e.allowed===true),'Actual independent host result while configured worker is parked');
        assert.equal(proof.events.some(e=>e.phase==='accept'||e.phase==='confirm'),false);
        if(type==='result')assert.equal(visible.probe.held.allowed,true,'Actual full configured-codec admission completed before result parking');
        finalMarker=marker+'Resumed';
        visible=await nativeBrowserAction(port,selector,{expression:'el.focus();return true;',text:'Resumed',afterInputExpression:inspect});
        assert.ok(visible.text.includes(finalMarker),'Native input renders while the real validator is parked');
      }
      assert.equal(visible.probe.allTrusted,true);assert.ok(visible.probe.trustedInputs>=1);
      if(type==='idle'){assert.equal(visible.probe.validates,0,'No validation began before the idle checkpoint');assert.equal(proof.events.some(e=>e.phase==='start'),false);}
      let draft:string,recordBytes:number,journalPrefix:number|undefined;
      if(type==='idle'){
        let discovered=await recovery.listJournals(uri.toString());
        await until(async()=>{discovered=await recovery.listJournals(uri.toString());return discovered.records.some(record=>record.durableThroughSeq===1)&&deliveredFrames.some(frame=>frame.type==='journal-receipt'&&frame.durableThroughSeq===1);},'Actual durable journal receipt before idle interruption');
        assert.equal(discovered.problems.length,0);const record=discovered.records.find(record=>record.durableThroughSeq===1)!;
        assert.equal(record.frames.length,1);assert.equal(record.header.markdown,'# Original interrupted file\n');
        journalPrefix=record.durableThroughSeq;recordBytes=Buffer.byteLength(JSON.stringify(record));draft='# '+marker+'Original interrupted file\n';
        assert.equal((await recovery.list(uri.toString())).length,0,'No compiled Markdown before idle');
        visible=await observe(selector,inspect);assert.equal(visible.probe.validates,0);assert.equal(proof.events.some(event=>event.phase==='start'),false);
      }else{
        let pending=await recovery.list(uri.toString());
        await until(async()=>{pending=await recovery.list(uri.toString());return pending.length===1&&pending[0]!.draft.markdown.includes(finalMarker);},'Latest native edit is durably staged before interruption');
        const record=pending[0]!;draft=record.draft.markdown;recordBytes=Buffer.byteLength(JSON.stringify(record));
        assert.equal(record.draft.apply,false);assert.ok(recordBytes<=SCRATCH_RECOVERY_BYTES);
      }
      const doc=await vscode.workspace.openTextDocument(uri);assert.equal(doc.isDirty,false);assert.equal(doc.getText(),'# Original interrupted file\n');
      assert.equal(await readFile(resolved.filePath,'utf8'),'# Original interrupted file\n');
      assert.match(visible.status,/Updating|pending|recover|retained|waiting/i);assert.doesNotMatch(visible.status,/saved/i);
      await writeFile(join(root,`${role}-manifest.json`),JSON.stringify({id:item.id,marker:finalMarker,type,source:'# Original interrupted file\n',draft,journalPrefix}));
      checks['interruptedWhileBlocked']={type,released:false,hostDisposed:false,recordBytes,bound:SCRATCH_RECOVERY_BYTES,status:visible.status,nativeDirty:false,attemptedAcks:frames.filter(f=>f.type==='apply-ack').length,deliveredAcks:deliveredFrames.filter(f=>f.type==='apply-ack').length,source:'# Original interrupted file\n',draft,probe:visible.probe,resumedWhileBusy:type!=='idle'};
      await evidence(true,{paused:true});
      await writeFile(join(root,`${role}-ready-for-restart`),'Crash before releasing the actual idle/worker boundary');
      await new Promise<void>(()=>{});
      throw new Error('Pending idle crash probe must never resume');
    }
    if (role.startsWith('pending_')) {
      const type = role.slice('pending_'.length) as 'receipt' | 'apply' | 'apply-ack';
      assert.ok(['receipt', 'apply', 'apply-ack'].includes(type));
      const item = await store.createScratch(`Crash during ${type}`, '# Original interrupted file\n');
      const resolved = await store.resolveScratch(item.id), uri = vscode.Uri.file(resolved.filePath);
      await openWithFind(item.id);
      const waiting = { type, gate: deferred(), hit: false }; delay = waiting;
      const marker = `Interrupted_${type.replaceAll('-', '_')}`;
      await focusNativeScratchEditor(port, item.id, { insertText: marker });
      await until(() => waiting.hit, `Blocked live ${type} phase`);
      const pending = await recovery.list(uri.toString());
      assert.equal(pending.length, 1); assert.ok(pending[0]!.draft.markdown.includes(marker));
      const record = JSON.stringify(pending[0]); assert.ok(Buffer.byteLength(record) <= SCRATCH_RECOVERY_BYTES);
      let visible:any;await until(async()=>{visible=await observe('.scratch-pane .ProseMirror[contenteditable="true"]','return {text:el.textContent,editable:el.getAttribute("contenteditable"),status:document.querySelector(".scratch-status")?.textContent??""};');return visible.text.includes(marker);},'Pending draft remains visible without changing focus');
      assert.match(visible.status, /Updating|pending|recover|retained|waiting/i); assert.doesNotMatch(visible.status, /saved/i);
      assert.equal(await readFile(resolved.filePath, 'utf8'), '# Original interrupted file\n');
      await writeFile(join(root, `${role}-manifest.json`), JSON.stringify({ id: item.id, marker, type, source: '# Original interrupted file\n', draft: pending[0]!.draft.markdown }));
      assert.equal(deliveredFrames.filter(f=>f.type==='apply-ack').length,0,'The interrupted acknowledgement has not been delivered');
      const browserProof=await observe('.scratch-pane .ProseMirror', 'return globalThis.__scratchIdleProbe;');
      if(type==='apply'||type==='apply-ack'){assert.ok(proof.events.some(e=>e.phase==='result'&&e.allowed===true));assert.ok(proof.events.some(e=>e.phase==='accept'&&e.allowed===true));assert.ok(browserProof.workerEvents.some((e:any)=>e.type==='accept'));assert.equal(proof.events.some(e=>e.phase==='confirm'&&e.allowed===true),type==='apply-ack');assert.equal(browserProof.workerEvents.some((e:any)=>e.type==='confirm'),false);}
      checks['browserProof']=browserProof;
      const nativeDirty = (await vscode.workspace.openTextDocument(uri)).isDirty;
      assert.equal(nativeDirty, type === 'apply-ack', 'Only the applied-but-unacknowledged stage changes the native dirty model');
      checks['interruptedWhileBlocked'] = { type, released: false, hostDisposed: false, recordBytes: Buffer.byteLength(record), bound: SCRATCH_RECOVERY_BYTES, status: visible.status, nativeDirty, attemptedAcks:frames.filter(f=>f.type==='apply-ack').length,deliveredAcks:deliveredFrames.filter(f=>f.type==='apply-ack').length, source: '# Original interrupted file\n', draft: pending[0]!.draft.markdown };
      await evidence(true, { paused: true });
      await writeFile(join(root, `${role}-ready-for-restart`), 'Crash while the live operation is still blocked');
      await new Promise<void>(() => {}); // driver SIGKILL; no release, dispose or revert
      throw new Error('Pending crash probe must never resume');
    }
    if (role.startsWith('verify_')) {
      const pendingRole = `pending_${role.slice('verify_'.length)}`;
      const item = JSON.parse(await readFile(join(root, `${pendingRole}-manifest.json`), 'utf8'));
      const resolved = await store.resolveScratch(item.id), uri = vscode.Uri.file(resolved.filePath);
      assert.equal(await readFile(resolved.filePath, 'utf8'), item.source);
      if(item.journalPrefix!==undefined){
        const before=await recovery.listJournals(uri.toString());assert.equal(before.problems.length,0);assert.equal(before.records.length,1);assert.equal(before.records[0]!.durableThroughSeq,item.journalPrefix);
        await openWithFind(item.id);await until(()=>!!chooseJournalCopy,'Fresh host offers explicit journal recovery');
        const doc=await vscode.workspace.openTextDocument(uri);assert.equal(doc.getText(),item.source);assert.equal(doc.isDirty,false);
        chooseJournalCopy!();await until(()=>vscode.workspace.textDocuments.some(copy=>copy.isUntitled&&copy.getText()===item.draft),'Actual configured-worker journal recovery opens exact untitled Markdown copy');
        assert.equal(await readFile(resolved.filePath,'utf8'),item.source);assert.equal(doc.getText(),item.source);
        const after=await recovery.listJournals(uri.toString());assert.deepEqual(after.records.filter(record=>record.durableThroughSeq>record.header.startSeq),before.records,'Explicit recovery retains original durable journal');
        checks['pendingCrashRecovery']={type:item.type,exactDraft:true,sourceUnchanged:true,noReplay:true,cleanCanonical:true,explicitCopy:true,journalPrefix:item.journalPrefix,source:item.source,draft:item.draft};await evidence(true);return;
      }
      const before = await recovery.list(uri.toString()); assert.equal(before.length, 1); assert.equal(before[0]!.draft.markdown, item.draft);
      await openWithFind(item.id);
      await until(() => frames.some(f => f.type === 'recovery' && f.markdown === item.draft), 'Fresh process exposes interrupted draft');
      assert.equal(await readFile(resolved.filePath, 'utf8'), item.source);
      const doc = await vscode.workspace.openTextDocument(uri); assert.equal(doc.getText(), item.source); assert.equal(doc.isDirty, false);
      checks['pendingCrashRecovery'] = { type: item.type, exactDraft: true, sourceUnchanged: true, noReplay: true, cleanCanonical: true, recordBytes: Buffer.byteLength(JSON.stringify(before[0])), bound: SCRATCH_RECOVERY_BYTES, source: item.source, draft: item.draft };
      await evidence(true); return;
    }
    if (role === 'peer') {
      const configPath = join(root, 'peer-config.json');
      await until(async () => readFile(configPath, 'utf8').then(() => true, () => false), 'Primary peer config');
      const config = JSON.parse(await readFile(configPath, 'utf8')), uri = vscode.Uri.file(config.file);
      const doc = await vscode.workspace.openTextDocument(uri); await vscode.window.showTextDocument(doc, { preview: false });
      await writeFile(join(root, 'peer-ready'), 'ready');
      await until(async () => readFile(join(root, 'peer-edit'), 'utf8').then(() => true, () => false), 'Primary dirty checkpoint');
      await text(uri, '# Peer saved revision\n'); assert.equal(await doc.save(), true);
      await writeFile(join(root, 'peer-saved'), 'saved');
      await until(async () => readFile(join(root, 'peer-done'), 'utf8').then(() => true, () => false), 'Peer completion');
      checks['secondWindowSave'] = true; await evidence(true); return;
    }
    if (role === 'reload') {
      const manifest = JSON.parse(await readFile(join(root, 'recovery-manifest.json'), 'utf8')) as { id: string; marker: string; type: string }[];
      for (const item of manifest) {
        const resolved = await store.resolveScratch(item.id), uri = vscode.Uri.file(resolved.filePath);
        const before = await readFile(resolved.filePath, 'utf8');
        await openWithFind(item.id);
        await until(() => frames.some(f => f.type === 'recovery' && f.markdown.includes(item.marker)), `Reload retained ${item.type} draft`);
        assert.equal(await readFile(resolved.filePath, 'utf8'), before, 'Reload never saves or replays recovery');
        const pending = await recovery.list(uri.toString()); assert.ok(pending.some(p => p.draft.markdown.includes(item.marker)));
        checks[item.type] = { retained: true, notReplayed: true, source: before, records: pending.length };
        for (const { panel } of [...panes.values()]) panel.dispose();
      }
      const restartNote = await store.createScratch('Same-panel restart', '# Restart retained\n');
      const restartPath = await store.resolveScratch(restartNote.id), restartUri = vscode.Uri.file(restartPath.filePath);
      await openWithFind(restartNote.id);
      let current = [...panes.values()].find(item => item.panel.active)!;
      const physical = current.panel, first = current.session;
      physical.webview.html += '<!-- trigger a fresh browser context on the same physical panel -->';
      await until(() => [...panes.values()].some(item => item.panel === physical && item.session !== first), 'Same physical panel receives fresh host session');
      current = [...panes.values()].find(item => item.panel === physical)!;
      await until(() => incoming.some(message => message.type === 'editor-initialized' && message.paneSessionId === current.session), 'Restarted clean renderer initializes');
      const cleanSession = current.session;
      const selector = `main[data-pane-session="${cleanSession}"] .ProseMirror`;
      const cleanView = await observe(selector, 'return {text:el.textContent,editable:el.getAttribute("contenteditable")};');
      assert.match(cleanView.text, /Restart retained/); assert.equal(cleanView.editable, 'true');
      const held = {type: 'apply' as const, gate: deferred(), hit: false}; delay = held;
      await nativeBrowserAction(port, selector, {click:true,text:'Accepted across restart '});
      await until(() => held.hit, 'Real accepted native edit parked before same-panel reload');
      const restartDoc = await vscode.workspace.openTextDocument(restartUri);
      assert.equal(restartDoc.getText(), '# Restart retained\n');
      physical.webview.html += '<!-- restart while accepted native work is pending -->';
      await until(() => incoming.filter(message => message.type === 'editor-ready' && message.paneSessionId === cleanSession).length >= 2, 'New browser context sends distinct ready handshake');
      held.gate.resolve(); delay = undefined;
      await until(() => [...panes.values()].some(item => item.panel === physical && item.session !== cleanSession), 'Accepted-work restart rotates host session');
      current = [...panes.values()].find(item => item.panel === physical)!;
      await until(() => frames.some(frame => frame.type === 'document-state' && frame.paneSessionId === current.session && frame.markdown.includes('Accepted across restart')), 'Fresh renderer receives completed canonical edit');
      await until(() => incoming.some(message => message.type === 'editor-initialized' && message.paneSessionId === current.session), 'Accepted-work replacement initializes');
      assert.equal(deliveredFrames.some(frame => frame.type === 'apply-ack' && frame.paneSessionId === cleanSession), false);
      assert.ok((await recovery.list(restartUri.toString())).some(record => record.draft.paneSessionId === cleanSession && record.draft.markdown.includes('Accepted across restart')));
      checks['samePanelRendererRestart'] = {samePhysicalPanel:true,cleanInitialized:true,acceptedEditDrained:true,oldAcknowledgementNotDelivered:true,oldRecoveryRetained:true,hostSessions:[first,cleanSession,current.session]};
      await evidence(true); return;
    }
    const note = await store.createScratch('Lifecycle matrix', '# Native lifecycle\n'), resolved = await store.resolveScratch(note.id), uri = vscode.Uri.file(resolved.filePath);
    await openWithFind(note.id);
    let doc = await vscode.workspace.openTextDocument(uri);
    assert.equal(doc.isDirty, false);
    await focusNativeScratchEditor(port, note.id, { insertText: 'Typed ' });
    await until(() => doc.getText().includes('Typed ') && doc.isDirty, 'Real browser edit reached dirty TextDocument');
    await focusNativeScratchEditor(port, note.id, { action: 'save', expectedText: 'Typed' }); await until(() => !doc.isDirty, 'Real browser Save');
    assert.equal(await readFile(resolved.filePath, 'utf8'), doc.getText()); checks['nativeTypingSave'] = true;
    // Revert really runs against VS Code's dirty file model.
    const saved = doc.getText(); await text(uri, '# Revert this dirty change\n');
    await vscode.commands.executeCommand('workbench.action.files.revert');
    await until(() => doc.getText() === saved && !doc.isDirty, 'Native revert restored saved source'); checks['nativeRevert'] = true;
    await vscode.commands.executeCommand('vscode.openWith', uri, SCRATCH_EDITOR_VIEW_TYPE, vscode.ViewColumn.Beside);
    await until(() => panes.size === 2, 'Two native custom editor groups');
    const changed = '# Both native groups\n'; await text(uri, changed);
    await until(() => [...panes.keys()].every(id => frames.some(f => f.type === 'document-state' && f.paneSessionId === id && f.markdown === changed)), 'Every native pane receives shared document');
    assert.equal(vscode.workspace.textDocuments.filter(d => d.uri.toString() === uri.toString()).length, 1); assert.equal(await doc.save(), true); checks['multipaneOneDocument'] = true;
    const tabs = vscode.window.tabGroups.all.flatMap(g => g.tabs.filter(t => t.input instanceof vscode.TabInputCustom && t.input.uri.toString() === uri.toString()));
    assert.equal(await vscode.window.tabGroups.close(tabs, true), true);
    await until(() => panes.size === 0, 'Native groups closed');
    await openWithFind(note.id);
    // Native EOL conversion must agree with renderer proposal/ack bytes.
    doc = await vscode.workspace.openTextDocument(uri);
    const eol = new vscode.WorkspaceEdit(); eol.set(uri, [vscode.TextEdit.setEndOfLine(vscode.EndOfLine.CRLF)]); assert.equal(await vscode.workspace.applyEdit(eol), true); assert.equal(await doc.save(), true);
    const ackCount = frames.filter(f => f.type === 'apply-ack').length;
    await focusNativeScratchEditor(port, note.id, { insertText: 'CRLF ' });
    await until(() => frames.filter(f => f.type === 'apply-ack').length > ackCount, 'Native CRLF acknowledgement');
    assert.equal(/(?<!\r)\n/.test(doc.getText()), false); assert.equal(frames.filter(f => f.type === 'apply-ack').at(-1)?.markdown, doc.getText());
    assert.equal(await doc.save(), true); checks['nativeCRLFEdit'] = true;
    await writeFile(resolved.filePath, '# External clean change\r\n');
    await until(() => doc.getText() === '# External clean change\r\n', 'Clean external file refresh');
    await until(() => frames.some(f => f.type === 'document-state' && f.markdown === doc.getText()), 'External change browser broadcast'); checks['cleanExternalEdit'] = true;
    // A real second VS Code process owns an independent native dirty model.
    await writeFile(join(root, 'peer-config.json'), JSON.stringify({ file: resolved.filePath }));
    await until(async () => readFile(join(root, 'peer-ready'), 'utf8').then(() => true, () => false), 'Second window opened same URI');
    await text(uri, '# Primary dirty retained\r\n');
    await writeFile(join(root, 'peer-edit'), 'edit');
    await until(async () => readFile(join(root, 'peer-saved'), 'utf8').then(() => true, () => false), 'Second window saved');
    await new Promise(r => setTimeout(r, 1000));
    assert.equal(doc.getText(), '# Primary dirty retained\r\n'); assert.equal(doc.isDirty, true); assert.equal(await readFile(resolved.filePath, 'utf8'), '# Peer saved revision\r\n');
    assert.equal(await doc.save(), false, 'Native save conflict must not overwrite second-window source');
    assert.equal(await readFile(resolved.filePath, 'utf8'), '# Peer saved revision\r\n'); assert.equal(doc.getText(), '# Primary dirty retained\r\n');
    checks['crossWindowConflict'] = { disk: 'peer', dirty: 'primary', saveRefused: true };
    await writeFile(join(root, 'peer-done'), 'done');
    await vscode.commands.executeCommand('workbench.action.files.revert'); await until(() => !doc.isDirty, 'Explicit revert after conflict');
    for (const { panel } of [...panes.values()]) panel.dispose();
    const manifest: {id:string;marker:string;type:string}[] = [];
    for (const type of ['receipt', 'apply', 'apply-ack'] as const) {
      const item = await store.createScratch(`Delayed ${type}`, '# Original durable file\n');
      const path = await store.resolveScratch(item.id), target = vscode.Uri.file(path.filePath);
      await openWithFind(item.id);
      const phaseSessions=new Set(panes.keys());
      const waiting = { type, gate: deferred(), hit: false }; delay = waiting;
      const marker = `Pending_${type.replaceAll('-', '_')}`;
      await focusNativeScratchEditor(port, item.id, { insertText: marker });
      await until(() => waiting.hit, `Delay reached ${type}`);
      const pending = await recovery.list(target.toString()); assert.ok(pending.some(p => p.draft.markdown.includes(marker)), 'Durable before receipt/apply/ack');
      const attempts = frames.filter(f=>f.type==='apply-ack'&&phaseSessions.has(f.paneSessionId)).length;
      const deliveries = deliveredFrames.filter(f=>f.type==='apply-ack'&&phaseSessions.has(f.paneSessionId)).length;
      const phaseProof=proof.events.filter(e=>phaseSessions.has((e.identity as any)?.paneSessionId));
      const phaseBrowser=await observe('.scratch-pane .ProseMirror', 'return globalThis.__scratchIdleProbe;');
      if(type==='apply'||type==='apply-ack'){assert.ok(phaseProof.some(e=>e.phase==='accept'&&e.allowed));assert.equal(phaseProof.some(e=>e.phase==='confirm'&&e.allowed),type==='apply-ack');}
      // A dirty native tab requires an explicit discard decision. The durable
      // unconfirmed draft must survive that close and a process restart.
      if (type === 'apply-ack') await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
      for (const { panel } of [...panes.values()]) panel.dispose();
      await until(() => panes.size === 0, 'Abrupt pane disposal delivered');
      waiting.gate.resolve(); delay = undefined;
      await until(async () => (await recovery.list(target.toString())).some(p => p.draft.markdown.includes(marker)), 'Draft survives closed transport');
      await new Promise(r => setTimeout(r, 100));
      assert.equal(await readFile(path.filePath, 'utf8'), '# Original durable file\n', 'No implicit save during delay/close');
      checks[`close-${type}`] = { paneSessions:[...phaseSessions],proofLifecycle:phaseProof,browserProof:phaseBrowser,persisted: true, diskUnchanged: true, attemptedAcksBeforeClose: attempts, deliveredAcksBeforeClose: deliveries, deliveredAcksAfterClose:deliveredFrames.filter(f=>f.type==='apply-ack'&&phaseSessions.has(f.paneSessionId)).length };
      manifest.push({ id: item.id, marker, type });
    }
    await writeFile(join(root, 'recovery-manifest.json'), JSON.stringify(manifest));
    await evidence(true);
  } catch (error) { await evidence(false, { error: String(error), stack: error instanceof Error ? error.stack : undefined, frames: frames.slice(-20), documents: vscode.workspace.textDocuments.map(d => ({ uri: d.uri.toString(), dirty: d.isDirty, text: d.getText() })) }); throw error; }
  finally {
    delay?.gate.resolve();
    await host.dispose(); proof.dispose();
    // Test-process shutdown must not wait on an unsaved-files dialog. Recovery
    // records have already been asserted; explicitly revert only fixture files.
    for (const item of completed ? await store.listScratches() : []) {
      const resolved = await store.resolveScratch(item.id);
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(resolved.filePath));
      await vscode.window.showTextDocument(doc, { preview: false });
      await vscode.commands.executeCommand('workbench.action.files.revert');
      assert.equal(doc.isDirty, false, 'Test-owned file explicitly reverted before process shutdown');
    }
    for (const { panel } of [...panes.values()]) panel.dispose();
    if (role === 'main' && checks['close-apply-ack']) await writeFile(join(root, 'main-ready-for-restart'), 'Durable checks and fixture cleanup complete');
  }
}
