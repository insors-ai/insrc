import { createNativeBrowserObserver } from './scratch-native-observation.js';
import {nativeFindChecks} from './scratch-find-native-checks.js';
import { nativeScratchListModels } from './scratch-native-list-models.js';
import { savedListNativeChecks } from './scratch-saved-list-checks.js';
/** Isolated native authoring qualification, using production host/renderer UI. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { writeFile, readFile, mkdir, readdir, chmod } from 'node:fs/promises';
import { spawn, type ChildProcess } from 'node:child_process';
import { basename, join } from 'node:path';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { createScratchHost } from '../../../chat/scratch-host.js';
import { createScratchChatTarget } from '../../../chat/scratch-chat-target.js';
import { createChatPanelHost, type ChatPanelChannel } from '../../../chat/chat-panel.js';
import { createInMemoryChatSessionStore } from '../../../chat/session-store.js';
import { createScratchPanels } from '../../scratch-panels.js';
import { createScratchRefresh } from '../../scratch-refresh.js';
import { registerScratchEditor, SCRATCH_EDITOR_VIEW_TYPE } from '../../scratch-editor-native.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import { scratchDigest } from '../../scratch-editor-provider.js';
import {scratchProofProbe} from './scratch-proof-probe.js';
import {scratchIdleProbeAssets} from './scratch-idle-native-assets.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
import type { ScratchHostToEditor } from '../../scratch-editor-protocol.js';
import type { HostToWebview } from '../../../chat/protocol.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const tick = () => new Promise<void>(r => setTimeout(r, 30));
async function until(check: () => boolean | Promise<boolean>, label: string) { for(let i=0;i<600;i++){if(await check())return;await tick();}throw new Error(label); }
export function activate() {}
export async function run() {
  const root=process.env['INSRC_NATIVE_FIXTURE_ROOT']!, port=Number(process.env['INSRC_NATIVE_DEBUG_PORT']), workspace=join(root,'workspace');
  const proof=scratchProofProbe();
  const warnings:string[]=[], checks:Record<string,unknown>={}, frames:ScratchHostToEditor[]=[], incoming:any[]=[], chatIncoming:any[]=[], browseIncoming:any[]=[], chatPosts:any[]=[];
  const documents=new Map<string,{panel:vscode.WebviewPanel;session:string;uri:string}>();
  let holdNextInitialization=false,heldInitialization:{session:string;deliver:()=>unknown}|undefined;
  let stored:boolean|undefined, holdChatReady=false, submitted=0, chatCreates=0, browseCreates=0, completed=false;
  let chatPanel:vscode.WebviewPanel|undefined, browsePanel:vscode.WebviewPanel|undefined, chatTarget:ReturnType<typeof createScratchChatTarget>|undefined;
  let clipboard:ChildProcess|undefined;
  const savedQualification=process.env['INSRC_NATIVE_SAVED_DAEMON']==='1',sourceRoot=savedQualification?process.env['INSRC_NATIVE_SAVED_SOURCE']!:join(root,'scratches');
  assert.ok(sourceRoot);if(savedQualification)assert.equal(sourceRoot,join(process.env['HOME']!,'.insrc','scratches'));
  const store=createScratchStore({root:sourceRoot}), recovery=new ScratchRecoveryStore(join(root,'recovery'));
  const windowApi=new Proxy(vscode.window,{get(target,key){if(key!=='registerCustomEditorProvider')return Reflect.get(target,key,target);return(viewType:string,provider:vscode.CustomTextEditorProvider,options:unknown)=>target.registerCustomEditorProvider(viewType,{resolveCustomTextEditor:async(doc,panel,token)=>{
    const webview=new Proxy(panel.webview,{get(target,key){if(key==='postMessage')return async(m:ScratchHostToEditor)=>{frames.push(m);return await target.postMessage(m);};if(key==='onDidReceiveMessage')return(fn:(m:unknown)=>unknown)=>target.onDidReceiveMessage(m=>{incoming.push(m);if(m?.type==='editor-initialized'&&holdNextInitialization){holdNextInitialization=false;heldInitialization={session:m.paneSessionId,deliver:()=>fn(m)};return;}return fn(m);});const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;},set(target,key,value){return Reflect.set(target,key,value,target);}});
    const wrapped=new Proxy(panel,{get(target,key){if(key==='webview')return webview;const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});
    await provider.resolveCustomTextEditor(doc,wrapped,token);const session=panel.webview.html.match(/data-pane-session="([^"]+)"/)![1]!;documents.set(session,{panel,session,uri:doc.uri.toString()});panel.onDidDispose(()=>documents.delete(session));
  }},options as Parameters<typeof target.registerCustomEditorProvider>[2]);}});
  let applyHold:{hit:boolean;promise:Promise<void>;resolve:()=>void}|undefined;
  const workspaceApi=new Proxy(vscode.workspace,{get(target,key){if(key==='applyEdit')return async(...args:Parameters<typeof target.applyEdit>)=>{const held=applyHold;if(held){held.hit=true;await held.promise;}return await target.applyEdit(...args);};return Reflect.get(target,key,target);}});
  const api=new Proxy(vscode,{get(target,key){return key==='window'?windowApi:key==='workspace'?workspaceApi:Reflect.get(target,key,target);}});
  const probeAssets=await scratchIdleProbeAssets(process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!,root,'observe','authoring');
  checks['probeAssets']=probeAssets.evidence;
  const native=registerScratchEditor({api,store,recovery,extensionPath:probeAssets.extensionPath,preference:new ScratchLockPreference({get:<T>()=>stored as T|undefined,update:async(_key,value)=>{stored=value as boolean;}}),warn:m=>warnings.push(m),sendSelection:(text,assertCurrent)=>scratchHost.sendSelectionToChat(text,assertCurrent),refresh:change=>refresh.request(change)});
  const models=nativeScratchListModels(store,savedQualification),browseList=models.browse,menuList=models.menu;
  let titlePrompt=async():Promise<string|undefined>=>undefined;
  const panels=createScratchPanels({list:browseList,store,editor:native,refresh:()=>refresh.request(),panels:({viewType,title})=>{
    browsePanel=vscode.window.createWebviewPanel(viewType,title,vscode.ViewColumn.Active,{enableScripts:true,retainContextWhenHidden:true});browseCreates++;const panel=browsePanel;
    return{setHtml:html=>{panel.webview.html=html;},reveal:preserve=>panel.reveal(undefined,preserve),onDidDispose:fn=>{panel.onDidDispose(fn);},onMessage:fn=>{panel.webview.onDidReceiveMessage(m=>{browseIncoming.push(m);fn(m);});},postMessage:m=>panel.webview.postMessage(m),dispose:()=>panel.dispose()};
  },logger:{warn:m=>warnings.push(m)}});
  const chatHost=createChatPanelHost({providers:{available:['claude'],get:()=>({async *run(){submitted++;throw new Error('Selection must never submit');},cancel:()=>{},decide:()=>{},capabilities:{resume:true}})},store:createInMemoryChatSessionStore(),cwd:()=>workspace,scratchpads:{enabled:true},deriveTitle:async()=>undefined,createPanel:({viewType,title}):ChatPanelChannel=>{
    chatPanel=vscode.window.createWebviewPanel(viewType,title,vscode.ViewColumn.Beside,{enableScripts:true,retainContextWhenHidden:true});chatCreates++;const panel=chatPanel;
    const target=createScratchChatTarget(m=>panel.webview.postMessage({v:1,payload:m}));chatTarget=target;
    panel.onDidDispose(()=>{target.dispose();if(chatPanel===panel)chatPanel=undefined;});
    panel.webview.onDidReceiveMessage((m:any)=>{chatIncoming.push(m);if(m?.payload?.type==='ready'&&!holdChatReady)target.markReady();if(m?.payload)scratchHost.onMessage(m.payload);});
    return{setHtml:html=>{panel.webview.html=html;},postMessage:m=>{chatPosts.push(m);void panel.webview.postMessage(m);},onMessage:fn=>{panel.webview.onDidReceiveMessage(fn);},onDidDispose:fn=>{panel.onDidDispose(fn);},reveal:opts=>panel.reveal(undefined,opts?.preserveFocus),dispose:()=>panel.dispose()};
  }});
  const scratchHost=createScratchHost({list:menuList,store,panels,chat:{open:()=>chatHost.open(),capture:()=>{assert.ok(chatTarget);return chatTarget;},ready:()=>chatTarget!.ready(),disposed:()=>!chatPanel,post:(m:HostToWebview)=>{chatPosts.push({v:1,payload:m});void chatPanel?.webview.postMessage({v:1,payload:m});}},promptTitle:()=>titlePrompt(),refresh:change=>refresh.request(change),logger:{warn:m=>warnings.push(m)}});
  const refresh=createScratchRefresh({list:models.control,fence:models.fence,invalidate:()=>{models.browse.invalidate();models.menu.invalidate();scratchHost.invalidateList();panels.invalidateBrowse();},browse:()=>panels.refreshBrowse(),menu:()=>scratchHost.refreshList(),warn:m=>warnings.push(m)});
  const saved=vscode.workspace.onDidSaveTextDocument(doc=>{void native.accepts(doc.uri).then(async ok=>{if(ok){const saved=await store.resolveScratch(basename(doc.uri.fsPath));await refresh.request({ref:saved.ref});}}).catch(error=>warnings.push(String(error)));});
  const openTrace:unknown[]=[];
  const observeOpen=(id:string)=>{const input=vscode.window.tabGroups.activeTabGroup.activeTab?.input;const snap={id,at:performance.now(),textEditor:vscode.window.activeTextEditor?.document.uri.toString(),tab:input instanceof vscode.TabInputCustom?{uri:input.uri.toString(),viewType:input.viewType}:input?.constructor?.name,panes:[...documents.values()].map(p=>({uri:p.uri,session:p.session,column:p.panel.viewColumn,active:p.panel.active,rendererInitialized:incoming.some(m=>m.type==='editor-initialized'&&m.paneSessionId===p.session&&m.success===true),initializationHeld:heldInitialization?.session===p.session}))};if(openTrace.length>=128)openTrace.shift();openTrace.push(snap);};
  const open=async(id:string)=>{observeOpen(id);const poll=setInterval(()=>observeOpen(id),50);try{await native.openDocument(id);const expected=vscode.Uri.file((await store.resolveScratch(id)).filePath).toString();const session=[...documents.values()].find(p=>p.uri===expected&&p.panel.active)?.session;assert.ok(session);return `main[data-pane-session="${session}"]`;}finally{clearInterval(poll);observeOpen(id);}};
  const act=(css:string,options:Parameters<typeof nativeBrowserAction>[2]={})=>nativeBrowserAction(port,css,options);
  const observe=createNativeBrowserObserver(act);
  const clipboardData=async(type:string,bytes:Buffer)=>{clipboard?.kill();clipboard=spawn(process.env['INSRC_XCLIP_BIN']!,['-quiet','-selection','clipboard','-t',type],{stdio:['pipe','ignore','pipe']});let failure='';clipboard.stderr?.on('data',b=>{failure+=String(b);});clipboard.stdin!.end(bytes);await new Promise(r=>setTimeout(r,100));assert.equal(clipboard.exitCode,null,failure);};
  const pick=async(pane:string,label:string,path:string)=>{
    await act(`${pane} [aria-label="${label}"]`,{click:true});
    const input='.quick-input-widget .quick-input-box input';
    await act(input,{click:true,keys:[{key:'a',ctrl:true}],text:path});
    await act(input,{keys:[{key:'Enter'}]});
    await new Promise(r=>setTimeout(r,150));
    const prompt=await observe('.monaco-workbench', "const w=document.querySelector('.quick-input-widget');return w&&w.getBoundingClientRect().height>0?{text:w.innerText,value:w.querySelector('input')?.value}:null;");
    if(prompt){const prompts=(checks['pickerPrompts']??=[]) as unknown[];prompts.push(prompt);await act(input,{keys:[{key:'Enter'}]});}
  };
  const select=async(pane:string)=>{return await act(`${pane} .ProseMirror`,{click:true,expression:"if(el.getAttribute('contenteditable')==='true')el.focus();const p=el.querySelector('p');if(!p)throw new Error('No paragraph');const range=document.createRange();range.selectNodeContents(p);getSelection().removeAllRanges();getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));return {text:p.textContent,editable:el.getAttribute('contenteditable')};"});};
  const sendClick=async(pane:string)=>{await act(`${pane} .scratch-selection-send`,{click:true});};
  const evidence=async(passed:boolean,extra={})=>{completed=passed;await writeFile(join(root,'authoring.json'),JSON.stringify({passed,vscode:vscode.version,platform:process.platform,privateDisplay:process.env['INSRC_NATIVE_PRIVATE_DISPLAY']==='1',proofLifecycle:proof.events,openTrace,checks,warnings,submitted,chatCreates,browseCreates,retainedRoot:root,...extra},null,2));};
  try {
    await mkdir(workspace,{recursive:true});const pickedImage=join(workspace,'picked.png'),pickedLink=join(workspace,'link target.md');await writeFile(pickedImage,png);await writeFile(pickedLink,'# Workspace target\n');
    const note=await store.createScratch('Native authoring','# Authoring\n\nSelected **bold** text 😀.\n'),resolved=await store.resolveScratch(note.id),uri=vscode.Uri.file(resolved.filePath);
    let pane=await open(note.id);const original=await readFile(resolved.filePath,'utf8');
    const selected=await select(pane);assert.equal(selected.editable,'false');assert.equal(chatCreates,0);assert.equal(submitted,0);assert.equal(await readFile(resolved.filePath,'utf8'),original);
    await sendClick(pane);await until(()=>!!chatPanel,'Send opened actual chat');await until(()=>chatIncoming.some(m=>m?.payload?.type==='ready'),'Actual chat ready');
    await until(async()=>{const r=await observe('#insrc-input');return r.value===selected.text;},'Closed-chat Send inserted exact composer text');assert.equal(submitted,0);checks['lockedClosedChatSend']={exactText:selected.text,noSubmit:true,noSelectionWrite:true};
    documents.get(pane.match(/data-pane-session="([^"]+)"/)![1]!)!.panel.reveal();
    await act(`${pane} .scratch-lock-toggle`,{click:true});await until(()=>stored===false,'Editable preference persisted');
    const sibling=await store.createScratch('Remembered editing','# Sibling\n');const siblingPane=await open(sibling.id);assert.equal((await observe(`${siblingPane} .ProseMirror`, "return el.getAttribute('contenteditable');")),'true');checks['rememberedMode']=true;
    for(let cycle=0;cycle<12;cycle++){await open(note.id);await open(sibling.id);}checks['reopenCycles']=12;
    // Hold an actual initialization report, then focus a second real same-file
    // pane. Open readiness must follow the initialized current pane rather than
    // stay pinned to the first, still-live pane. No success is fabricated.
    const moving=await store.createScratch('Moving open readiness','# Moving pane\n'),movingPath=await store.resolveScratch(moving.id),movingUri=vscode.Uri.file(movingPath.filePath);
    holdNextInitialization=true;let movingOpened=false,movingError:unknown;
    const movingPoll=setInterval(()=>observeOpen(moving.id),50);
    const movingOpen=native.openDocument(moving.id).then(()=>{movingOpened=true;},error=>{movingError=error;});
    try{
      await until(()=>!!heldInitialization,'Actual first initialization report held');
      await new Promise(r=>setTimeout(r,100));assert.equal(movingOpened,false);
      await vscode.commands.executeCommand('vscode.openWith',movingUri,'insrc.scratchpad.editor',{viewColumn:vscode.ViewColumn.Beside});
      await until(()=>[...documents.values()].some(p=>p.uri===movingUri.toString()&&p.session!==heldInitialization?.session&&p.panel.active&&incoming.some(m=>m.type==='editor-initialized'&&m.paneSessionId===p.session&&m.success===true)),'Second actual pane initialized and active');
      await movingOpen;assert.ifError(movingError);assert.equal(movingOpened,true);
      assert.equal(await readFile(movingPath.filePath,'utf8'),'# Moving pane\n');
      checks['openFollowsCurrentInitializedPane']={actualSplit:true,heldActualFirstInitialization:true,currentPaneSettled:true,sourceUnchanged:true};
    }finally{holdNextInitialization=false;heldInitialization?.deliver();heldInitialization=undefined;clearInterval(movingPoll);observeOpen(moving.id);}
    assert.equal(await native.deleteDocument(moving.id),'deleted');

    const boundsNote=await store.createScratch('Rejected paste','# Keep bounded text\n'),boundsPath=await store.resolveScratch(boundsNote.id),boundsUri=vscode.Uri.file(boundsPath.filePath);
    const boundsPane=await open(boundsNote.id),boundsDoc=await vscode.workspace.openTextDocument(boundsUri),boundsBefore=boundsDoc.getText();
    await act(`${boundsPane} .ProseMirror h1`,{click:true});
    assert.equal(await observe(`${boundsPane} .ProseMirror`, 'globalThis.__boundedPaste=[];el.addEventListener("paste",event=>globalThis.__boundedPaste.push({trusted:event.isTrusted,length:event.clipboardData?.getData("text/plain").length}),{capture:true,once:true});return document.activeElement===el&&el.getAttribute("contenteditable")==="true";'),true,'Trusted bounded paste starts in the actual editable heading');await clipboardData('text/plain',Buffer.from('x'.repeat(1048577)));
    await act(`${boundsPane} .ProseMirror`,{keys:[{key:'v',ctrl:true}]});
    await until(async()=>String(await observe(`${boundsPane} .scratch-status`, 'return el.textContent;')).includes('not inserted'),'Real over-limit paste refused before becoming local-only text');
    assert.deepEqual(await observe(`${boundsPane} .ProseMirror`,'return globalThis.__boundedPaste;'),[{trusted:true,length:1048577}]);
    assert.equal(boundsDoc.getText(),boundsBefore);assert.equal(boundsDoc.isDirty,false);assert.equal((await recovery.list(boundsUri.toString())).length,0);
    assert.equal((await observe(`${boundsPane} .ProseMirror h1`, 'return el.textContent;')).length,'Keep bounded text'.length);
    await vscode.commands.executeCommand('vscode.openWith',boundsUri,'default');assert.equal(boundsDoc.getText(),boundsBefore);assert.equal(await readFile(boundsPath.filePath,'utf8'),boundsBefore);
    await open(boundsNote.id);checks['rejectedOversizePasteAndFallback']={realClipboard:true,rejectedBeforeInsertion:true,sourceUnchanged:true,cleanNativeDocument:true,noUnstagedDraftLost:true};
    pane=await open(note.id);await act('#insrc-input',{click:true,keys:[{key:'a',ctrl:true},{key:'Backspace'}]});
    const editableSelection=await select(pane);assert.equal(editableSelection.editable,'true');
    await act(`${pane} .ProseMirror`,{keys:[{key:'Tab'},{key:'Enter'}]});
    await until(async()=> (await observe('#insrc-input')).value===editableSelection.text,'Keyboard Send inserted into ready composer');assert.equal(submitted,0);checks['editableKeyboardSend']={exactText:editableSelection.text,noSubmit:true};
    chatPanel!.dispose();await until(()=>!chatPanel,'Chat disposed');holdChatReady=true;
    pane=await open(note.id);await select(pane);await sendClick(pane);await until(()=>!!chatPanel,'Delayed-ready chat opened');chatPanel!.dispose();await until(()=>!chatPanel,'Delayed chat disposed');
    await until(()=>frames.some(m=>m.type==='selection-result'&&!m.sent),'Disposed chat reports failed Send');const retained=await observe(`${pane} .scratch-retained-selection`, 'return {value:el.value,hidden:el.hidden};');assert.equal(retained.value,editableSelection.text);assert.equal(retained.hidden,false);assert.equal(submitted,0);checks['disposedChatSendRetainsCapture']=true;holdChatReady=false;
    // Real OS clipboard paste and Chromium file-drop in the native webview.
    pane=await open(note.id); // Restore the exact native editor after the disposed chat.
    await act(`${pane} .ProseMirror p`,{click:true,keys:[{key:'ArrowLeft'}],afterInputExpression:'return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))));'}); // Collapse the retained selection so its formatting toolbar does not cover the heading.
    await observe(pane, "window.__scratchNativeEvents=[];for(const type of ['paste','drop'])document.addEventListener(type,e=>window.__scratchNativeEvents.push({type, trusted:e.isTrusted, files:(e.clipboardData??e.dataTransfer)?.files.length??0}),true);return true;");
    await act(`${pane} .scratch-content`,{wheel:{deltaY:-10000},afterInputExpression:'return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))));'});
    checks['imagePasteInputPrecondition']=await observe(`${pane} .ProseMirror h1`,"const r=el.getBoundingClientRect(),port=el.closest('.scratch-content');return {heading:r.toJSON(),port:port?.getBoundingClientRect().toJSON(),scrollTop:port?.scrollTop,atPoint:document.elementFromPoint(r.left+8,r.top+r.height/2)?.outerHTML.slice(0,300),active:document.activeElement?.outerHTML.slice(0,180)};");
    await act(`${pane} .ProseMirror h1`,{click:true});await clipboardData('image/png',png);await act(`${pane} .ProseMirror`,{keys:[{key:'v',ctrl:true}]});
    const doc=await vscode.workspace.openTextDocument(uri);await until(()=>doc.getText().includes('assets/'),'Real image paste produced portable source');
    const imageCount=()=> (doc.getText().match(/assets\//g)??[]).length;const afterPaste=imageCount();checks['realImagePaste']=true;
    await act(`${pane} .ProseMirror p`,{dropFile:pickedImage});await until(()=>imageCount()>afterPaste,'Real file-drop produced portable source');checks['realFileDrop']=true;
    const beforePicker=imageCount();await act(`${pane} .ProseMirror p:last-child`,{click:true});await pick(pane,'Insert workspace image',pickedImage);await until(()=>imageCount()>beforePicker,'Actual native image picker inserted image');
    await act(`${pane} .ProseMirror p:last-child`,{click:true});await pick(pane,'Insert workspace link',pickedLink);await until(()=>doc.getText().includes('link%20target.md'),'Actual native workspace picker inserted portable link');
    await act(`${pane} .ProseMirror h1`,{click:true});await clipboardData('text/plain',Buffer.from('https://example.test/native-url'));await act(`${pane} .ProseMirror`,{keys:[{key:'v',ctrl:true}]});await until(()=>doc.getText().includes('https://example.test/native-url'),'Real URL paste inserts a Markdown link');await observe(`${pane} a[href="https://example.test/native-url"]`);
    const linkNote=await store.createScratch('Link input paste','# Link input\n\n[Before](https://old.test)\n'),linkPath=await store.resolveScratch(linkNote.id),linkUri=vscode.Uri.file(linkPath.filePath);
    const linkPane=await open(linkNote.id),linkDoc=await vscode.workspace.openTextDocument(linkUri);
    await act(`${linkPane} .ProseMirror h1`,{click:true,keys:[{key:'End'}],text:' prior edit'});await until(()=>linkDoc.getText().includes('prior edit'),'Link note has an undoable document edit');const linkBefore=linkDoc.getText();
    const openLink=async()=>{await act(`${linkPane} .ProseMirror a`,{click:true});await act(`${linkPane} .ProseMirror a`,{hover:true});
      await until(async()=>{const visible=await observe(`${linkPane} .milkdown-link-preview .link-edit-button`,"const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {visible:r.width>0&&r.height>0&&(hit===el||el.contains(hit)),rect:r.toJSON(),hit:hit?.outerHTML.slice(0,240),preview:el.closest('.milkdown-link-preview')?.outerHTML.slice(0,240)};");checks['linkPreviewInputPrecondition']=visible;return visible.visible;},'Actual visible link editor button after hover');
      await act(`${linkPane} .milkdown-link-preview .link-edit-button`,{mode:'observe',expression:'return true;',screenshot:join(root,'link-preview.png')});
      await act(`${linkPane} .milkdown-link-preview .link-edit-button`,{click:true});};
    const pasteLink=async()=>{await act(`${linkPane} .milkdown-link-edit input`,{click:true,keys:[{key:'a',ctrl:true}]});await clipboardData('text/plain',Buffer.from('https://new.test'));await act(`${linkPane} .milkdown-link-edit input`,{keys:[{key:'v',ctrl:true}]});await until(async()=>(await observe(`${linkPane} .milkdown-link-edit input`)).value==='https://new.test','Native clipboard URL fills the link field');assert.equal(linkDoc.getText(),linkBefore);await act(`${linkPane} .milkdown-link-edit input`,{mode:'observe',expression:'return true;',screenshot:join(root,'link-edit.png')});};
    await openLink();await pasteLink();
    await act(`${linkPane} .milkdown-link-edit input`,{keys:[{key:'z',ctrl:true}]});await new Promise(r=>setTimeout(r,500));assert.equal(linkDoc.getText(),linkBefore,'Textbox Undo cannot undo the prior document edit');
    const textboxAfterUndo=(await observe(`${linkPane} .milkdown-link-edit input`)).value;
    assert.notEqual(textboxAfterUndo,'https://new.test','Textbox Undo changes its own input history');
    await act(`${linkPane} .milkdown-link-edit input`,{keys:[{key:'Z',ctrl:true,shift:true}]});
    await until(async()=>(await observe(`${linkPane} .milkdown-link-edit input`)).value==='https://new.test','Textbox Redo restores its own input history');
    assert.equal(linkDoc.getText(),linkBefore,'Textbox Redo cannot redo a document edit');
    const textboxSaveCount=incoming.filter(m=>m.type==='save'&&linkPane.includes(m.paneSessionId)).length;
    await act(`${linkPane} .milkdown-link-edit input`,{keys:[{key:'s',ctrl:true}]});
    await until(()=>incoming.filter(m=>m.type==='save'&&linkPane.includes(m.paneSessionId)).length===textboxSaveCount+1&&!linkDoc.isDirty,'Textbox Save still routes through the document barrier');
    assert.equal(await readFile(linkPath.filePath,'utf8'),linkBefore);
    const assetsBeforeTextboxPaste=(await readdir(join(sourceRoot,'assets'))).length;
    await clipboardData('image/png',png);await act(`${linkPane} .milkdown-link-edit input`,{click:true,keys:[{key:'v',ctrl:true}]});await new Promise(r=>setTimeout(r,500));
    assert.equal(linkDoc.getText(),linkBefore,'Textbox image paste cannot mutate Markdown');assert.equal((await readdir(join(sourceRoot,'assets'))).length,assetsBeforeTextboxPaste);
    await act(`${linkPane} .milkdown-link-edit input`,{keys:[{key:'Escape'}]});assert.equal(linkDoc.getText(),linkBefore);
    await openLink();await pasteLink();await act(`${linkPane} .milkdown-link-edit input`,{keys:[{key:'Enter'}]});await until(()=>linkDoc.getText().includes('[Before](https://new.test)'),'Only explicit link confirmation edits the source');
    checks['nativeLinkFieldPaste']={realClipboard:true,unchangedBeforeConfirm:true,cancelPreservesSource:true,confirmUpdatesLink:true,imagePastePreservesSource:true,textboxUndoPreservesSource:true,textboxRedoPreservesSource:true,textboxSaveUsesDocumentBarrier:true};
    await until(async()=>(await recovery.list(linkUri.toString())).length===0,'Link edit recovery cleared before failure injection');
    const failureNote=await store.createScratch('Recovery failure','# Keep raw **Markdown**\n'),failurePath=await store.resolveScratch(failureNote.id),failureUri=vscode.Uri.file(failurePath.filePath);
    const failurePane=await open(failureNote.id),failureDoc=await vscode.workspace.openTextDocument(failureUri),failureSource=failureDoc.getText();
    const originalRetain=recovery.retain;
    try{
      recovery.retain=async()=>{throw Object.assign(new Error('fixture recovery disk full'),{code:'ENOSPC'});};
      await act(`${failurePane} .ProseMirror h1`,{click:true,keys:[{key:'End'}],text:' local draft'});
      await until(async()=>await observe(`${failurePane} [aria-label="Reconstruct pending Markdown for copying"]`,'return !el.hidden&&!el.disabled;'),'Native retention failure offers explicit pending recovery');
      const beforeCopy=await recovery.listJournals(failureUri.toString());assert.equal(beforeCopy.problems.length,0);assert.ok(beforeCopy.records.some(record=>record.frames.length>0));
      await act(`${failurePane} [aria-label="Reconstruct pending Markdown for copying"]`,{click:true});
      await until(async()=>{const field=await observe(`${failurePane} .scratch-retained-draft`);return !field.hidden&&String(field.value).includes('local draft');},'Explicit configured recovery reconstructs full raw Markdown');
      assert.deepEqual((await recovery.listJournals(failureUri.toString())).records,beforeCopy.records,'Explicit local copy preserves durable journal');
      const raw=await observe(`${failurePane} .scratch-retained-draft`, 'return {value:el.value,readonly:el.readOnly,visible:!el.hidden};');
      assert.equal(raw.readonly,true);assert.equal(raw.visible,true);const pendingDraft=incoming.findLast(m=>m.type==='journal-draft'&&failurePane.includes(m.paneSessionId))?.draft;assert.ok(pendingDraft);assert.equal(raw.value,pendingDraft.markdown);assert.match(raw.value,/\*\*Markdown.*\*\*/);assert.ok(raw.value.includes('local draft'));
      assert.equal((await observe(`${failurePane} [aria-label="Open this file in the text editor"]`, 'return el.disabled;')),true);
      await act(`${failurePane} [aria-label="Open this file in the text editor"]`,{click:true});
      assert.equal(failureDoc.getText(),failureSource);assert.equal(await readFile(failurePath.filePath,'utf8'),failureSource);assert.equal((await recovery.list(failureUri.toString())).length,0);
      assert.ok([...documents.values()].some(p=>`main[data-pane-session="${p.session}"]`===failurePane));
      await writeFile(join(root,'copied-unapplied-draft.md'),raw.value);
      if(savedQualification){
        await refresh.request({ref:failurePath.ref});await panels.openBrowse();
        await act(`.scratch-delete[data-id="${failureNote.id}"]`,{click:true});
        await until(async()=>String(await observe('#scratch-notice', 'return el.textContent;')).includes('Deletion cancelled'),'ENOSPC row deletion cancelled');
        assert.equal(await readFile(failurePath.filePath,'utf8'),failureSource);assert.equal(failureDoc.getText(),failureSource);assert.equal((await recovery.list(failureUri.toString())).length,0);
        const retainedAfterDelete=await observe(`${failurePane} .scratch-retained-draft`, 'return {value:el.value,visible:!el.hidden};');
        assert.equal(retainedAfterDelete.value,raw.value);assert.equal(retainedAfterDelete.visible,true);
        assert.ok([...documents.values()].some(p=>p.uri===failureUri.toString()));
        checks['failedRecoveryDeleteCancelled']={realBrowseClick:true,injectedENOSPC:true,sourceUnchanged:true,rawMarkdownRetained:true,paneRetained:true};
      }
      checks['failedRecoveryFallback']={injectedENOSPC:true,canonicalUnchanged:true,recoveryEmpty:true,richPaneRetained:true,fallbackDisabled:true,copyIncludesMarkdown:true,explicitReconstruction:true,durableJournalRetained:true};
    }finally{recovery.retain=originalRetain;}

    pane=await open(note.id);
    const assets=await readdir(join(sourceRoot,'assets'));assert.ok(assets.length>=3);let exactImages=0;for(const file of assets){const bytes=await readFile(join(sourceRoot,'assets',file));assert.deepEqual(bytes.subarray(0,8),png.subarray(0,8));if(bytes.equals(png))exactImages++;}assert.ok(exactImages>=2,'Picked and dropped files retain original bytes');
    const trustedEvents=await observe(pane, 'return window.__scratchNativeEvents;');assert.ok(trustedEvents.some((e:any)=>e.type==='paste'&&e.trusted&&e.files===1));assert.ok(trustedEvents.some((e:any)=>e.type==='drop'&&e.trusted&&e.files===1));checks['trustedNativeEvents']=trustedEvents;
    assert.doesNotMatch(doc.getText(),/blob:|vscode-webview:|vscode-resource:/);checks['realPasteDropAndPickers']={assetCount:assets.length,portable:true,workspaceLink:true,urlPaste:true};
    const beforeFailure=doc.getText(),beforeFailureAssets=(await readdir(join(sourceRoot,'assets'))).length;
    const beforeCancel=frames.length;await act(`${pane} [aria-label="Insert workspace image"]`,{click:true});await act('.quick-input-widget .quick-input-box input',{keys:[{key:'Escape'}]});
    await until(()=>frames.slice(beforeCancel).some(f=>f.type==='asset-result'&&f.href===''),'Real picker cancellation');assert.equal(doc.getText(),beforeFailure);
    const invalidImage=join(workspace,'invalid.png');await writeFile(invalidImage,'not image bytes');const errors=frames.filter(f=>f.type==='action-error').length;await pick(pane,'Insert workspace image',invalidImage);
    await until(()=>frames.filter(f=>f.type==='action-error').length>errors,'Actual picked invalid image is refused');assert.equal(doc.getText(),beforeFailure);assert.equal((await readdir(join(sourceRoot,'assets'))).length,beforeFailureAssets);checks['realPickerCancelAndInvalidImageNoMutation']=true;
    chatHost.open();await until(()=>!!chatTarget&&!chatTarget.disposed(),'Live chat opened for native save refresh');await chatTarget!.ready();const menuBeforeSave=chatPosts.filter(m=>m?.payload?.type==='scratch-list').length;assert.equal(await doc.save(),true);await until(()=>chatPosts.filter(m=>m?.payload?.type==='scratch-list').length>menuBeforeSave,'Native save refreshed real menu');
    await until(async()=>await observe(pane, "const images=[...document.querySelectorAll('.scratch-owned-image img')];return images.length>0&&images.every(i=>i.complete&&i.naturalWidth===1);"),'Native image bytes render successfully');
    const policy=await observe(pane, "return {csp:document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]')?.content,rawInputs:document.querySelectorAll('.image-edit input').length,resizeControls:document.querySelectorAll('.image-resize-handle').length,images:[...document.querySelectorAll('.scratch-owned-image img')].map(i=>({src:i.src,width:i.naturalWidth}))};");assert.match(policy.csp,/connect-src 'none'/);assert.equal(policy.rawInputs,0);assert.equal(policy.resizeControls,0);assert.ok(policy.images.every((i:any)=>i.src.startsWith('https://')&&i.src.includes('.vscode-cdn.net/')));checks['productionCspLocalImages']=policy;
    // A real large DOM selection exercises the host cap before composer insertion.
    const large=await store.createScratch('Large selection','# Large\n\n'+'😀'.repeat(20000)+'\n');const largePane=await open(large.id);await select(largePane);await sendClick(largePane);await until(()=>!!chatPanel,'Large Send opens chat');await until(async()=>Buffer.byteLength((await observe('#insrc-input')).value??'','utf8')===65535,'Composer cap keeps complete emoji within UTF-8 budget');const capped=(await observe('#insrc-input')).value;assert.ok(capped.endsWith('…'));assert.equal(submitted,0);checks['composerCap']={bytes:Buffer.byteLength(capped),endsWithEllipsis:true,noSubmit:true};
    await act('#insrc-scratch',{click:true});await until(async()=>await observe('#insrc-scratchmenu', `return !!el.querySelector('[data-id="${note.id}"]');`),'Actual chat menu contains note before deletion');
    // Native deletion uses actual browse buttons and the same host boundary.
    pane=await open(note.id);
    await vscode.commands.executeCommand('vscode.openWith',uri,SCRATCH_EDITOR_VIEW_TYPE,vscode.ViewColumn.Beside);
    await until(()=>[...documents.values()].filter(p=>p.uri===uri.toString()).length>=2,'Exact URI open across multiple groups');
    await until(()=>[...documents.values()].filter(p=>p.uri===uri.toString()).every(p=>incoming.some(m=>m.type==='editor-initialized'&&m.paneSessionId===p.session&&m.success===true)),'All split panes initialized before clean delete');
    const unrelatedUri=vscode.Uri.file(join(workspace,'unrelated.md'));await writeFile(unrelatedUri.fsPath,'# Keep unrelated tab\n');const unrelated=await vscode.workspace.openTextDocument(unrelatedUri);await vscode.window.showTextDocument(unrelated,{viewColumn:vscode.ViewColumn.Beside,preview:false});
    await panels.openBrowse();await act(`.scratch-delete[data-id="${note.id}"]`,{click:true});await until(()=>browseIncoming.some(m=>m?.payload?.type==='scratch-delete'&&m.payload.id===note.id),'Actual browse delete click reached host');
    // The note was saved above, so this clean deletion closes every exact-URI tab.
    await until(async()=>readFile(resolved.filePath).then(()=>false,()=>true),'Clean browse delete unlinked note');assert.equal([...documents.values()].filter(p=>p.uri===uri.toString()).length,0);
    assert.ok(vscode.window.tabGroups.all.some(g=>g.tabs.some(t=>t.input instanceof vscode.TabInputText&&t.input.uri.toString()===unrelatedUri.toString())));
    const listState=await observe('#scratch-cards', `return [...el.querySelectorAll('.scratch-card[data-id]')].map(r=>r.dataset.id);`);assert.ok(!listState.includes(note.id));
    const menuState=await observe('#insrc-scratchmenu', `return !!el.querySelector('[data-id="${note.id}"]');`);assert.equal(menuState,false);
    // Source unlink and list invalidation precede the action's final response.
    // Finish this real UI action before starting the next sequential scenario;
    // otherwise its row/focus reconciliation races the next editor's opening.
    await until(async()=>await observe('#scratch-notice','return el.textContent;')==='Note deleted.','Clean browse deletion UI action completed');
    checks['cleanBrowseDelete']={allMatchingGroupsClosed:true,unrelatedTabRetained:true,browseAndMenuRefreshed:true,finalUiActionCompleted:true};
    // Dirty cancellation is observable through the real browse control.
    const dirty=await store.createScratch('Dirty cancellation','# Dirty\n');const dirtyResolved=await store.resolveScratch(dirty.id);const dirtyPane=await open(dirty.id);await vscode.commands.executeCommand('workbench.action.evenEditorWidths');await act(`${dirtyPane} .ProseMirror h1`,{click:true,text:'Retain dirty '});const dirtyDoc=await vscode.workspace.openTextDocument(vscode.Uri.file(dirtyResolved.filePath));await until(()=>dirtyDoc.isDirty,'Actual dirty edit');await refresh.request();await panels.openBrowse();const beforeWarnings=warnings.length;await act(`.scratch-delete[data-id="${dirty.id}"]`,{click:true});await until(()=>warnings.length>beforeWarnings,'Dirty native delete cancelled');assert.match(dirtyDoc.getText(),/Retain dirty/);assert.ok(await readFile(dirtyResolved.filePath));checks['dirtyDeleteCancelled']=true;
    // A delete queued behind an actual renderer edit must drain then cancel
    // on native dirty state, retaining both canonical text and on-disk source.
    const pending=await store.createScratch('Pending cancellation','# Pending\n'),pendingResolved=await store.resolveScratch(pending.id),pendingUri=vscode.Uri.file(pendingResolved.filePath);
    const pendingPane=await open(pending.id);let release!:()=>void;const gate={hit:false,promise:new Promise<void>(r=>{release=r;}),resolve:()=>release()};applyHold=gate;
    await act(`${pendingPane} .ProseMirror h1`,{click:true,text:'Pending retained '});await until(()=>gate.hit,'Native apply held');
    const deleting=native.deleteDocument(pending.id);await tick();assert.equal(await readFile(pendingResolved.filePath,'utf8'),'# Pending\n');gate.resolve();applyHold=undefined;
    assert.equal(await deleting,'cancelled');const pendingDoc=await vscode.workspace.openTextDocument(pendingUri);assert.match(pendingDoc.getText(),/Pending retained/);assert.ok(pendingDoc.isDirty);assert.equal(await readFile(pendingResolved.filePath,'utf8'),'# Pending\n');checks['pendingDeleteCancelled']=true;
    if(savedQualification){
      const validating=await store.createScratch('Validation cancellation','# Validating retained source\n'),validatingPath=await store.resolveScratch(validating.id),validatingUri=vscode.Uri.file(validatingPath.filePath);
      await refresh.request({ref:validatingPath.ref});const validatingPane=await open(validating.id),validatingDoc=await vscode.workspace.openTextDocument(validatingUri);
      const beforeProof=proof.events.length, originalValidating=await readFile(validatingPath.filePath,'utf8');proof.hold();
      try{
        await act(`${validatingPane} .ProseMirror`,{expression:'el.focus();const range=document.createRange();range.selectNodeContents(el);range.collapse(false);getSelection().removeAllRanges();getSelection().addRange(range);return true;',text:' pending_validation_draft'});
        await until(()=>proof.events.slice(beforeProof).some(e=>e.phase==='result'&&e.allowed===true),'Actual independent validation result held before admission');
        assert.equal(proof.events.slice(beforeProof).some(e=>e.phase==='accept'),false);assert.equal(validatingDoc.isDirty,false);
        const retainedBeforeDelete=await recovery.list(validatingUri.toString());assert.ok(retainedBeforeDelete.some(r=>r.draft.markdown.includes('pending_validation_draft')));
        await panels.openBrowse();await act(`.scratch-delete[data-id="${validating.id}"]`,{click:true});
        await until(()=>browseIncoming.some(m=>m?.payload?.type==='scratch-delete'&&m.payload.id===validating.id),'Actual pending-validation row delete reached host');
        assert.equal(await readFile(validatingPath.filePath,'utf8'),originalValidating);assert.equal(validatingDoc.isDirty,false);assert.equal(proof.events.slice(beforeProof).some(e=>e.phase==='accept'),false);
        proof.release();
        await until(async()=>String(await observe('#scratch-notice', 'return el.textContent;')).includes('Deletion cancelled'),'Pending-validation delete cancelled after real proof completion');
        await until(()=>validatingDoc.isDirty&&validatingDoc.getText().includes('pending_validation_draft'),'Pending validated draft remains in native document');
        assert.equal(await readFile(validatingPath.filePath,'utf8'),originalValidating);
        checks['pendingValidationDeleteCancelled']={realBrowseClick:true,validationResultHeldBeforeAdmission:true,sourceUnchangedWhilePending:true,sourceUnchangedAfterCancel:true,nativeDraftRetained:true,proof:proof.events.slice(beforeProof)};
      }finally{proof.release();}
    }
    const recovered=await store.createScratch('Recovery cancellation','# Recovery\n'),recoveredPath=await store.resolveScratch(recovered.id),recoveredUri=vscode.Uri.file(recoveredPath.filePath);
    await recovery.retain(recoveredUri.toString(),{type:'draft',paneSessionId:'recovery_probe',draftSeq:1,editId:'edit_1',baseVersion:1,baseDigest:scratchDigest('# Recovery\n'),markdown:'# Retained recovery\n'});
    await open(recovered.id);assert.equal(await native.deleteDocument(recovered.id),'cancelled');assert.equal(await readFile(recoveredPath.filePath,'utf8'),'# Recovery\n');assert.equal((await recovery.list(recoveredUri.toString()))[0]?.draft.markdown,'# Retained recovery\n');checks['recoveryDeleteCancelled']=true;
    // Real filesystem failure after clean close; no injected delete result.
    const failed=await store.createScratch('Unlink failure','# Unlink stays\n'),failedPath=await store.resolveScratch(failed.id),failedUri=vscode.Uri.file(failedPath.filePath);await open(failed.id);
    await chmod(sourceRoot,0o500);
    try{await assert.rejects(native.deleteDocument(failed.id),/EACCES|permission denied/);}finally{await chmod(sourceRoot,0o700);}
    assert.equal(await readFile(failedPath.filePath,'utf8'),'# Unlink stays\n');assert.ok([...documents.values()].some(p=>p.uri===failedUri.toString()));checks['unlinkFailureReopenedSameFile']=true;
    const creates={chat:chatCreates,browse:browseCreates};chatPanel?.dispose();browsePanel?.dispose();await until(()=>!chatPanel,'Closed real chat');
    assert.equal(await dirtyDoc.save(),true);await refresh.request();assert.deepEqual({chat:chatCreates,browse:browseCreates},creates);assert.equal(chatPanel,undefined);checks['saveRefreshWithDisposedUiNoReopen']=true;
    const lastPane=await open(failed.id);await act(`${lastPane} [aria-label="Lock scratchpad"]`,{click:true});await until(()=>stored===true,'Locked preference remembered');
    const locked=await store.createScratch('Remembered locked mode','# Locked new pane\n');const lockedPane=await open(locked.id);assert.equal(await observe(`${lockedPane} .ProseMirror`, "return el.getAttribute('contenteditable');"),'false');checks['rememberedMode']={editableNewPane:true,lockedNewPane:true};
    if(savedQualification){const integration:Record<string,unknown>={};checks['savedDaemonIntegration']=integration;await savedListNativeChecks({store,panels,native,refresh,chatHost,open,act,holdBrowseReply:models.holdBrowseReply,setTitlePrompt:prompt=>{titlePrompt=prompt;},calls:models.calls,checks:integration});}
    if(process.env['INSRC_NATIVE_FIND_TESTS']==='1')checks['nativeFind']=await nativeFindChecks({store,native,open,act,incoming,proof,
      prepareSend:async()=>{holdChatReady=true;chatPanel?.dispose();await until(()=>!chatPanel,'Cold Find Send chat closed');},
      releaseSend:()=>{holdChatReady=false;chatTarget?.markReady();},
      reveal:pane=>{const session=pane.match(/data-pane-session="([^"]+)"/)![1]!;documents.get(session)!.panel.reveal();},submitted:()=>submitted});
    completed=true;await evidence(true);
  } catch(error){
    let rendererFailureDiagnostics:unknown;
    try {
      const active=[...documents.values()].find(p=>p.panel.active);
      if(active){const selector=`main[data-pane-session="${active.session}"]`,identity=await act(selector,{mode:'observe',expression:'return true;'});rendererFailureDiagnostics=(await act(selector,{mode:'observe',contextFence:identity.contextFence,expression:"return {status:document.querySelector('.scratch-status')?.textContent,renderedCharacters:document.querySelector('.ProseMirror')?.textContent?.length,geometry:[...document.querySelectorAll('.ProseMirror,.ProseMirror h1,.scratch-day-toggle')].map(n=>({tag:n.tagName,text:n.textContent?.slice(0,80),rect:n.getBoundingClientRect().toJSON(),padding:getComputedStyle(n).padding,display:getComputedStyle(n).display})),viewport:{width:innerWidth,height:innerHeight},probe:globalThis.__scratchIdleProbe};"})).value;}
    }catch(cause){rendererFailureDiagnostics={unavailable:String(cause)};}
    await evidence(false,{rendererFailureDiagnostics,error:String(error),stack:error instanceof Error?error.stack:undefined,frames:frames.slice(-30),incoming:incoming.slice(-30),chatIncoming:chatIncoming.slice(-10),browseIncoming,activeTextEditor:vscode.window.activeTextEditor?.document.uri.toString(),activeGroup:{column:vscode.window.tabGroups.activeTabGroup.viewColumn,input:vscode.window.tabGroups.activeTabGroup.activeTab?.input},nativePanes:[...documents.values()].map(p=>({uri:p.uri,column:p.panel.viewColumn,active:p.panel.active})),tabGroups:vscode.window.tabGroups.all.map(g=>({column:g.viewColumn,tabs:g.tabs.map(t=>({input:t.input,dirty:t.isDirty}))})),documents:vscode.workspace.textDocuments.map(d=>({uri:d.uri.toString(),dirty:d.isDirty,text:d.getText()}))});throw error;}
  finally {
    proof.release();applyHold?.resolve();clipboard?.kill();saved.dispose();refresh.dispose();chatHost.dispose();panels.dispose();models.dispose();await native.dispose();proof.dispose();
    if(completed)for(const item of await store.listScratches()){const path=await store.resolveScratch(item.id);const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(path.filePath));await vscode.window.showTextDocument(doc);await vscode.commands.executeCommand('workbench.action.files.revert');}
    for(const{panel}of documents.values())panel.dispose();
  }
}
