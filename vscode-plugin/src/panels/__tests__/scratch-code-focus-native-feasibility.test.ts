/** Fixed causal comparison. A non-reproducing baseline is inconclusive, not a pass. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';
import { startNativeScratchDisplay } from './fixtures/scratch-list-native-services.js';
const hash=(bytes:string|Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const sourcePath=fileURLToPath(new URL('../scratch-editor-webview.ts',import.meta.url));
const helperPath=fileURLToPath(new URL('./fixtures/scratch-code-focus-candidate.ts',import.meta.url));
const root=fileURLToPath(new URL('../../../../',import.meta.url));
async function fixtureEditor(outdir:string) {
 const original=await readFile(sourcePath,'utf8');
 const factory='  crepe.editor.config(configureScratchSchema);\n  return crepe;';
 const focus='if (!this.failed && this.crepe) this.crepe.editor.action(ctx => ctx.get(editorViewCtx).focus());';
 assert.equal(original.split(factory).length,2);assert.equal(original.split(focus).length,2);
 const patched=`import { attachFocusCandidate, explicitFocusCandidate } from ${JSON.stringify(helperPath)};\n`+original
  .replace(factory,'  crepe.editor.config(configureScratchSchema);\n  attachFocusCandidate(crepe);\n  return crepe;')
  .replace(focus,'if (!this.failed && this.crepe) this.crepe.editor.action(ctx => { const view=ctx.get(editorViewCtx); explicitFocusCandidate(view,!this.disposed&&!this.deleting&&!this.state!.hasPending&&!this.state!.conflicted&&this.state!.snapshot.version===msg.docVersion&&this.state!.draftSeq===msg.draftSeq,()=>view.focus()); });');
 await build({entryPoints:{editor:sourcePath},bundle:true,platform:'browser',format:'iife',globalName:'InsrcScratchEditor',target:'chrome120',outdir,minify:true,metafile:true,loader:{'.woff':'file','.woff2':'file','.ttf':'file','.svg':'dataurl'},assetNames:'assets/[name]-[hash]',logLevel:'silent',plugins:[{name:'fixed-own-public-factory-focus-probe',setup(b){b.onLoad({filter:/scratch-editor-webview\.ts$/},args=>args.path===sourcePath?{contents:patched,loader:'ts',resolveDir:dirname(sourcePath)}:undefined);}}]});
 return {originalSha256:hash(original),fixtureSourceSha256:hash(patched),helperSha256:hash(await readFile(helperPath)),scope:'Two exact own-source fixture-only replacements: register a public Milkdown plugin and bound explicit focus scope. No vendor source/private field/prototype access. Both modes use identical emitted body; one bootstrap boolean enables the guard.'};
}
test('fixed native public focus baseline and candidate establish causal compatibility before production wiring',{skip:process.env['INSRC_NATIVE_CODE_FOCUS_TESTS']!=='1',timeout:720000},async t=>{
 const binary='/usr/share/code/code',version=JSON.parse(await readFile('/usr/share/code/resources/app/package.json','utf8')).version,codeSha256=hash(await readFile(binary));
 const freezePath=join(root,'docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/pre-cohort-freeze.json');
 const freeze=JSON.parse(await readFile(freezePath,'utf8'));assert.equal(codeSha256,freeze.tools[binary]);
 for(const [path,expected]of Object.entries(freeze.inputs))assert.equal(hash(await readFile(join(root,path))),expected,path);
 const reports:any[]=[];let bodyHash:string|undefined,gateError:unknown;
 try{
  for(const enabled of [false,true]){
   const mode=enabled?'candidate':'baseline',h=await nativeScratchRun('./scratch-find-edge-host.ts',{timeoutMs:300000});t.diagnostic(`Retained fixed ${mode}: ${h.root}`);
   let display:Awaited<ReturnType<typeof startNativeScratchDisplay>>|undefined,result:any,error:unknown,basis:any;
   try{
    const editor=join(h.root,'extension/out/scratch-editor/editor.js');basis=await fixtureEditor(dirname(editor));const body=await readFile(editor);
    if(bodyHash)assert.equal(hash(body),bodyHash,'Both modes have identical compiled editor body');else bodyHash=hash(body);
    const prefix=`globalThis.__scratchCodeFocusMode=${enabled};\n`;await writeFile(editor,Buffer.concat([Buffer.from(prefix),body]));
    basis={...basis,compiledBodySha256:bodyHash,bootstrap:prefix,editorSha256:hash(await readFile(editor))};
    display=await startNativeScratchDisplay(h.root);const home=join(h.root,'home');await mkdir(home,{recursive:true});
    result=await h.launch('find-edges',{HOME:home,DISPLAY:display.display,INSRC_NATIVE_PRIVATE_DISPLAY:'1',INSRC_NATIVE_OWNED_CODE:'1',INSRC_NATIVE_NO_AI:'1',INSRC_CODE_BIN:binary});
    assert.equal(result.vscode,version);assert.equal(result.privateDisplay,true);assert.equal(result.timedOut,false);assert.equal(result.disposal?.state,'confirmed');assert.equal(result.evidenceError,undefined);
    assert.equal(result.focusCandidate?.enabled,enabled);assert.ok(result.focusCandidate?.installed>0);
    if(!enabled){
     const failure=result.shortcuts?.at(-1);assert.equal(result.passed,false,'Non-reproducing baseline is inconclusive; stop');
     assert.match(result.error,/Native Find edge deadline/);assert.equal(failure?.selector,'.cm-content');assert.equal(failure?.locked,true);assert.equal(failure?.search?.visible,true);assert.equal(failure?.search?.focused,false);
     assert.ok(result.rendererFocus?.some((x:any)=>x.stack?.includes('.setSelection')),'Passive trace identifies the original focus-taking callback');
    }else{
     assert.equal(result.passed,true,JSON.stringify({error:result.error,shortcuts:result.shortcuts,audit:result.focusCandidate}));assert.equal(result.exitCode,0);assert.equal(result.shortcuts.length,6);assert.ok(result.focusCandidate.blocked>0,'Ownership guard actually blocks background callbacks');
    }
   }catch(cause){error=cause;}
   finally{
    try{await display?.close();}catch(cause){error??=cause;}
    const report={mode,version,codeSha256,basis,result,error:error?String(error):undefined,retainedRoot:h.root};reports.push(report);await writeFile(join(h.root,'focus-feasibility-result.json'),JSON.stringify(report,null,2));await h.dispose({retainFiles:true});
   }
   if(error)throw error;
  }
  assert.equal(hash(await readFile(binary)),codeSha256);assert.equal(JSON.parse(await readFile('/usr/share/code/resources/app/package.json','utf8')).version,version);
 }catch(cause){gateError=cause;}
 const output=process.env['INSRC_CODE_FOCUS_EVIDENCE'];if(output)await writeFile(output,JSON.stringify({passed:!gateError,scope:'Fixed native Search causal comparison only; broader public compatibility/current-selection/lifecycle proof still required before production integration.',freezePath,freezeSha256:hash(await readFile(freezePath)),reports,error:gateError?String(gateError):undefined},null,2));
 if(gateError)throw gateError;
});
