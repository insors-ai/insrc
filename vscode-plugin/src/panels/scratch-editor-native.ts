/** Public VS Code API adapter, injected by activation. Note content remains a
 * native TextDocument; recovery is separate extension-owned storage. Native
 * saves use normal VS Code file semantics, not ScratchStore's no-follow I/O. */
import type * as VSCode from 'vscode';
import { basename, dirname, join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { ScratchStore } from '../chat/scratch-store.js';
import { ScratchDocumentController } from './scratch-editor-provider.js';
import { ScratchRecoveryAssembly, scratchRecoveryPackets } from './scratch-recovery-transfer.js';
import type { ScratchJournalRecoveryRecord } from './scratch-editor-recovery.js';
import { ScratchRecoveryStore } from './scratch-editor-recovery.js';
import { ScratchLockPreference } from './scratch-editor-lock.js';
import { scratchEditorHtml } from './scratch-editor-html.js';
import { makeNonce } from './html.js';
import { createScratchHostValidator } from './scratch-validation-host.js';
import { parseScratchEditorMessage, type ScratchHostToEditor, type ScratchSelectionSend, type ScratchEditorToHost } from './scratch-editor-protocol.js';

import { readScratchImage, storeScratchImage, resolveScratchImage, scratchWorkspaceLink } from './scratch-editor-assets.js';

export const SCRATCH_EDITOR_VIEW_TYPE = 'insrc.scratchpad.editor';
export interface ScratchNativeDeps {
  readonly api: typeof VSCode;
  readonly extensionPath: string;
  readonly recovery: ScratchRecoveryStore;
  readonly preference: ScratchLockPreference;
  readonly store: ScratchStore;
  readonly warn: (message: string) => void;
  readonly richEditor?: (() => boolean) | undefined;
  readonly refresh?: (change: import('./scratch-refresh.js').ScratchListMutation) => Promise<void>;
  readonly sendSelection?: (text: string, assertCurrent: () => void) => Promise<void>;
}
type LockRequest = Extract<ScratchEditorToHost,{type:'lock'}>;
type LockResult = Extract<ScratchHostToEditor,{type:'lock-state'}>;
interface Pane {
  readonly id: string;
  readonly panel: VSCode.WebviewPanel;
  locked: boolean;
  ready: boolean;
  recovery?: { readonly requestId:string; readonly assembly:ScratchRecoveryAssembly; readonly settle:(copy?:{text:string;format:'markdown'|'plain-text'},error?:Error)=>void } | undefined;
  rendererSessionId?: string | undefined;
  initialized: boolean;
  initFailure?: string | undefined;
  disposed: boolean;
  readonly listeners: VSCode.Disposable[];
  lockSequence: number;
  lastLock?: { readonly request: LockRequest; readonly result: LockResult } | undefined;
  lock?: { readonly requestId: string; readonly request: LockRequest; readonly abort: AbortController; committed: boolean } | undefined;
  flush?: { readonly requestId: string; readonly promise: Promise<boolean>; readonly settle: (confirmed: boolean) => void } | undefined;
  deletion?: { readonly requestId: string; readonly settle: (ready: boolean) => void };
  selection?: { readonly request: ScratchSelectionSend; readonly promise: Promise<void>; pending: boolean };
  focus?: { readonly requestId: string; readonly version: number; readonly sequence: number; readonly settle: (focused: boolean) => void };
}
interface DocumentEntry {
  readonly document: VSCode.TextDocument;
  readonly controller: ScratchDocumentController;
  readonly validator: ReturnType<typeof createScratchHostValidator>;
  readonly panes: Map<string, Pane>;
  commands: Promise<void>;
  skipSaveFlush: boolean;
  closing?: Promise<void>;
}
export function registerScratchEditor(deps: ScratchNativeDeps): {
  openDocument(id: string): Promise<void>;
  deleteDocument(id: string): Promise<'deleted' | 'cancelled'>;
  accepts(uri: VSCode.Uri): Promise<boolean>;
  dispose(options?:{readonly abrupt?:boolean}): Promise<void>;
} {
  const { api, recovery, preference, store, warn } = deps;
  const documents = new Map<string, DocumentEntry>();
  let stopped = false,stopping=false;
  let shutdown:Promise<void>|undefined;
  const deleting = new Set<string>();
  const opening = new Set<(error: Error) => void>();
  const deleteJobs = new Map<string, Promise<'deleted' | 'cancelled'>>();
  async function validate(uri: VSCode.Uri): Promise<void> {
    if (uri.scheme !== 'file') throw new Error('Only existing scratchpad files can use this editor.');
    const resolved = await store.resolveScratch(basename(uri.fsPath));
    if (api.Uri.file(resolved.filePath).toString() !== uri.toString()) throw new Error('This file is outside the scratchpad directory.');
  }
  const delivered = async (pane: Pane, message: ScratchHostToEditor): Promise<boolean> => {
    if (pane.disposed) return false;
    return await pane.panel.webview.postMessage(message);
  };
  async function error(pane: Pane, message: string, requestId='action'): Promise<void> {
    warn(message);
    if (!pane.disposed) {
      try { if (!await delivered(pane, { type: 'action-error', paneSessionId: pane.id, requestId, message })) warn('Scratchpad error notice could not be delivered.'); }
      catch { warn('Scratchpad error notice could not be delivered.'); }
    }
  }
  function entryFor(document: VSCode.TextDocument): DocumentEntry {
    const key = document.uri.toString(), existing = documents.get(key);
    if (existing) {
      if (existing.document !== document || existing.closing) throw new Error('Scratchpad is closing; retry opening after pending work finishes.');
      return existing;
    }
    const validator = createScratchHostValidator(join(deps.extensionPath, 'out', 'scratch-validation-host-worker.js'));
    const controller = new ScratchDocumentController({
      read: () => ({ version: document.version, markdown: document.getText() }),
      applyEdit: async edit => {
        // No await between this check and applyEdit. VS Code's public API
        // conversion attaches the current open document version to each edit.
        if (document.isClosed || document.version !== edit.baseVersion) return false;
        const native = new api.WorkspaceEdit();
        native.replace(document.uri, new api.Range(document.positionAt(edit.start), document.positionAt(edit.end)), edit.text);
        return await api.workspace.applyEdit(native);
      },
      retainDraft: draft => recovery.retain(key, draft),
      draftApplied: async draft => { await recovery.clearApplied(key, draft); },
      admit: (source, draft, base, identity) => validator.client.run({ source, draft, baseKey: `${base.version}:${base.digest}`, identity }),
      validation: validator.client,
      journal: { documentUri:key, windowSessionId:recovery.windowSessionId,
        begin:header=>recovery.beginJournal(header), append:frame=>recovery.appendJournal(frame),
        release:header=>recovery.releaseJournal(header), clear:(header,checkpoint,owns)=>recovery.clearAppliedJournal(header,checkpoint,owns) },
      warn,
    });
    void validator.client.ready.catch(() => controller.validationUnavailable());
    const entry: DocumentEntry = { document, controller, validator, panes: new Map(), commands: Promise.resolve(), skipSaveFlush: false };
    documents.set(key, entry); return entry;
  }
  function requestRendererFlush(entry: DocumentEntry, pane: Pane, closing=false): Promise<boolean> {
    if (!pane.ready || pane.disposed || entry.closing) return Promise.resolve(false);
    if(pane.flush&&closing){pane.flush.settle(false);pane.flush=undefined;}
    if (pane.flush) return pane.flush.promise;
    const requestId = randomUUID(); let settle!: (value: boolean) => void;
    const promise = new Promise<boolean>(resolve => { settle = resolve; });
    // Native onWillSaveTextDocument has a short VS Code listener budget.
    // Explicit pane Save uses the separate twenty-second captured barrier.
    const timer = setTimeout(() => settle(false), closing?20_000:1000);
    pane.flush = {requestId,promise,settle};
    void delivered(pane, {type:'flush-request',paneSessionId:pane.id,requestId,...(closing?{closing:true}:{})}).then(sent => {if (!sent) settle(false);}, () => settle(false));
    void promise.finally(() => { clearTimeout(timer); if (pane.flush?.requestId === requestId) pane.flush = undefined; });
    return promise;
  }
  function targetActive(entry: DocumentEntry, pane: Pane): boolean {
    const input = api.window.tabGroups.activeTabGroup.activeTab?.input;
    const textEditor = api.window.activeTextEditor;
    return (!textEditor || textEditor.document.uri.toString() === entry.document.uri.toString()) &&
      pane.panel.active && input instanceof api.TabInputCustom && input.viewType === SCRATCH_EDITOR_VIEW_TYPE && input.uri.toString() === entry.document.uri.toString();
  }
  async function focusForCommand(entry: DocumentEntry, pane: Pane, version: number, sequence: number): Promise<void> {
    const requestId = randomUUID();
    let settle!: (focused: boolean) => void;
    const result = new Promise<boolean>(resolve => { settle = resolve; });
    pane.focus = { requestId, version, sequence, settle };
    const timer = setTimeout(() => settle(false), 1500);
    try {
      if (!await delivered(pane, { type: 'focus-request', paneSessionId: pane.id, requestId, docVersion: version, draftSeq: sequence }) || !await result) throw new Error('Scratchpad focus could not be confirmed; retry Undo/Redo in this pane.');
      if (!targetActive(entry, pane) || entry.controller.snapshot.version !== version || entry.controller.latestSequence(pane.id) !== sequence) throw new Error('Document changed before undo/redo; retry.');
    } finally { clearTimeout(timer); delete pane.focus; }
  }
  async function journalRecoveryCopy(entry:DocumentEntry,pane:Pane,record:ScratchJournalRecoveryRecord,format:'markdown'|'plain-text'):Promise<void>{
    if(pane.disposed||pane.recovery||stopped)throw new Error('Recovery pane is unavailable. Original records retained.');
    const requestId=randomUUID();let settle!:(copy?:{text:string;format:'markdown'|'plain-text'},error?:Error)=>void;
    const completed=new Promise<{text:string;format:'markdown'|'plain-text'}>((resolve,reject)=>{settle=(copy,error)=>{if(error)reject(error);else if(copy)resolve(copy);else reject(new Error('Recovery cancelled; records retained.'));};});void completed.catch(()=>{});
    const owner={requestId,assembly:new ScratchRecoveryAssembly('journal-recovery-output',pane.id,requestId),settle};pane.recovery=owner;
    const timer=setTimeout(()=>settle(undefined,new Error('Recovery copy timed out; original records retained.')),20_000);
    try{
      for(const packet of await scratchRecoveryPackets('journal-recovery-input',pane.id,requestId,JSON.stringify(record),format)){
        if(pane.disposed||stopped||pane.recovery!==owner||!await delivered(pane,packet as Extract<ScratchHostToEditor,{type:'journal-recovery-input'}>))throw new Error('Recovery delivery failed; original records retained.');
      }
      const copy=await completed;
      if(pane.disposed||stopped||pane.recovery!==owner||copy.format!==format)throw new Error('Recovery owner changed; original records retained.');
      const document=await api.workspace.openTextDocument({content:copy.text,language:format==='markdown'?'markdown':'plaintext'});
      if(pane.disposed||stopped)throw new Error('Recovery pane closed. Original records retained.');
      await api.window.showTextDocument(document,{preview:false}); // untitled copy only
    }finally{clearTimeout(timer);if(pane.recovery===owner)pane.recovery=undefined;}
  }
  async function recoverJournals(entry:DocumentEntry,pane:Pane):Promise<void>{
    const discovery=await recovery.listJournals(entry.document.uri.toString());
    if(pane.disposed||stopped)return;
    if(discovery.problems.length)await error(pane,'Some pending edit journals are incompatible or damaged and were retained.');
    const records=discovery.records.filter(record=>record.durableThroughSeq>record.header.startSeq);
    if(!records.length)return;
    if(await api.window.showWarningMessage('Pending scratchpad edits are available. The source file will remain unchanged.','Open recovery copy','Keep recovery')!=='Open recovery copy')return;
    let record=records[0]!;
    if(records.length>1){const selected=await api.window.showQuickPick(records.map((value,index)=>({label:`Pending edits ${index+1}`,description:`${value.frames.length} recorded edits`,record:value})),{placeHolder:'Choose pending edits to recover'});if(!selected)return;record=selected.record;}
    try{await journalRecoveryCopy(entry,pane,record,'markdown');}
    catch(failure){
      await error(pane,failure instanceof Error?failure.message:'Recovery failed; original records retained.');
      if(!pane.disposed&&await api.window.showWarningMessage('A Markdown copy could not be reconstructed. The recorded formatting remains retained.','Open plain text copy','Keep recovery')==='Open plain text copy')await journalRecoveryCopy(entry,pane,record,'plain-text');
    }
  }
  async function recover(entry: DocumentEntry, pane: Pane): Promise<void> {
    const records = await recovery.list(entry.document.uri.toString());
    if(pane.disposed)return;
    if(!records.length){await recoverJournals(entry,pane);return;}
    await delivered(pane, { type: 'recovery', paneSessionId: pane.id, draftSeq: records[0]!.draft.draftSeq, markdown: records[0]!.draft.markdown });
    const choice = await api.window.showWarningMessage('A scratchpad draft was not confirmed. The original file has not been overwritten.', 'Open recovery copy', 'Discard recovery', 'Keep recovery');
    if (choice !== 'Open recovery copy' && choice !== 'Discard recovery') return;
    let record = records[0]!;
    if (records.length > 1) {
      const selected = await api.window.showQuickPick(records.map((r, index) => ({ label: `Draft ${index + 1}`, description: r.draft.markdown.slice(0, 100).replace(/\s+/g, ' '), record: r })), { placeHolder: 'Choose the pending draft' });
      if (!selected) return; record = selected.record;
    }
    if (choice === 'Discard recovery') { await recovery.discard(record); return; }
    const copy = await api.workspace.openTextDocument({ content: record.draft.markdown, language: 'markdown' });
    await api.window.showTextDocument(copy, { preview: false }); // explicit copy; never replay into source
    await recoverJournals(entry,pane);
  }
  async function hasJournalRecovery(key:string):Promise<boolean>{
    const discovery=await recovery.listJournals(key);
    return discovery.problems.length>0||discovery.records.some(record=>record.durableThroughSeq>record.header.startSeq);
  }
  const panelResource = (pane: Pane, path: string): string => pane.panel.webview.asWebviewUri(api.Uri.file(path)).toString();
  async function handle(entry: DocumentEntry, pane: Pane, value: unknown): Promise<void> {
    const message = parseScratchEditorMessage(value);
    if (!message || message.paneSessionId !== pane.id || pane.disposed || stopped) throw new Error('Invalid scratchpad message/session.');
    if (message.type === 'editor-ready') {
      if (pane.ready) {
        if (message.rendererSessionId !== undefined && message.rendererSessionId !== pane.rendererSessionId) await restartRenderer(entry, pane);
        return;
      }
      pane.rendererSessionId = message.rendererSessionId;
      pane.ready = true;
      entry.controller.addPane(pane.id, m => delivered(pane, m), pane.locked);
      await recover(entry, pane); return;
    }
    if (!pane.ready) throw new Error('Scratchpad is not ready.');
    if(stopping&&!['draft','journal-open','journal-frame','journal-draft','validate-draft','flush-ready','lock-cancel','editor-initialized','journal-recovery-output'].includes(message.type))throw new Error('Scratchpad is closing. Pending edits are being confirmed.');
    if(message.type==='journal-recovery-output'){
      const owner=pane.recovery;if(!owner||owner.requestId!==message.requestId)return;
      try{const copy=await owner.assembly.receive(message);if(copy&&pane.recovery===owner)owner.settle(copy);}catch(failure){owner.settle(undefined,failure instanceof Error?failure:new Error('Invalid recovery copy'));}return;
    }
    if (message.type === 'editor-initialized') {
      pane.initialized = message.success;
      pane.initFailure = message.success ? undefined : message.message || 'Scratchpad initialization failed.';
      return;
    }
    if (message.type === 'delete-ready') {
      const pending = pane.deletion;
      if (pending?.requestId === message.requestId) pending.settle(message.clean && message.docVersion === entry.controller.snapshot.version && message.draftSeq === entry.controller.latestSequence(pane.id));
      return;
    }
    if (message.type === 'focus-ready') {
      const pending = pane.focus;
      if (pending?.requestId === message.requestId) pending.settle(message.focused && pending.version === message.docVersion && pending.sequence === message.draftSeq);
      return;
    }
    if (message.type === 'journal-negotiate') {
      await entry.validator.client.ready;
      if(pane.disposed||stopped)throw new Error('Scratchpad closed during capability negotiation.');
      await entry.controller.receive(pane.id,message);return;
    }
    if(message.type==='journal-open'||message.type==='journal-frame'||message.type==='journal-draft'){await entry.controller.receive(pane.id,message);return;}
    if (message.type === 'draft') { await entry.controller.receive(pane.id, message); return; }
    if (message.type === 'validate-draft') { await entry.controller.validate(pane.id, message.draftSeq, message.editId, message.baseVersion, message.baseDigest); return; }
    if (message.type === 'flush-ready') {
      if (pane.flush?.requestId === message.requestId) pane.flush.settle(message.confirmed && !entry.controller.conflicted &&
        message.draftSeq === entry.controller.latestSequence(pane.id) && message.draftSeq <= entry.controller.appliedSequence(pane.id) && message.docVersion === entry.controller.snapshot.version);
      return;
    }
    if (message.type === 'lock-cancel') {
      // Tombstone even a request not yet received: a delayed original cannot
      // execute after we have confirmed cancellation to the renderer.
      pane.lockSequence = Math.max(pane.lockSequence,Number(message.requestId.slice(5)));
      const operation = pane.lock?.requestId === message.requestId ? pane.lock : undefined;
      if (operation && !operation.committed) operation.abort.abort();
      if (operation) pane.lock = undefined;
      const committed = operation?.committed || pane.lastLock?.request.requestId === message.requestId && pane.lastLock.result.success;
      if (!await delivered(pane,{type:'lock-state',paneSessionId:pane.id,requestId:message.requestId,locked:pane.locked,success:!!committed,message:committed?'Lock state synchronized.':'Lock cancelled; actual pane state confirmed.'})) warn('Lock cancellation state was not delivered; reopen the pane to synchronize.');
      return;
    }
    if (message.type === 'lock') {
      const sameRequest = (request: LockRequest): boolean => request.locked === message.locked && request.draftSeq === message.draftSeq && request.docVersion === message.docVersion;
      if (pane.lock?.requestId === message.requestId && sameRequest(pane.lock.request)) return;
      if (pane.lastLock?.request.requestId === message.requestId && sameRequest(pane.lastLock.request)) { await delivered(pane,pane.lastLock.result); return; }
      if (pane.lock || Number(message.requestId.slice(5)) <= pane.lockSequence) {
        if (pane.lock?.requestId === message.requestId) pane.lock.abort.abort();
        await delivered(pane,{type:'lock-state',paneSessionId:pane.id,requestId:message.requestId,locked:pane.locked,success:false,message:'Stale, conflicting or concurrent lock request refused.'}); return; }
      const abort = new AbortController(); pane.lockSequence = Number(message.requestId.slice(5)); const operation = {requestId:message.requestId,request:{...message},abort,committed:false}; pane.lock = operation;
      let success = false, notice = '';
      try {
        const initial = entry.controller.snapshot;
        if (message.docVersion !== initial.version && message.draftSeq <= entry.controller.appliedSequence(pane.id)) throw new Error('Source changed before locking; retry.');
        const confirmed = await entry.controller.waitForSequence(pane.id,message.draftSeq,20_000,abort.signal);
        await validate(entry.document.uri);
        const current = (): boolean => !abort.signal.aborted && !pane.disposed && !stopped && !entry.controller.conflicted && entry.controller.latestSequence(pane.id) === message.draftSeq && entry.controller.snapshot.version === confirmed.version && entry.controller.snapshot.digest === confirmed.digest;
        if (!current()) throw new Error('Source changed while locking; text retained.');
        await preference.transition(message.locked,current,() => {
          pane.locked = message.locked; entry.controller.setLocked(pane.id,message.locked); operation.committed = true;
        });
        success = true;
      } catch (failure) { notice = failure instanceof Error ? failure.message : 'Lock change failed; previous pane state retained.'; warn(notice); }
      finally { if (pane.lock?.requestId === message.requestId) pane.lock = undefined; }
      const result: LockResult = {type:'lock-state',paneSessionId:pane.id,requestId:message.requestId,locked:pane.locked,success,message:notice};
      if (Number(message.requestId.slice(5)) === pane.lockSequence) pane.lastLock = {request:{...message},result};
      if (!await delivered(pane,result)) warn('Lock state confirmation was not delivered; the pane must synchronize before editing.'); return;
    }
    if (message.type === 'open-text') {
      try{await openTextDocument(entry.document.uri);}catch(failure){await error(pane,failure instanceof Error?`Scratchpad: ${failure.message}`:'Text editor could not be opened; original source retained.',message.requestId??'action');}return;
    }
    if (message.type === 'asset-request') {
      try {
        await validate(entry.document.uri);
        const initial = entry.controller.snapshot, sequence = entry.controller.latestSequence(pane.id);
        const assertCurrent = (): void => {
          const current = entry.controller.snapshot;
          if (stopped || pane.disposed || entry.document.isClosed || pane.locked || pane.lock || entry.controller.conflicted || current.version !== initial.version || current.digest !== initial.digest || entry.controller.latestSequence(pane.id) !== sequence) throw new Error('Scratchpad changed during the asset action; retry.');
        };
        let href = '', path: string | undefined;
        if (message.action === 'resolve-image') {
          path = await resolveScratchImage(entry.document.uri.fsPath, message.href); href = message.href;
        } else {
          assertCurrent();
          if (message.action === 'upload-image') {
            const bytes = Buffer.from(message.dataBase64, 'base64');
            const result = await storeScratchImage(entry.document.uri.fsPath, bytes, message.mediaType);
            href = result.href; path = result.path;
          } else {
            const picked = (await api.window.showOpenDialog({ canSelectMany: false, openLabel: message.action === 'pick-image' ? 'Insert image' : 'Insert workspace link' }))?.[0];
            if (picked) {
              assertCurrent();
              if (picked.scheme !== 'file') throw new Error('Choose a local workspace file.');
              const workspace = api.workspace.getWorkspaceFolder(picked);
              if (!workspace) throw new Error('Choose a file inside an open workspace.');
              // Resolve against the workspace before reading a picked image too.
              const link = await scratchWorkspaceLink(entry.document.uri.fsPath, picked.fsPath, workspace.uri.fsPath);
              if (message.action === 'pick-link') href = link;
              else { const image = await readScratchImage(picked.fsPath), stored = await storeScratchImage(entry.document.uri.fsPath, image.bytes, image.mediaType); href = stored.href; path = stored.path; }
            }
          }
          assertCurrent();
        }
        await delivered(pane, { type: 'asset-result', paneSessionId: pane.id, requestId: message.requestId, href, displayUrl: path ? panelResource(pane, path) : '' });
      } catch (failure) {
        const messageText = failure instanceof Error ? failure.message : 'Image or link could not be inserted.';
        warn(`Scratchpad: ${messageText}`);
        await delivered(pane, { type: 'action-error', paneSessionId: pane.id, requestId: message.requestId, message: messageText });
      }
      return;
    }
    if (message.type === 'send-selection') {
      const captured = Object.freeze({ ...message }), previous = pane.selection;
      if (previous && Number(captured.requestId.slice(5)) <= Number(previous.request.requestId.slice(5))) {
        if (Object.keys(captured).every(key => captured[key as keyof ScratchSelectionSend] === previous.request[key as keyof ScratchSelectionSend])) return previous.promise;
        throw new Error('Stale or conflicting selection request; retry Send.');
      }
      if (previous?.pending) {
        await delivered(pane, { type: 'selection-result', paneSessionId: pane.id, requestId: captured.requestId, sent: false, message: 'A selection is still being sent; check the composer before retrying.' }); return;
      }
      const command = entry.commands.catch(() => {}).then(async () => {
        try {
          if (!entry.controller.selectionSourceMatches(pane.id, captured.draftSeq, captured.docVersion)) throw new Error('Source changed before Send; reselect and retry.');
          const confirmed = await entry.controller.waitForSequence(pane.id, captured.draftSeq);
          await validate(entry.document.uri);
          const assertCurrent = (): void => {
            const current = entry.controller.snapshot;
            if (stopped || pane.disposed || entry.document.isClosed || entry.controller.conflicted || entry.controller.latestSequence(pane.id) !== captured.draftSeq ||
              current.version !== confirmed.version || current.digest !== confirmed.digest) throw new Error('Source changed while preparing Send; reselect and retry.');
          };
          assertCurrent();
          if (!deps.sendSelection) throw new Error('Chat is unavailable; retry Send.');
          await deps.sendSelection(captured.selectedText, assertCurrent);
          if (pane.selection?.request === captured) pane.selection.pending = false;
          if (!await delivered(pane, { type: 'selection-result', paneSessionId: pane.id, requestId: captured.requestId, sent: true, message: 'Selection sent to the chat composer.' })) warn('Selection sent, but confirmation was not delivered. Check the composer before retrying.');
        } catch (failure) {
          const message = failure instanceof Error ? failure.message : 'Selection could not be inserted; retry Send.';
          warn(`Scratchpad: ${message}`);
          if (pane.selection?.request === captured) pane.selection.pending = false;
          if (!await delivered(pane, { type: 'selection-result', paneSessionId: pane.id, requestId: captured.requestId, sent: false, message })) warn('Selection failure notice was not delivered; the captured selection remains in its pane.');
        } finally { if (pane.selection?.request === captured) pane.selection.pending = false; }
      });
      pane.selection = { request: captured, promise: command, pending: true };
      entry.commands = command.catch(() => {}); await command; return;
    }
    if (message.type !== 'save' && message.type !== 'undo' && message.type !== 'redo') throw new Error('This scratchpad action is not available yet.');
    const action = message;
    const command = entry.commands.catch(() => {}).then(async () => {
      if (action.type !== 'save' && (pane.locked || pane.lock)) throw new Error('Unlock this scratchpad before Undo or Redo.');
      const initial = entry.controller.snapshot;
      if (action.docVersion !== initial.version && action.draftSeq <= entry.controller.appliedSequence(pane.id)) throw new Error('Source changed before the action; retry.');
      const confirmed = await entry.controller.waitForSequence(pane.id, action.draftSeq);
      await validate(entry.document.uri);
      if (pane.disposed || entry.document.isClosed || entry.controller.latestSequence(pane.id) !== action.draftSeq ||
        entry.controller.snapshot.version !== confirmed.version || entry.controller.snapshot.digest !== confirmed.digest) throw new Error('The pane changed while draining; retry.');
      if (action.type === 'save') {
        entry.skipSaveFlush = true;
        try { if (!await entry.document.save()) throw new Error('Scratchpad was not saved.'); } finally { entry.skipSaveFlush = false; }
      } else {
        if (!targetActive(entry, pane)) throw new Error('The intended scratchpad is no longer active; retry the action there.');
        // Native Undo/Redo are focus-based, not URI-targeted. Reveal the exact
        // existing pane before dispatch, then recheck after the native focus
        // round trip so another editor cannot inherit a queued action.
        pane.panel.reveal(undefined, false);
        await api.commands.executeCommand('workbench.action.focusActiveEditorGroup');
        await focusForCommand(entry, pane, confirmed.version, action.draftSeq);
        if (pane.locked || pane.lock || !targetActive(entry, pane) || entry.controller.snapshot.version !== confirmed.version) throw new Error('The intended document changed before undo/redo; retry.');
        await api.commands.executeCommand(action.type);
      }
    });
    entry.commands = command.catch(() => {}); await command;
  }
  function detachPane(entry: DocumentEntry, pane: Pane): void {
    pane.disposed = true; pane.initialized = false; entry.controller.removePane(pane.id);
    pane.recovery?.settle(); pane.recovery=undefined;
    pane.focus?.settle(false); pane.deletion?.settle(false); pane.flush?.settle(false); pane.lock?.abort.abort();
    for (const listener of pane.listeners) listener.dispose();
    entry.panes.delete(pane.id);
  }
  async function restartRenderer(entry: DocumentEntry, pane: Pane): Promise<void> {
    let closed = false;
    // Keep observing the physical panel while the old per-renderer listeners
    // are retired and accepted native work is allowed to finish.
    const guard = pane.panel.onDidDispose(() => { closed = true; });
    try {
      detachPane(entry, pane);
      if (entry.panes.size === 0) await closeEntry(entry);
      else await entry.controller.flush();
      if (closed || stopped || entry.document.isClosed) return;
      // Republishing the host-owned HTML gives the new browser a fresh host
      // session. Late messages from the old lifetime cannot address it.
      await resolveEditor(entry.document, pane.panel, () => closed);
    } finally { guard.dispose(); }
  }
  function closeEntry(entry: DocumentEntry): Promise<void> {
    if (entry.closing) return entry.closing;
    entry.closing = (async () => {
      for (const pane of entry.panes.values()) detachPane(entry, pane);
      const closed = entry.validator.dispose(); void closed.catch(() => {});
      await entry.controller.dispose(); await closed;
      const key = entry.document.uri.toString(); if (documents.get(key) === entry) documents.delete(key);
    })();
    return entry.closing;
  }
  async function freezeDeletion(entry: DocumentEntry, requestId: string): Promise<boolean> {
    for (const pane of entry.panes.values()) {
      if (pane.disposed || !pane.ready || pane.lock) return false;
      let settle!: (ready: boolean) => void;
      const ready = new Promise<boolean>(resolve => { settle = resolve; });
      pane.deletion = { requestId, settle };
      const timer = setTimeout(() => settle(false), 2000);
      try { if (!await delivered(pane, { type: 'delete-prepare', paneSessionId: pane.id, requestId }) || !await ready) return false; } catch { return false; }
      finally { clearTimeout(timer); delete pane.deletion; }
    }
    return true;
  }
  const matchingTabs = (key: string): VSCode.Tab[] => api.window.tabGroups.all.flatMap(group => group.tabs.filter(tab => {
    const input = tab.input;
    return (input instanceof api.TabInputText || input instanceof api.TabInputCustom) && input.uri.toString() === key;
  }));
  const dirty = (key: string): boolean => api.workspace.textDocuments.some(doc => !doc.isClosed && doc.uri.toString() === key && doc.isDirty) || matchingTabs(key).some(tab => tab.isDirty);
  async function deleteDocument(id: string): Promise<'deleted' | 'cancelled'> {
    const existing = deleteJobs.get(id); if (existing) return existing;
    const resolved = await store.resolveScratch(id), uri = api.Uri.file(resolved.filePath), key = uri.toString();
    const resolvedJob = deleteJobs.get(id); if (resolvedJob) return resolvedJob;
    deleting.add(key);
    const requestId = randomUUID(), entry = documents.get(key);
    const operation = async (): Promise<'deleted' | 'cancelled'> => {
      const cancel = (): 'cancelled' => { warn('Deletion cancelled. Save or revert the scratchpad and resolve pending or recovered drafts before retrying.'); return 'cancelled'; };
      try {
        if (stopped||stopping) return cancel();
        if (entry?.closing) await entry.closing;
        else if (entry) { await entry.controller.flush(); if (entry.controller.hasPending || entry.controller.conflicted) return cancel(); }
        if (dirty(key) || (await recovery.list(key)).length || await hasJournalRecovery(key)) return cancel();
        if (entry && !entry.closing && !await freezeDeletion(entry, requestId)) return cancel();
        const version = entry?.controller.snapshot;
        const current = (): boolean => !stopped && !dirty(key) && (!entry || !entry.controller.hasPending && !entry.controller.conflicted && entry.controller.snapshot.version === version?.version && entry.controller.snapshot.digest === version.digest);
        if (!current()) return cancel();
        const tabs = matchingTabs(key);
        if (!tabs.length && entry && [...entry.panes.values()].some(pane => !pane.disposed)) return cancel();
        if (tabs.length && !await api.window.tabGroups.close(tabs, true)) return cancel();
        if (matchingTabs(key).length) return cancel();
        if (entry) await closeEntry(entry);
        await validate(uri);
        if (!current() || matchingTabs(key).length || (await recovery.list(key)).length || await hasJournalRecovery(key)) return cancel();
        // Recheck after the last asynchronous recovery read. Exclusion is local
        // to this window; other windows retain normal external-delete behavior.
        if (!current() || matchingTabs(key).length) return cancel();
        try { await store.deleteScratch(id); }
        catch (failure) {
          deleting.delete(key);
          try { await openDocument(id); } catch { warn('Scratchpad deletion failed and its file could not be reopened.'); }
          throw failure;
        }
        try { await deps.refresh?.({ ref: resolved.ref, deleted: true }); } catch { warn('Scratchpad deleted, but list refresh failed.'); } return 'deleted';
      } finally {
        deleting.delete(key);
        if (entry) for (const pane of entry.panes.values()) if (!pane.disposed) {
          try { if (!await delivered(pane, { type: 'delete-release', paneSessionId: pane.id, requestId })) warn('Scratchpad deletion release could not be confirmed; reopen its pane.'); } catch { warn('Scratchpad deletion release could not be confirmed; reopen its pane.'); }
        }
      }
    };
    const command = entry ? entry.commands.catch(() => {}).then(operation) : Promise.resolve().then(operation);
    if (entry) entry.commands = command.then(() => {}, () => {});
    const result = command.finally(() => { deleteJobs.delete(id); }); deleteJobs.set(id, result); return result;
  }
  function awaitEditor(key: string): Promise<void> {
    let cancel!: (error: Error) => void;
    const promise = new Promise<void>((resolve, reject) => {
      let finished = false, target: Pane | undefined;
      const finish = (error?: Error): void => { if (finished) return; finished = true; clearTimeout(deadline); clearInterval(poll); opening.delete(cancel); if (error) reject(error); else resolve(); };
      cancel = error => finish(error);
      const check = (): void => {
        if (stopped) { finish(new Error('Scratchpad editor was disposed while opening.')); return; }
        const entry = documents.get(key);
        if (target?.disposed) { finish(new Error('Scratchpad pane closed while opening.')); return; }
        // Placement can activate another same-file pane while the first one
        // initializes. Follow that exact custom pane for open readiness only;
        // mutation commands retain the stricter targetActive guard above.
        const input = api.window.tabGroups.activeTabGroup.activeTab?.input;
        const current = entry && !entry.closing && input instanceof api.TabInputCustom &&
          input.viewType === SCRATCH_EDITOR_VIEW_TYPE && input.uri.toString() === key
          ? [...entry.panes.values()].find(candidate => !candidate.disposed && candidate.panel.active) : undefined;
        if (current) target = current;
        if (target?.disposed) finish(new Error('Scratchpad pane closed while opening.'));
        else if (target?.initFailure) finish(new Error(target.initFailure));
        else if (target?.initialized && target === current && entry?.panes.get(target.id) === target) finish();
      };
      const deadline = setTimeout(() => finish(new Error('Scratchpad editor did not initialize; the file is retained.')), 15_000);
      const poll = setInterval(check, 25); opening.add(cancel); check();
    });
    return promise;
  }
  async function openDocument(id: string): Promise<void> {
    const resolved = await store.resolveScratch(id), uri = api.Uri.file(resolved.filePath);
    if ((stopped||stopping) || deleting.has(uri.toString())) throw new Error('Scratchpad editor is disposed or the file is being deleted.');
    if (deps.richEditor?.() === false) {
      await openTextDocument(uri);
      warn('Rich scratchpad editing is disabled. Opened this file in the text editor.'); return;
    }
    try {
      // Let VS Code choose placement, including its locked-group behavior.
      await api.commands.executeCommand('vscode.openWith', uri, SCRATCH_EDITOR_VIEW_TYPE);
      await awaitEditor(uri.toString());
    } catch (failure) {
      if (!stopped) {
        try {
          void Promise.resolve(api.window.showWarningMessage('The rich scratchpad editor could not open. The file is retained.', 'Open in text editor')).then(async choice => {
            if (choice !== 'Open in text editor' || (stopped||stopping) || deleting.has(uri.toString())) return;
            await openTextDocument(uri);
          }).catch(failure => warn(failure instanceof Error ? failure.message : 'The scratchpad text fallback could not be opened.'));
        } catch { warn('The scratchpad fallback notice could not be shown.'); }
      }
      throw failure;
    }
  }
  async function openTextDocument(uri: VSCode.Uri): Promise<void> {
    await validate(uri);
    if ((stopped||stopping) || deleting.has(uri.toString())) throw new Error('Scratchpad is disposed or the file is being deleted.');
    const key=uri.toString(),entry=documents.get(key),source=entry?.controller.snapshot;
    if(entry?.closing||entry?.document.isClosed)throw new Error('Scratchpad is closing; retry after pending work finishes.');
    if(entry?.controller.hasPending||await hasJournalRecovery(key))throw new Error('Unapplied scratchpad text is still in the rich pane. Keep it open and copy its draft before switching editors.');
    // Discovery yields. Recheck the actual live owner, pending work and source
    // immediately before entering the native editor-switch lane.
    const current=entry?.controller.snapshot;
    if(stopped||stopping||deleting.has(key)||documents.get(key)!==entry||entry?.closing||entry?.document.isClosed||entry?.controller.hasPending||current?.version!==source?.version||current?.digest!==source?.digest)throw new Error('Scratchpad changed while preparing the text editor; retry. Pending edits are retained.');
    await api.commands.executeCommand('vscode.openWith', uri, 'default');
  }
  async function resolveEditor(document: VSCode.TextDocument, panel: VSCode.WebviewPanel, cancelled: () => boolean): Promise<void> {
    await validate(document.uri);
    if ((stopped||stopping) || deleting.has(document.uri.toString()) || cancelled() || document.isClosed) throw new Error('Scratchpad opening was cancelled.');
    const previous = documents.get(document.uri.toString()); if (previous?.closing) await previous.closing;
    // Closing can yield while extension shutdown or cancellation begins.
    // Do not attach listeners or publish a new entry after that boundary.
    if ((stopped||stopping) || deleting.has(document.uri.toString()) || cancelled() || document.isClosed) throw new Error('Scratchpad opening was cancelled.');
    const workerSource = await readFile(join(deps.extensionPath, 'out', 'scratch-editor', 'validator.js'), 'utf8');
    const findWorkerSource = await readFile(join(deps.extensionPath, 'out', 'scratch-editor', 'find-worker.js'), 'utf8');
    if ((stopped||stopping) || deleting.has(document.uri.toString()) || cancelled() || document.isClosed) throw new Error('Scratchpad opening was cancelled.');
    const entry = entryFor(document);
    const pane: Pane = { id: randomUUID(), panel, lockSequence: 0, locked: preference.initial(), ready: false, initialized: false, disposed: false, listeners: [] };
    entry.panes.set(pane.id, pane);
    const assets = api.Uri.file(join(deps.extensionPath, 'out', 'scratch-editor'));
    panel.webview.options = { enableScripts: true, localResourceRoots: [assets, api.Uri.file(join(dirname(document.uri.fsPath), 'assets'))] };
    pane.listeners.push(panel.webview.onDidReceiveMessage(value => { void handle(entry, pane, value).catch(failure => error(pane, failure instanceof Error ? `Scratchpad: ${failure.message}` : 'Scratchpad action failed; source and pending recovery are retained.')); }));
    pane.listeners.push(panel.onDidDispose(() => {
      detachPane(entry, pane);
      if (!entry.panes.size) void closeEntry(entry).catch(() => warn('Scratchpad closing failed; pending recovery was retained.'));
    }));
    panel.webview.html = scratchEditorHtml({ workerSource, findWorkerSource, cspSource: panel.webview.cspSource, script: panel.webview.asWebviewUri(api.Uri.file(join(assets.fsPath, 'editor.js'))).toString(), style: panel.webview.asWebviewUri(api.Uri.file(join(assets.fsPath, 'editor.css'))).toString() }, makeNonce(), pane.id);
  }
  const provider: VSCode.CustomTextEditorProvider = {
    resolveCustomTextEditor: (document, panel, token) => resolveEditor(document, panel, () => token.isCancellationRequested),
  };
  const listeners = [
    api.window.registerCustomEditorProvider(SCRATCH_EDITOR_VIEW_TYPE, provider, { supportsMultipleEditorsPerDocument: true, webviewOptions: { retainContextWhenHidden: true } }),
    api.workspace.onDidChangeTextDocument(event => { const entry = documents.get(event.document.uri.toString()); if (entry?.document === event.document) { entry.controller.documentChanged(); } }),
    api.workspace.onWillSaveTextDocument(event => {
      const entry = documents.get(event.document.uri.toString());
      if (entry?.skipSaveFlush) { entry.skipSaveFlush = false; return; }
      if (entry && !entry.closing && !stopping) event.waitUntil((async () => {
        const results = await Promise.all([...entry.panes.values()].map(pane => requestRendererFlush(entry,pane)));
        if (results.some(confirmed => !confirmed) || entry.controller.hasPending || entry.controller.conflicted) warn('Save may contain an earlier document version; pending draft remains recoverable.');
        return [];
      })());
    }),
    api.workspace.onDidCloseTextDocument(document => { const entry = documents.get(document.uri.toString()); if (entry?.document === document) void closeEntry(entry).catch(() => warn('Scratchpad document closed with pending recovery.')); }),
  ];
  return {
    openDocument, deleteDocument,
    accepts: async uri => { try { await validate(uri); return true; } catch { return false; } },
    dispose: options => shutdown??=(async()=>{
      stopping=true;
      for(const cancel of [...opening])cancel(new Error('Scratchpad editor was disposed while opening.'));
      // Keep bridge, document and proof ownership alive until each available
      // pane has expedited its exact capture. A lost/closed renderer can only
      // retain recovery; it cannot be made to acknowledge an edit afterward.
      if(!options?.abrupt)for(const entry of [...documents.values()]){
        if(entry.closing||entry.document.isClosed)continue;
        for(const pane of [...entry.panes.values()]){
          if(pane.disposed||!pane.ready)continue;
          const sequence=entry.controller.latestSequence(pane.id);
          const confirmed=await requestRendererFlush(entry,pane,true);
          // apply-ack can reach the renderer before durable draft cleanup has
          // completed. Keep the bridge/proof owner alive through that drain.
          await entry.controller.flush();
          if(!confirmed||entry.controller.latestSequence(pane.id)!==sequence||entry.controller.hasPending||entry.controller.conflicted)warn('Orderly close could not confirm pending edits; recovery is retained.');
        }
      }
      stopped=true;
      for(const listener of listeners)listener.dispose();
      for(const entry of [...documents.values()])await closeEntry(entry);
    })(),
  };
}
