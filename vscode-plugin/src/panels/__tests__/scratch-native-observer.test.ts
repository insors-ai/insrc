import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import ts from 'typescript';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';

test('native observation is context fenced without bringing a window forward or delivering input', async context => {
  const methods: string[] = [];
  const dir=await mkdtemp(join(tmpdir(),'insrc-observer-capture-'));
  context.after(()=>rm(dir,{recursive:true,force:true}));
  const screenshot=join(dir,'observed.png');
  class Socket extends EventTarget {
    constructor(_url: string) { super(); queueMicrotask(() => this.dispatchEvent(new Event('open'))); }
    send(raw: string): void {
      const request = JSON.parse(raw); methods.push(request.method);
      queueMicrotask(() => {
        if (request.method === 'Runtime.enable') this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ method: 'Runtime.executionContextCreated', params: { context: { id: 7, uniqueId: 'owned-document' } } }) }));
        const result = request.method === 'Page.captureScreenshot' ? {data:Buffer.from('observed-png-bytes').toString('base64')} : request.method === 'Target.getTargets' ? { targetInfos: [] } : request.method === 'Runtime.evaluate'
          ? { result: { value: request.params.expression.includes('getBoundingClientRect') ? { x: 0, y: 0, width: 50, height: 20 } : { observed: true } } } : {};
        if (request.method === 'Runtime.evaluate') assert.equal(request.params.uniqueContextId, 'owned-document');
        this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ id: request.id, result }) }));
      });
    }
    close(): void {}
  }
  context.mock.method(globalThis, 'fetch', async () => ({ json: async () => [{ type: 'page', webSocketDebuggerUrl: 'ws://owned' }] }));
  const original = globalThis.WebSocket;
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  context.after(() => { globalThis.WebSocket = original; });
  assert.deepEqual(await nativeBrowserAction(1, '.scratch-pane', { mode: 'observe', contextFence: 'owned-document', expression: 'return {observed:true};', screenshot }),
    { value: { observed: true }, contextFence: 'owned-document' });
  assert.equal(await readFile(screenshot,'utf8'),'observed-png-bytes');
  assert.ok(methods.includes('Page.captureScreenshot'));
  assert.ok(!methods.some(method => method === 'Page.bringToFront' || method.startsWith('Input.')));
  const before = methods.length;
  await assert.rejects(nativeBrowserAction(1, '.scratch-pane', { mode: 'observe', text: 'never delivered' }), /cannot deliver input/);
  assert.equal(methods.length, before);
});


test('native performance diagnostics cannot use the input action path outside the explicit comparison mode',()=>{
 const diagnostics=(source:string):number[]=>{
  const file=ts.createSourceFile('performance.ts',source,ts.ScriptTarget.Latest,true),unsafe:number[]=[];
  const visit=(node:ts.Node):void=>{
   if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&['act','nativeBrowserAction'].includes(node.expression.text)){
    const options=node.arguments[node.expression.text==='act'?1:2];
    const properties=options&&ts.isObjectLiteralExpression(options)?options.properties:[];
    const names=properties.map(property=>property.name?.getText(file));
    const input=names.some(name=>['click','hover','wheel','dropFile','text','imeText','keys','afterTextKeys'].includes(name??''));
    const observation=properties.some(property=>ts.isPropertyAssignment(property)&&property.name.getText(file)==='mode'&&ts.isStringLiteral(property.initializer)&&property.initializer.text==='observe');
    const returned=node.parent;
    const comparison=ts.isReturnStatement(returned)&&ts.isIfStatement(returned.parent)&&returned.parent.thenStatement===returned&&returned.parent.expression.getText(file)==="process.env['INSRC_FIND_OBSERVER_ACTION_READS']==='1'";
    const directForward=options&&ts.isIdentifier(options)&&ts.isArrowFunction(node.parent)&&node.parent.body===node&&node.parent.parameters.some(parameter=>parameter.name.getText(file)===options.text);
    const forwarding=node.expression.text==='nativeBrowserAction'&&(directForward||properties.some(ts.isSpreadAssignment)&&!names.includes('expression'));
    if(!input&&!observation&&!comparison&&!forwarding)unsafe.push(file.getLineAndCharacterOfPosition(node.getStart(file)).line+1);
   }
   if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='focusNativeScratchEditor'){
    const options=node.arguments[2],properties=options&&ts.isObjectLiteralExpression(options)?options.properties:[];
    if(!properties.some(property=>['action','insertText'].includes(property.name?.getText(file)??'')))unsafe.push(file.getLineAndCharacterOfPosition(node.getStart(file)).line+1);
   }
   ts.forEachChild(node,visit);
  };visit(file);return unsafe;
 };
 for(const name of ['scratch-find-performance-host.ts','scratch-editor-performance-host.ts','scratch-native-find-controls.ts','scratch-find-native-checks.ts','scratch-editor-authoring-host.ts','scratch-editor-lifecycle-host.ts','scratch-editor-native-host.ts','scratch-saved-list-checks.ts','scratch-find-edge-host.ts','scratch-dated-matrix-host.ts','scratch-dated-grouped-host.ts','scratch-dated-guard-host.ts','scratch-responsive-native-host.ts']){
  const source=readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8');
  assert.deepEqual(diagnostics(source),[],name+': every ordinary diagnostic must use the non-focus-mutating observation path');
 }
 assert.deepEqual(diagnostics("focusNativeScratchEditor(port,id,{expectedText:'observed only'})"),[1],'A visibility read cannot implicitly click or focus the editor');
 assert.deepEqual(diagnostics("act('.scratch-pane',{expression:'return !!el.querySelector(\".cm-editor\");'})"),[1],'The reproduced lazy-view read is rejected');
 assert.deepEqual(diagnostics("nativeBrowserAction(port,selector,{expression:'return el.textContent'})"),[1],'Typing and navigation polling cannot restore focus');
});
