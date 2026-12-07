import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { qaBrowserFixture, click, key, until } from './qa-widget-browser-fixture.js';
import { qaEvidence, writeQaEvidence, maximumQaRequest } from './qa-widget-evidence.js';
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));

test('real browser interactions preserve keyboard focus drafts and terminal outcomes',async()=>{
 const f=await qaBrowserFixture({store:port=>({read:i=>port.read(i),async mutate(c){await pause(70);return port.mutate(c);}})});try{
 await click(f,'.insrc-qa [role=tab]');await key(f,'ArrowRight','ArrowRight',39);assert.equal(await f.evaluate('document.activeElement.getAttribute("role")'),'tab');assert.match(await f.evaluate('document.activeElement.textContent'),/Choose options/);await key(f,'Home','Home',36);await key(f,'Tab','Tab',9);assert.equal(await f.evaluate('document.activeElement.type'),'radio');await key(f,' ','Space',32);await key(f,'ArrowDown','ArrowDown',40);
 await until(async()=>(await f.record()).draft.answers.some(a=>a.value.type==='boolean'&&!a.value.value),'keyboard false saved');
 await click(f,'.insrc-qa button[title="Submit group"]');await until(async()=>await f.evaluate('document.activeElement.type==="checkbox"&&document.activeElement.getAttribute("aria-invalid")==="true"'),'first invalid question focus');
 await key(f,' ','Space',32);await until(async()=>(await f.record()).draft.answers.some(a=>a.value.type==='multiple'&&a.value.optionIds[0]==='a'),'keyboard checkbox saved');
 await click(f,'.insrc-qa [role=tab]:nth-child(3)');await click(f,'.insrc-qa [role=tabpanel]:nth-child(3) textarea');
 await f.rpc('Input.insertText',{text:'first\nsecond\n'+('long line\n'.repeat(20))});
 await f.evaluate('window.qaEditor=document.activeElement;window.qaIme=[];qaEditor.addEventListener("compositionstart",()=>qaIme.push("start"));qaEditor.addEventListener("compositionend",()=>qaIme.push("end"));qaEditor.setSelectionRange(2,2);qaEditor.scrollTop=40;');
 await f.rpc('Input.imeSetComposition',{text:'に',selectionStart:1,selectionEnd:1});await f.rpc('Input.insertText',{text:'日本語'});
 const visible=await f.evaluate('({value:qaEditor.value,start:qaEditor.selectionStart,end:qaEditor.selectionEnd,scroll:qaEditor.scrollTop,ime:qaIme.slice()})');assert.ok(visible.ime.includes('start')&&visible.ime.includes('end'));
 await until(async()=>(await f.record()).draft.answers.some(a=>a.value.type==='text'&&a.value.text===visible.value),'composed final text saved');await f.settle();
 assert.deepEqual(await f.evaluate('({same:qaEditor===document.activeElement,start:qaEditor.selectionStart,end:qaEditor.selectionEnd,scroll:qaEditor.scrollTop})'),{same:true,start:visible.start,end:visible.end,scroll:visible.scroll});
 await f.rpc('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});await f.rpc('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await key(f,'Escape','Escape',27);assert.equal(f.actions.filter(a=>a.type==='qa-resolve').length,1); // only the earlier invalid explicit Submit
 assert.equal((await f.record()).phase,'pending');
 await click(f,'.insrc-qa button[title="Submit group"]');await until(async()=>(await f.record()).phase==='resolved','submitted terminal');assert.equal(f.runs,0);assert.equal(f.decisions,0);assert.deepEqual(f.errors,[]);
 assert.equal(await f.evaluate('Array.from(document.querySelectorAll(".insrc-qa input,.insrc-qa textarea")).some(n=>!n.disabled&&n.getClientRects().length)'),false);
 }finally{await f.close();}
 for(const kind of ['rejected','cancelled'] as const){const g=await qaBrowserFixture();try{await click(g,'.insrc-qa button[title="Optional feedback"]');await g.rpc('Input.insertText',{text:'Explicit feedback'});await click(g,'.insrc-qa button[title="'+(kind==='rejected'?'Reject group':'Cancel group')+'"]');await until(async()=>(await g.record()).phase==='resolved',kind);assert.deepEqual((await g.record()).terminal?.response.outcome,{kind,feedback:'Explicit feedback'});assert.equal(g.runs,0);assert.equal(g.decisions,0);assert.deepEqual(g.errors,[]);}finally{await g.close();}}
 const alt=await qaBrowserFixture({request:{version:1,id:'Alt',title:'Alternative',questions:[{id:'q',title:'Choose',prompt:'Choose or propose',required:true,type:'single',feedback:'alternative',options:[{id:'a',label:'Alpha'},{id:'b',label:'Beta'}]}]}});try{
 await click(alt,'.insrc-qa input[name$="-answer"]');
 // Labels each contain one input; select the second mode explicitly.
 const selectors='.insrc-qa fieldset fieldset label:nth-of-type(2) input';await click(alt,selectors);
 await click(alt,'.insrc-qa button[title="Submit group"]');await until(async()=>await alt.evaluate('document.activeElement.tagName==="TEXTAREA"&&document.activeElement.getAttribute("aria-invalid")==="true"'),'visible alternative error focus');await alt.rpc('Input.insertText',{text:'A different approach'});
 await click(alt,'.insrc-qa fieldset fieldset label:nth-of-type(1) input');assert.equal(await alt.evaluate('document.querySelector('+JSON.stringify('.insrc-qa input[name$="-answer"]')+').checked'),true);await click(alt,selectors);assert.equal(await alt.evaluate('document.querySelector(".insrc-qa textarea").value'),'A different approach');
 await click(alt,'.insrc-qa button[title="Submit group"]');await until(async()=>(await alt.record()).phase==='resolved','alternative submitted');assert.deepEqual((await alt.record()).terminal?.response.outcome,{kind:'submitted',answers:[{questionId:'q',value:{type:'alternative',text:'A different approach'}}],omittedQuestionIds:[]});assert.deepEqual(alt.errors,[]);
 }finally{await alt.close();}
 writeQaEvidence('browser-interactions.json',{result:'pass',browser:f.version,checks:['trusted keyboard tab/radio/checkbox','invalid Submit first-error focus','delayed port IME composition/caret/selection/scroll','textarea newline and Escape inert','immutable submitted/rejected/cancelled summaries','exclusive alternative mode buffers'],limits:['Local Chrome with the actual nonce shell and injected memory controller, not the installed VS Code GUI or native provider delivery.']});
});

test('native theme layouts and restrictive CSP preserve icon accessibility and inert text',async()=>{
 const request=maximumQaRequest();const hostile={...request,title:'<script>window.qaInjected=1</script>',questions:request.questions.map((q,i)=>i===0?{...q,title:'<img src=x onerror=qaInjected=1>',prompt:'<script>window.qaInjected=1</script>'}:q)};
 // Preserve exact size for the maximum fixture; adversarial strings use a separate fixture below.
 const f=await qaBrowserFixture({request});try{
 const themes={light:{fg:'#3b3b3b',bg:'#ffffff',input:'#ffffff',border:'#767676',focus:'#005fb8'},dark:{fg:'#cccccc',bg:'#1f1f1f',input:'#313131',border:'#8c8c8c',focus:'#0078d4'},'high-contrast':{fg:'#ffffff',bg:'#000000',input:'#000000',border:'#ffffff',focus:'#f38518'}};
 const layouts:any[]=[];
 for(const [theme,colors] of Object.entries(themes))for(const width of [360,1100]){
  await f.rpc('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
  await f.evaluate('(()=>{const c='+JSON.stringify(colors)+';for(const [k,v] of Object.entries({"font-family":"system-ui","font-size":"13px","editor-font-family":"monospace","editor-foreground":c.fg,foreground:c.fg,"editor-background":c.bg,"input-background":c.input,"input-foreground":c.fg,"panel-border":c.border,"input-border":c.border,focusBorder:c.focus,"icon-foreground":c.fg,descriptionForeground:c.fg,errorForeground:c.fg})){document.documentElement.style.setProperty("--vscode-"+k,v);}})()');
  await click(f,'.insrc-qa [role=tab]');await click(f,'.insrc-qa button[title="Optional feedback"]'); // reveal a textarea and bring footer into view
  const layout=await f.evaluate('(()=>{const root=document.querySelector(".insrc-qa"),r=root.getBoundingClientRect(),buttons=[...root.querySelectorAll(".qa-icon")];return {width:innerWidth,root:{left:r.left,right:r.right},overflow:root.scrollWidth>root.clientWidth+2,icons:buttons.map(b=>({name:b.getAttribute("aria-label"),title:b.title,text:b.textContent,stroke:getComputedStyle(b.querySelector("path")).stroke,color:getComputedStyle(b).color})),uniqueIds:new Set([...root.querySelectorAll("[id]")].map(n=>n.id)).size==root.querySelectorAll("[id]").length,foreignAssets:root.querySelectorAll("script,img,iframe,a[href],link").length};})()');
  assert.equal(layout.overflow,false,theme+' '+width);assert.ok(layout.root.left>=0&&layout.root.right<=width);assert.equal(layout.uniqueIds,true);assert.equal(layout.foreignAssets,0);for(const b of layout.icons){assert.ok(b.name);assert.equal(b.name,b.title);assert.equal(b.text,'');assert.equal(b.stroke,b.color);}
  layouts.push({theme,...layout});const png=await f.rpc('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeQaEvidence('browser-layouts.json',{result:'in-progress',browser:f.version});writeFileSync(join(qaEvidence,'native-'+theme+'-'+width+'.png'),Buffer.from(png.data,'base64'));
  await f.evaluate('document.getElementById("insrc-term").scrollTop=0');const top=await f.rpc('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(join(qaEvidence,'native-'+theme+'-'+width+'-top.png'),Buffer.from(top.data,'base64'));
  await click(f,'.insrc-qa button[title="Optional feedback"]');
 }
 // Actual nonce-script execution under the page policy must reject runtime compilation.
 await f.evaluate('window.qaCspProbe="pending";window.qaViolations=[];document.addEventListener("securitypolicyviolation",e=>qaViolations.push(e.violatedDirective));var s=document.createElement("script");s.nonce="qa-fixture-nonce";s.textContent="try { new Function(\\\"return 1\\\")(); window.qaCspProbe=\\\"allowed\\\"; } catch { window.qaCspProbe=\\\"blocked\\\"; }";document.body.appendChild(s);');
 await until(async()=>await f.evaluate('qaCspProbe!=="pending"'),'CSP probe');assert.equal(await f.evaluate('qaCspProbe'),'blocked');const policy=await f.evaluate('document.querySelector('+JSON.stringify('meta[http-equiv="Content-Security-Policy"]')+').content');assert.equal(policy.includes("'unsafe-eval'"),false);assert.equal(await f.evaluate('document.querySelectorAll("script[src],link[href]").length'),0);
 writeQaEvidence('browser-layouts.json',{result:'pass',browser:f.version,requestBytes:Buffer.byteLength(JSON.stringify(request)),questions:32,choiceOptions:32,layouts,csp:{runtimeCompilation:'blocked',violations:await f.evaluate('qaViolations')},limits:['VS Code token palettes rendered by local Chrome; installed VS Code webview chrome is not qualified.']});assert.deepEqual(f.errors,[]);
 }finally{await f.close();}
 const g=await qaBrowserFixture({request:hostile});try{assert.equal(await g.evaluate('window.qaInjected'),undefined);assert.equal(await g.evaluate('document.querySelectorAll(".insrc-qa script,.insrc-qa img").length'),0);assert.match(await g.evaluate('document.querySelector(".insrc-qa").textContent'),/<script>/);assert.deepEqual(g.errors,[]);}finally{await g.close();}
});
