import { writeFile } from 'node:fs/promises';
/** Development-test instrumentation for this run's isolated Electron window. */
export async function focusNativeScratchEditor(port: number, _title: string, options: { action?: 'save' | 'undo' | 'redo'; expectedText?: string; insertText?: string } = {}): Promise<{ text: string; editable: string; status: string }> {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json() as { type: string; webSocketDebuggerUrl?: string }[];
  const target = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!target?.webSocketDebuggerUrl) throw new Error('No isolated VS Code page target');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => { socket.addEventListener('open', () => resolve(), { once: true }); socket.addEventListener('error', () => reject(new Error('DevTools connection failed')), { once: true }); });
  let id = 0;
  const pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  const contexts: { id: number; sessionId?: string }[] = [];
  socket.addEventListener('message', event => {
    const msg = JSON.parse(String(event.data));
    if (msg.method === 'Runtime.executionContextCreated') contexts.push({ id: msg.params.context.id, ...(msg.sessionId ? { sessionId: msg.sessionId } : {}) });
    if (msg.id) { const request = pending.get(msg.id); pending.delete(msg.id); if (msg.error) request?.reject(new Error(msg.error.message)); else request?.resolve(msg.result); }
  });
  const call = (method: string, params: unknown = {}, sessionId?: string): Promise<any> => new Promise((resolve, reject) => { const next = ++id; pending.set(next, { resolve, reject }); socket.send(JSON.stringify({ id: next, method, params, ...(sessionId ? { sessionId } : {}) })); });
  try {
    await call('Page.bringToFront');
    await call('Runtime.enable');
    const { targetInfos } = await call('Target.getTargets');
    for (const info of targetInfos) if (info.type === 'iframe') {
      const { sessionId } = await call('Target.attachToTarget', { targetId: info.targetId, flatten: true });
      await call('Runtime.enable', {}, sessionId);
    }
    let diagnostic: unknown = { contexts: contexts.length };
    for (let i = 0; i < 100; i++) {
      for (const context of [...contexts]) {
        const probe = `(() => { const el = document.querySelector('.scratch-pane .ProseMirror[contenteditable="true"]'); if (!el) return null; const block = el.querySelector('h1,h2,h3,p,li') ?? el; const r = block.getBoundingClientRect(); return { text: el.textContent, editable: el.getAttribute('contenteditable'), status: document.querySelector('.scratch-status')?.textContent ?? '', x: r.x, y: r.y, width: r.width, height: r.height, scale: window.devicePixelRatio }; })()`;
        const result = await call('Runtime.evaluate', { contextId: context.id, returnByValue: true, expression: probe }, context.sessionId).catch(() => undefined);
        const value = result?.result?.value;
        if (value) diagnostic = { value, context };
        if (!value || options.expectedText && !value.text.includes(options.expectedText)) continue;
        const point = { x: (value.x + Math.min(20, value.width / 2)) * value.scale, y: (value.y + Math.min(20, value.height / 2)) * value.scale, button: 'left', clickCount: 1 };
        await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...point }, context.sessionId);
        await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point }, context.sessionId);
        await new Promise(r => setTimeout(r, 100));
        const focused = await call('Runtime.evaluate', { contextId: context.id, returnByValue: true, expression: `({ inside: !!document.querySelector('.scratch-pane .ProseMirror')?.contains(document.activeElement), hasFocus: document.hasFocus(), active: document.activeElement?.tagName, className: document.activeElement?.className })` }, context.sessionId);
        diagnostic = { value, context, point, focused: focused.result.value };
        if (focused.result.value?.inside && focused.result.value?.hasFocus) {
          if (options.action) {
            const key = options.action === 'save' ? 's' : options.action === 'redo' ? 'Z' : 'z';
            const code = options.action === 'save' ? 'KeyS' : 'KeyZ';
            const virtual = options.action === 'save' ? 83 : 90;
            const modifiers = options.action === 'redo' ? 10 : 2;
            await call('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual, modifiers }, context.sessionId);
            await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual, modifiers }, context.sessionId);
          }
          if (options.insertText !== undefined) await call('Input.insertText', { text: options.insertText }, context.sessionId);
          return { text: value.text, editable: value.editable, status: value.status };
        }
      }
      await new Promise(r => setTimeout(r, 50));
    }
    const evidence = process.env['INSRC_NATIVE_EVIDENCE'];
    if (evidence) { const shot = await call('Page.captureScreenshot', { format: 'png' }); await writeFile(`${evidence}.png`, Buffer.from(shot.data, 'base64')); }
    throw new Error(`Native view focus was not confirmed: ${JSON.stringify(diagnostic)}`);
  } finally { socket.close(); }
}

/** Real native renderer input for authoring tests. Expressions inspect/select
 * actual DOM; keyboard, mouse, paste and file-drop use Chromium input events. */
export async function nativeBrowserAction(port: number, selector: string, options: {
  mode?: 'action' | 'observe'; contextFence?: string;
  wheel?: { deltaY: number };
  dragText?: { anchor: number; head: number };
  inputGuard?: 'focus' | 'editable';
  expression?: string; afterInputExpression?: string; profilePath?: string | undefined; click?: boolean; hover?: boolean; text?: string; imeText?: string | undefined; keys?: { key: string; ctrl?: boolean; shift?: boolean }[]; afterTextKeys?: { key: string; ctrl?: boolean; shift?: boolean }[]; dropFile?: string; timeoutMs?: number; screenshot?: string;
} = {}): Promise<any> {
  const observing = options.mode === 'observe';
  if (observing && (options.click || options.dragText || options.hover || options.wheel || options.dropFile || options.text !== undefined || options.imeText !== undefined ||
    options.keys?.length || options.afterTextKeys?.length || options.afterInputExpression || options.profilePath || options.inputGuard)) throw new Error('Observation cannot deliver input or profile a renderer');
  const requestMs=options.timeoutMs??5000;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(requestMs) })).json() as {type:string;webSocketDebuggerUrl?:string}[];
  const target = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl); if (!target?.webSocketDebuggerUrl) throw new Error('No native page');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve,reject) => { const timer = setTimeout(() => reject(new Error('Native debugger open timeout')),requestMs); socket.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('Native debugger failed'));},{once:true}); }).catch(error=>{try{socket.close();}catch{/* preserve the connection error */}throw error;});
  let id=0; const contexts:{id:number;uniqueId:string;sessionId?:string}[]=[], pending=new Map<number,{resolve:(x:any)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}>();
  socket.addEventListener('message',e=>{
    const m=JSON.parse(String(e.data));
    if(m.method==='Runtime.executionContextCreated')contexts.push({id:m.params.context.id,uniqueId:m.params.context.uniqueId,...(m.sessionId?{sessionId:m.sessionId}:{})});
    if(m.method==='Runtime.executionContextDestroyed'||m.method==='Runtime.executionContextsCleared'){
      for(let i=contexts.length-1;i>=0;i--){const context=contexts[i]!;if(context.sessionId===m.sessionId&&(m.method==='Runtime.executionContextsCleared'||context.id===m.params.executionContextId))contexts.splice(i,1);}
    }
    if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(p){clearTimeout(p.timer);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);}}
  });
  const call=(method:string,params:unknown={},sessionId?:string):Promise<any>=>new Promise((resolve,reject)=>{const next=++id;const timer=setTimeout(()=>{pending.delete(next);reject(new Error(`Native ${method} timeout`));},requestMs);pending.set(next,{resolve,reject,timer});socket.send(JSON.stringify({id:next,method,params,...(sessionId?{sessionId}:{})}));});
  try {
    if (!observing) await call('Page.bringToFront');
    await call('Runtime.enable');
    const attached=new Set<string>();
    const attachFrames=async()=>{const{targetInfos}=await call('Target.getTargets');for(const info of targetInfos)if(info.type==='iframe'&&!attached.has(info.targetId)){try{const{sessionId}=await call('Target.attachToTarget',{targetId:info.targetId,flatten:true});await call('Runtime.enable',{},sessionId);attached.add(info.targetId);}catch{/* a disposed frame is not the requested UI */}}};
    for(let n=0;n<100;n++) {
      if(n%5===0)await attachFrames();
      for(const context of [...contexts]) {
        if(observing&&(!context.uniqueId||options.contextFence&&context.uniqueId!==options.contextFence))continue;
        const identity=observing?{uniqueContextId:context.uniqueId}:{contextId:context.id};
        const found=await call('Runtime.evaluate',{...identity,returnByValue:true,awaitPromise:true,expression:`(async()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return null;if(${Boolean(options.click||options.hover||options.dropFile)}){const before=el.getBoundingClientRect();if(before.top<0||before.bottom>innerHeight||before.left<0||before.right>innerWidth){el.scrollIntoView({block:'center',inline:'center'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}}const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};})()`},context.sessionId).catch(error=>{if(observing&&options.contextFence)throw error;return undefined;});
        const rect=found?.result?.value;if(!rect || ((options.click||options.hover||options.dropFile)&&(!rect.width||!rect.height)))continue;
        const evaluate=async(expression:string)=>{const r=await call('Runtime.evaluate',{...identity,returnByValue:true,awaitPromise:true,expression:`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return null;${expression}})()`},context.sessionId);if(r.exceptionDetails)throw new Error(r.exceptionDetails.text+JSON.stringify(r.exceptionDetails.exception));return r.result?.value;};
        if(observing){
          try{
            const value=await evaluate(options.expression??'return {text:el.textContent,value:el.value,focused:document.activeElement===el};');
            if(options.screenshot){const shot=await call('Page.captureScreenshot',{format:'png'});await writeFile(options.screenshot,Buffer.from(shot.data,'base64'));}
            return {value,contextFence:context.uniqueId};
          }
          catch(error){
            // An unfenced observation may race initial navigation between its
            // existence probe and evaluation. No input was delivered to retry.
            if(!options.contextFence&&error instanceof Error&&/uniqueContextId not found|Cannot find context with specified id|Execution context was destroyed/.test(error.message))continue;
            throw error;
          }
        }
        const point=options.click ? await evaluate(`
          const candidates=[];
          const add=r=>{if(r.width>0&&r.height>0){candidates.push({x:r.left+Math.min(8,r.width/2),y:r.top+r.height/2});candidates.push({x:r.left+r.width/2,y:r.top+r.height/2});}};
          // Code text geometry excludes the toolbar and language popup. Never click a covered surface.
          const lines=el.matches('.cm-content')?[...el.querySelectorAll('.cm-line')]:el.matches('.ProseMirror')?[...el.querySelectorAll(':scope > h1,:scope > h2,:scope > h3,:scope > p,:scope > ul > li')]:[];
          if(lines.length)for(const line of lines)add(line.getBoundingClientRect());else for(const r of el.getClientRects())add(r);
          for(const p of candidates){if(p.x<0||p.y<0||p.x>=innerWidth||p.y>=innerHeight)continue;const hit=document.elementFromPoint(p.x,p.y);if(hit&&(hit===el||el.contains(hit)))return p;}
          throw Error('Input target is covered or not visible: '+el.outerHTML.slice(0,180));
        `) : {x:rect.x+Math.min(20,rect.width/2),y:rect.y+Math.min(12,rect.height/2)};
        if(options.click&&(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y)))continue; // target changed before input; no input was delivered
        if(options.hover)await call('Input.dispatchMouseEvent',{type:'mouseMoved',...point},context.sessionId);
        if(options.wheel)await call('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:options.wheel.deltaY},context.sessionId);
        if(options.click){await call('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1},context.sessionId);await call('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1},context.sessionId);}
        let value;
        try { value=options.expression?await evaluate(options.expression):await evaluate('return {text:el.textContent,value:el.value,focused:document.activeElement===el};'); }
        catch(error){
          // Only a command rejected for a missing context BEFORE input can be
          // retried. Mouse/key/paste actions are never replayed after a race.
          if(!options.click&&!options.hover&&error instanceof Error&&error.message==='Cannot find context with specified id')continue;
          throw error;
        }
        const inputGuard=options.inputGuard??(options.text!==undefined||options.imeText!==undefined?'editable':options.keys?.length?'focus':undefined);
        if(inputGuard)await evaluate(`let active=document.activeElement;while(active?.shadowRoot?.activeElement)active=active.shadowRoot.activeElement;
          const form=el.closest('button,input,textarea,select'),code=el.closest('.cm-content');
          const owns=active&&(active===el||el.contains(active)||(!form&&(code?code===active:el.closest('.ProseMirror')===active)));
          if(!document.hasFocus()||!owns)throw Error('Input focus precondition failed: '+JSON.stringify({selector:${JSON.stringify(selector)},active:active?.outerHTML.slice(0,220)}));
          if(${inputGuard==='editable'}&&(!(active instanceof HTMLElement)||active.matches(':disabled,[readonly]')||!active.isContentEditable&&!active.matches('input,textarea')))throw Error('Input editability precondition failed');return true;`);
        if(options.dragText){
          const points=await evaluate(`const endpoints=${JSON.stringify(options.dragText)};const locate=offset=>{const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){if(offset<=node.textContent.length){const range=document.createRange();range.setStart(node,offset);range.collapse(true);const rect=range.getBoundingClientRect();if(!rect.height)throw new Error('Text drag endpoint is not visible');return {x:rect.x+0.25,y:rect.y+rect.height/2};}offset-=node.textContent.length;}throw new Error('Text drag endpoint outside DOM');};return {from:locate(endpoints.anchor),to:locate(endpoints.head)};`);
          await call('Input.dispatchMouseEvent',{type:'mouseMoved',...points.from},context.sessionId);
          await call('Input.dispatchMouseEvent',{type:'mousePressed',...points.from,button:'left',clickCount:1},context.sessionId);
          for(let step=1;step<=8;step++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:points.from.x+(points.to.x-points.from.x)*step/8,y:points.from.y+(points.to.y-points.from.y)*step/8,button:'left',buttons:1},context.sessionId);
          await call('Input.dispatchMouseEvent',{type:'mouseReleased',...points.to,button:'left',clickCount:1},context.sessionId);
        }
        const dispatchKeys=async(keys:NonNullable<typeof options.keys>)=>{for(const key of keys) {
          const name=key.key, code=name===' '?'Space':name.length===1?`Key${name.toUpperCase()}`:name;
          const special:Record<string,number>={PageUp:33,PageDown:34,Home:36,End:35,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,Backspace:8,Delete:46,Enter:13,Tab:9,Escape:27,' ':32};
          const virtual=special[name]??name.toUpperCase().charCodeAt(0);
          const modifiers=(key.ctrl?2:0)+(key.shift?8:0);
          await call('Input.dispatchKeyEvent',{type:'keyDown',key:name,code,windowsVirtualKeyCode:virtual,nativeVirtualKeyCode:virtual,modifiers,...(!key.ctrl&&(name==='Enter'||name===' ')?{text:name==='Enter'?'\r':' ',unmodifiedText:name==='Enter'?'\r':' '}:{})},context.sessionId);
          await call('Input.dispatchKeyEvent',{type:'keyUp',key:name,code,windowsVirtualKeyCode:virtual,nativeVirtualKeyCode:virtual,modifiers},context.sessionId);
        }};
        if(options.profilePath){await call('Profiler.enable',{},context.sessionId);await call('Profiler.setSamplingInterval',{interval:500},context.sessionId);await call('Profiler.start',{},context.sessionId);}
        await dispatchKeys(options.keys??[]);
        // Real renderer composition, not a script-created CompositionEvent.
        // Protocol: ChromeDevTools/devtools-protocol pdl/domains/Input.pdl.
        if(options.imeText!==undefined)await call('Input.imeSetComposition',{text:options.imeText,selectionStart:options.imeText.length,selectionEnd:options.imeText.length},context.sessionId);
        if(options.text!==undefined)await call('Input.insertText',{text:options.text},context.sessionId);
        await dispatchKeys(options.afterTextKeys??[]);
        if(options.dropFile){const data={items:[],files:[options.dropFile],dragOperationsMask:1};for(const type of ['dragEnter','dragOver','drop'])await call('Input.dispatchDragEvent',{type,...point,data},context.sessionId);}
        if(options.screenshot){const shot=await call('Page.captureScreenshot',{format:'png'});await writeFile(options.screenshot,Buffer.from(shot.data,'base64'));}
        const output=options.afterInputExpression ? await evaluate(options.afterInputExpression) : value;
        if(options.profilePath){const profile=await call('Profiler.stop',{},context.sessionId);await writeFile(options.profilePath,JSON.stringify(profile));}
        return output;
      }
      await new Promise(r=>setTimeout(r,30));
    }
    throw new Error(`Native selector not found: ${selector}`);
  } finally {for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('Native debugger closed'));}pending.clear();socket.close();}
}
