import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const digest = (value: Uint8Array | string) => createHash('sha256').update(value).digest('hex');

/** Observe the actual serializer/parser entry points, including cached callers.
 * Workers and their admission results are never replaced. The original editor
 * bundle/hash and every test-only source insertion remain independently bound. */
export async function bundleNativeTypingTrace(outdir: string) {
  const { bundleScratchEditor } = await import('../../../../esbuild.mjs');
  await bundleScratchEditor(outdir);
  const baseAssets: Record<string, string> = {};
  for (const name of ['editor.js', 'editor.css', 'validator.js', 'find-worker.js']) baseAssets[`scratch-editor/${name}`] = digest(await readFile(join(outdir, name)));
  const insertions: { file: string; sourceSha256: string; observedSha256: string; probes: string[] }[] = [];
  await build({
    entryPoints: { editor: fileURLToPath(new URL('../../scratch-editor-webview.ts', import.meta.url)) },
    bundle: true, platform: 'browser', format: 'iife', globalName: 'InsrcScratchEditor', target: 'chrome120', outdir, minify: true,
    loader: { '.woff': 'file', '.woff2': 'file', '.ttf': 'file', '.svg': 'dataurl' }, assetNames: 'assets/[name]-[hash]', logLevel: 'silent',
    plugins: [{ name: 'native-typing-call-observer', setup(builder) {
      builder.onLoad({ filter: /(?:scratch-markdown-codec\.ts|[/\\]transformer[/\\]lib[/\\]index\.js)$/ }, async args => {
        const original = await readFile(args.path, 'utf8'); let contents = original; const probes: string[] = [];
        const insert = (needle: string, kind: string, typescript = false) => {
          if (contents.split(needle).length !== 2) throw new Error(`Expected one actual ${kind} entry point: ${args.path}`);
          contents = contents.replace(needle, needle + `\n${typescript ? '(globalThis as any)' : 'globalThis'}.__scratchNativeTypingTrace?.record('${kind}');`); probes.push(kind);
        };
        if (args.path.endsWith('.ts')) {
          insert('export function scratchDocumentIntent(document: ProseNode, expectedSchema: Schema): string {', 'intent', true);
          insert('async function digestText(text: string): Promise<string> {', 'hash', true);
          contents += '\n(globalThis as any).__scratchNativeTypingFunctions={intent:scratchDocumentIntent,digest:digestText};\n';
        } else {
          insert('this.run = (remark, markdown) => {', 'parse');
          insert('this.run = (tree) => {', 'serialize');
        }
        insertions.push({ file: args.path, sourceSha256: digest(original), observedSha256: digest(contents), probes });
        return { contents, loader: args.path.endsWith('.ts') ? 'ts' : 'js' };
      });
    } }],
  });
  if (insertions.length !== 2 || insertions.flatMap(x => x.probes).length !== 4) throw new Error('Missing native call observers');
  const prefix = String.raw`{
    const a=globalThis.__scratchNativeTypingTrace={pane:null,phase:'opening',calls:[],samples:[],messages:[],inputs:[],compositions:[],collect:false,
      record(kind){this.calls.push({kind,at:performance.now(),phase:this.phase});}};
    document.addEventListener('beforeinput',e=>{
      if(!e.target?.closest?.('.scratch-pane .ProseMirror'))return;
      a.inputs.push({type:e.inputType,trusted:e.isTrusted,composing:e.isComposing,at:performance.now()});
      if(!a.collect||e.inputType!=='insertText')return;
      a.phase='typing';a.current={id:a.samples.length+1,started:performance.now(),renderMs:null,receiptMs:null,compileMs:null,ackMs:null,trusted:e.isTrusted,focused:document.hasFocus(),visibility:document.visibilityState};a.samples.push(a.current);
    },true);
    for(const type of ['compositionstart','compositionupdate','compositionend'])document.addEventListener(type,e=>a.compositions.push({type,trusted:e.isTrusted,code:!!e.target.closest?.('.cm-content'),at:performance.now()}),true);
    const digest=crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest=function(algorithm,data){a.calls.push({kind:'crypto-digest',bytes:data.byteLength,at:performance.now(),phase:a.phase});return digest(algorithm,data);};
    const Parent=globalThis.Worker;
    globalThis.Worker=class extends Parent{postMessage(m,...args){
      if(['compile','validate','begin','mirror'].includes(m?.type))a.messages.push({type:m.type,at:performance.now(),sequence:m.checkpoint?.draftSeq});
      if(m?.type==='compile'){a.record('compile');const s=a.samples[m.checkpoint.draftSeq-1];if(s)s.compileMs=performance.now()-s.started;a.phase='idle-work';}
      if(m?.type==='validate')a.record('proof');return super.postMessage(m,...args);
    }};
    window.addEventListener('message',e=>{const m=e.data,s=a.samples[(m?.draftSeq??m?.durableThroughSeq)-1];if(!s)return;
      if(m.type==='journal-receipt'&&s.receiptMs===null)s.receiptMs=performance.now()-s.started;
      if(m.type==='apply-ack')s.ackMs=performance.now()-s.started;});
  }
`;
  const suffix = String.raw`
{
 const a=globalThis.__scratchNativeTypingTrace,proto=InsrcScratchEditor.ScratchEditorPane.prototype,receive=proto.receive;
 proto.receive=function(m){a.pane=this;return receive.call(this,m);};
 a.inspect=()=>({calls:a.calls,samples:a.samples,messages:a.messages,inputs:a.inputs,compositions:a.compositions,positive:a.positive,
   state:{sequence:a.pane?.state?.draftSeq,pending:a.pane?.state?.hasPending,phase:a.pane?.state?.phase,failed:a.pane?.failed,epochChanging:a.pane?.epochChanging}});
 a.install=async()=>{
   const editor=a.pane.crepe.editor;
   editor.action(ctx=>{const doc=ctx.get('editorView').state.doc,p=Object.getPrototypeOf(doc),original=p.toJSON;
     p.toJSON=function(...args){if(this.type.name==='doc')a.record('document-json');return original.apply(this,args);};});
   a.phase='positive-control';const before=a.calls.length;
   await editor.action(async ctx=>{const doc=ctx.get('parser')('# Control\n\nBody.\n');ctx.get('serializer')(doc);doc.toJSON();
     globalThis.__scratchNativeTypingFunctions.intent(doc,doc.type.schema);await globalThis.__scratchNativeTypingFunctions.digest('positive control');});
   const observed=[...new Set(a.calls.slice(before).map(x=>x.kind))];
   for(const kind of ['parse','serialize','intent','hash','crypto-digest','document-json'])if(!observed.includes(kind))throw Error('Missing positive call control: '+kind);
   a.positive={observed,passed:true};a.phase='waiting';
   const root=document.querySelector('.scratch-pane .ProseMirror');
   new MutationObserver(()=>{const s=a.current;if(!a.collect||!s||s.requested)return;s.requested=true;requestAnimationFrame(()=>{s.renderMs=performance.now()-s.started;});}).observe(root,{characterData:true,childList:true,subtree:true});
   return a.positive;
 };
}
`;
  const editorPath = join(outdir, 'editor.js'), observed = prefix + await readFile(editorPath, 'utf8') + suffix;
  await writeFile(editorPath, observed);
  await writeFile(join(outdir, 'native-typing-observer.json'), JSON.stringify({ baseAssets, observedEditorSha256: digest(observed), insertions,
    scope: 'Fixed test-only procedure-entry counters, original-call delegation, real Worker messages and native input clocks. No timer, result, source, schema or worker implementation substitution.' }, null, 2));
}
