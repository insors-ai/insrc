import test from 'node:test';
import assert from 'node:assert/strict';
import { Schema } from '@milkdown/kit/prose/model';
import { ScratchFindSession, type ScratchFindPort } from '../scratch-find-client.js';
import { scratchFindEngine } from '../scratch-find-worker.js';
import { type ScratchFindRequest, type ScratchFindReply } from '../scratch-find.js';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { scratchEditorHtml } from '../scratch-editor-html.js';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
const schema = new Schema({ nodes: {doc:{content:'paragraph+'},paragraph:{content:'text*',group:'block'},text:{group:'inline'}} });
const doc = (text: string) => schema.node('doc',null,[schema.node('paragraph',null,text ? schema.text(text) : undefined)]);
const settle = async () => { for(let i=0;i<12;i++) await Promise.resolve(); };
function harness(deferDocumentScan?:()=>boolean) {
  let document = doc('alpha alpha alpha');
  const ports: { sends: ScratchFindRequest[]; replies: ScratchFindReply[]; deliver(): void; receive(value: unknown): void; error(): void; terminated: number }[]=[];
  let changes = 0;
  const session = new ScratchFindSession({ session:'pane',document:()=>document,deferDocumentScan,caret:()=>1,viewport:()=>({from:0,to:document.content.size}),
    changed:()=>{changes++;}, createWorker:()=>{
      const sends: ScratchFindRequest[]=[],replies: ScratchFindReply[]=[];
      let receive=(v:unknown)=>{void v;}, error=()=>{};
      const engine = scratchFindEngine(r=>replies.push(r));
      const record = {sends,replies,deliver:()=>{const value=replies.shift();assert.ok(value);receive(value);},receive:(v:unknown)=>receive(v),error:()=>error(),terminated:0};
      ports.push(record);
      const port: ScratchFindPort={post:r=>{sends.push(r);engine(r);},listen:(message,fail)=>{receive=message;error=fail;return()=>{};},terminate:()=>{record.terminated++;}};
      return port;
    }});
  return {session,ports,setDocument:(text:string)=>{document=doc(text);},changes:()=>changes};
}

test('Find session fences live Docs queries navigation worker lifetimes timeout Retry and close', async context => {
  context.mock.timers.enable({apis:['setTimeout']});
  const h=harness(),s=h.session;
  s.open();assert.equal(s.state.phase,'empty');s.setQuery('alpha');
  context.mock.timers.tick(74);await settle();assert.equal(h.ports.length,0);
  context.mock.timers.tick(1);await settle();const p=h.ports[0]!;assert.equal(p.sends.length,1);
  h.setDocument('new alpha alpha');s.documentChanged();assert.equal(s.current,undefined);assert.equal(s.state.phase,'searching');
  s.setQuery('new');s.setQuery('alpha');context.mock.timers.tick(75);await settle();assert.equal(p.sends.length,1,'one running scan with latest desired snapshot');
  p.deliver();await settle();assert.equal(p.sends.length,2);assert.equal((p.sends[1] as {text:string}).text,'new alpha alpha\0');
  p.deliver();assert.equal(p.sends.at(-1)!.kind,'window');p.deliver();assert.equal(s.state.phase,'ready');
  const duplicate = { ...s.current!.result };
  const settledChanges = h.changes();p.receive(duplicate);assert.equal(h.changes(),settledChanges,'settled duplicate has no effect');
  assert.ok(s.current&&s.isCurrent(s.current));const old=s.current!;
  s.move(1);s.move(1);assert.equal(s.isCurrent(old),false);p.deliver();assert.equal(s.current,undefined);p.deliver();
  const currentChanges = h.changes();p.receive(duplicate);assert.equal(h.changes(),currentChanges,'old navigation reply has no effect');
  assert.equal(s.state.phase,'ready');assert.equal(s.current!.result.index,0,'two moves wrap through both complete matches');
  const scans=p.sends.filter(r=>r.kind==='scan').length;
  s.revealed(s.current!);s.viewportChanged();p.deliver();assert.equal(s.current!.reveal,false);
  assert.equal(p.sends.filter(r=>r.kind==='scan').length,scans,'navigation and viewport never rescan');
  h.setDocument('alpha latest');s.documentChanged();assert.equal(s.current,undefined);
  context.mock.timers.tick(99);await settle();assert.equal(p.sends.filter(r=>r.kind==='scan').length,scans);
  context.mock.timers.tick(1);await settle();assert.equal(p.sends.filter(r=>r.kind==='scan').length,scans+1);
  context.mock.timers.tick(2001);assert.equal(s.state.phase,'unavailable');assert.equal(p.terminated,1);
  const changes=h.changes();p.deliver();p.error();assert.equal(h.changes(),changes,'late effects from terminated epoch drop');
  s.retry();context.mock.timers.tick(75);await settle();const retry=h.ports[1]!;retry.deliver();retry.deliver();assert.equal(s.state.phase,'ready');
  assert.notEqual(retry.sends[0]!.workerEpoch,p.sends[0]!.workerEpoch);
  s.close();assert.equal(s.state.phase,'closed');assert.equal(s.state.query,'alpha');assert.equal(s.current,undefined);assert.equal(retry.terminated,1);
  s.open();context.mock.timers.tick(75);await settle();const reopened=h.ports[2]!;assert.ok(reopened);
  reopened.receive({wrong:'protocol'});assert.equal(s.state.phase,'unavailable');assert.equal(reopened.terminated,1);
  s.retry();context.mock.timers.tick(75);await settle();h.ports[3]!.error();assert.equal(s.state.phase,'unavailable');
  s.setQuery('x\n');assert.equal(s.state.phase,'unavailable');assert.match((s.state as {message:string}).message,/single-line/);
  s.setQuery('');assert.equal(s.state.phase,'empty');s.dispose();assert.equal(s.state.query,'');
  s.open();s.setQuery('alpha');context.mock.timers.tick(3000);await settle();assert.equal(s.state.phase,'closed');
});

test('ScratchMappedTypingPresentation: Find invalidates immediately and resumes only on shared idle or explicit query and navigation',async context=>{
 context.mock.timers.enable({apis:['setTimeout']});const h=harness(()=>true),s=h.session;
 s.open();s.setQuery('alpha');context.mock.timers.tick(75);await settle();const initial=h.ports[0]!;initial.deliver();initial.deliver();const old=s.current!;
 for(let i=0;i<20;i++){h.setDocument('alpha latest '+i);s.documentChanged();s.dateLabelsChanged();s.viewportChanged();assert.equal(s.current,undefined);assert.equal(s.isCurrent(old),false);context.mock.timers.tick(500);await settle();}
 assert.equal(h.ports.length,1,'no per-key timer or worker rebuild');assert.equal(initial.terminated,1);initial.receive(old.result);assert.equal(s.current,undefined,'retired worker cannot publish');
 s.typingIdle();context.mock.timers.tick(0);await settle();const idle=h.ports[1]!;idle.deliver();idle.deliver();assert.equal(s.current!.reveal,false);
 h.setDocument('alpha after idle alpha');s.documentChanged();s.move(1);context.mock.timers.tick(0);await settle();const navigation=h.ports[2]!;navigation.deliver();navigation.deliver();assert.equal(s.current!.reveal,true,'explicit navigation materializes latest Doc');assert.equal(s.current!.result.index,1,'captured navigation advances in the latest complete result');
 h.setDocument('alpha explicit query');s.documentChanged();s.setQuery('alpha');context.mock.timers.tick(0);await settle();const query=h.ports[3]!;query.deliver();query.deliver();assert.equal(s.current!.projection.document.textContent,'alpha explicit query');
 const scans=query.sends.filter(r=>r.kind==='scan').length;s.viewportChanged();query.deliver();assert.equal(query.sends.filter(r=>r.kind==='scan').length,scans);s.dispose();s.typingIdle();context.mock.timers.tick(3000);await settle();assert.equal(h.ports.length,4);
});

test('Find client rejects stale identities and creation failures with independent pane ownership', async context => {
  context.mock.timers.enable({apis:['setTimeout']});
  const a=harness(),b=harness();
  for(const h of [a,b]){h.session.open();h.session.setQuery('alpha');}
  context.mock.timers.tick(75);await settle();
  a.ports[0]!.receive({...a.ports[0]!.replies[0],session:'other'});assert.equal(a.session.state.phase,'unavailable');
  b.ports[0]!.deliver();b.ports[0]!.deliver();assert.equal(b.session.state.phase,'ready');
  a.session.dispose();assert.equal(b.ports[0]!.terminated,0);b.session.dispose();
  const broken=new ScratchFindSession({session:'broken',document:()=>doc('alpha'),caret:()=>1,viewport:()=>({from:0,to:5}),changed:()=>{},createWorker:()=>{throw new Error('Worker denied');}});
  broken.open();broken.setQuery('alpha');context.mock.timers.tick(75);await settle();assert.equal(broken.state.phase,'unavailable');broken.dispose();
});

test('fixed packaged Find worker boots under production CSP and releases its own resources', async () => {
  const chrome=process.env['INSRC_CHROME_BIN']??['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);assert.ok(chrome);
  const dir=mkdtempSync(join(tmpdir(),'insrc-find-client-'));
  try {
    const {bundleScratchEditor}=await import('../../../esbuild.mjs');await bundleScratchEditor(dir);
    const worker=readFileSync(join(dir,'find-worker.js'),'utf8');assert.doesNotMatch(worker,/\bimportScripts\s*\(|\bfetch\s*\(|\bimport\s*\(/);
    await build({entryPoints:[fileURLToPath(new URL('./fixtures/scratch-find-client-browser.ts',import.meta.url))],outfile:join(dir,'fixture.js'),bundle:true,platform:'browser',format:'iife',target:'chrome120',logLevel:'silent'});
    const html=scratchEditorHtml({script:'vscode-webview://fixture/fixture.js',style:'vscode-webview://fixture/editor.css',cspSource:'vscode-webview://fixture',findWorkerSource:worker},'find_nonce');
    assert.match(html,/connect-src 'none'; worker-src blob:/);writeFileSync(join(dir,'index.html'),html);
    const output=await runScratchBrowser(chrome,dir,'scratch-result','find_nonce');
    const match=/<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);assert.ok(match,output);
    const data=JSON.parse(match[1]!.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
    assert.equal(data.total,1048576);assert.equal(data.last,1048575);assert.equal(data.retained,true);assert.equal(data.disposed,true);
    assert.deepEqual(data.lifecycle,{created:2,terminated:2,urlsCreated:2,urlsRevoked:2});assert.deepEqual(data.violations,[]);
  } finally {rmSync(dir,{recursive:true,force:true});}
});


test('source edits and note interaction retain complete Find counts without stealing scrolling',async context=>{
  context.mock.timers.enable({apis:['setTimeout']});const h=harness(),s=h.session;s.open();s.setQuery('alpha');context.mock.timers.tick(75);await settle();const p=h.ports[0]!;p.deliver();p.deliver();assert.equal(s.current!.reveal,true);
  s.stopReveal();s.viewportChanged();p.deliver();assert.equal(s.current!.reveal,false);
  const old=s.current!;h.setDocument('alpha latest alpha');s.documentChanged();assert.equal(s.isCurrent(old),false);assert.equal(s.current,undefined);assert.deepEqual(s.state,{phase:'searching',query:'alpha',previous:{total:3,index:0}});s.move(1);assert.equal(s.current,undefined);context.mock.timers.tick(100);await settle();p.deliver();p.deliver();assert.equal(s.state.phase,'ready');assert.equal(s.current!.result.total,2);assert.equal(s.current!.reveal,false);
  s.move(1);p.deliver();assert.equal(s.current!.reveal,true,'Explicit navigation regains reveal authority');s.dispose();
});
