/** Public mode contract: multiple code views, lazy lifetime and theme rebuilds. */
import { CrepeFeature } from '@milkdown/crepe';
import { setCodeMirrorTheme } from '@milkdown/crepe/feature/code-mirror';
import { editorViewCtx } from '@milkdown/kit/core';
import { EditorState } from '@codemirror/state';
import { EditorView as CodeView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { createScratchCrepe } from '../../scratch-editor-webview.js';
import { configureScratchCodeMode } from '../../scratch-code-mode.js';
import { scratchMilkdownCodec } from '../../scratch-markdown-milkdown.js';
const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const wait = async (predicate: () => boolean) => { const end = performance.now() + 12000; while (!predicate()) { if (performance.now() > end) throw Error('Mode fixture deadline'); await new Promise(resolve => setTimeout(resolve, 20)); } };
async function run() {
  const rows: {name: string; passed: boolean; state: unknown}[] = [];
  const root = document.createElement('main'), external = document.createElement('input'), spacer = document.createElement('div');
  external.className = 'external'; external.style.cssText = 'position:fixed;right:0;top:0'; spacer.style.height='6000px'; document.body.append(root,spacer,external);
  const fence='`'.repeat(3), source='# Modes\n\n'+fence+'text\none\n'+fence+'\n\nBetween.\n\n'+fence+'text\ntwo\n'+fence+'\n';
  let created=0,destroyed=0, effects=0, lockInsideUpdate=false;
  const audit = ViewPlugin.define(() => { created++; return { update(update: ViewUpdate) { effects += update.transactions.filter(tr=>tr.effects.length>0).length; }, destroy() { destroyed++; } }; });
  const configured=configureScratchCodeMode({root,defaultValue:source,featureConfigs:{[CrepeFeature.CodeMirror]:{extensions:[audit, CodeView.updateListener.of(() => { if(lockInsideUpdate){lockInsideUpdate=false;crepe.setReadonly(true);} })]}}});
  const crepe=createScratchCrepe(configured.config);crepe.editor.use(configured.plugin);crepe.setReadonly(true);
  const codes=()=>[...root.querySelectorAll<HTMLElement>('.cm-editor')].map(el=>CodeView.findFromDOM(el)).filter((cm):cm is CodeView=>!!cm);
  let documentIdentity: unknown;
  try {
    await crepe.create(); const view=crepe.editor.action(ctx=>ctx.get(editorViewCtx)),codec=crepe.editor.action(scratchMilkdownCodec); documentIdentity=view.state.doc; const configuredSource=codec.serialize(view.state.doc);
    await wait(()=>codes().length===2);
    const check=(name:string,readonly:boolean,focus:Element|null)=>rows.push({name,passed:codes().length===2&&codes().every(code=>code.state.facet(EditorState.readOnly)===readonly)&&view.editable===!readonly&&view.state.doc===documentIdentity&&codec.serialize(view.state.doc)===configuredSource&&document.activeElement===focus,state:{readonly:codes().map(code=>code.state.facet(EditorState.readOnly)),editable:view.editable,active:document.activeElement?.className,source:codec.serialize(view.state.doc),created,destroyed,effects}});
    external.focus(); check('initial-locked-two-code-views',true,external);
    for(const readonly of [false,true,false]) { const before=view.state.selection; crepe.setReadonly(readonly);await frames();check('mode-'+readonly+'-retains-source-and-external-focus',readonly,external);rows.push({name:'mode-retains-current-model-selection',passed:view.state.selection===before,state:view.state.selection.toJSON()}); }
    const beforeEffects=effects;for(let n=0;n<20;n++)view.dispatch(view.state.tr);await frames();rows.push({name:'unchanged-mode-does-not-reconfigure-code-per-transaction',passed:effects===beforeEffects,state:{beforeEffects,effects}});
    lockInsideUpdate=true;codes()[0]!.dispatch({selection:{anchor:0}});await frames();check('mode-change-inside-code-update-does-not-reenter',true,external);
    crepe.setReadonly(false);crepe.setReadonly(true);crepe.setReadonly(false);await frames();check('rapid-mode-transitions-use-latest-value',false,external);
    crepe.editor.action(setCodeMirrorTheme(CodeView.theme({'&':{color:'rgb(12, 34, 56)'}})));await frames();check('theme-rebuild-retains-editable-mode',false,external);
    crepe.setReadonly(true);await frames();crepe.editor.action(setCodeMirrorTheme([]));await frames();check('theme-rebuild-retains-locked-mode',true,external);
    window.scrollTo(0,5000);await wait(()=>codes().length===0);rows.push({name:'offscreen-code-destroyed',passed:created===destroyed,state:{created,destroyed}});
    crepe.setReadonly(false);await frames();window.scrollTo(0,0);await wait(()=>codes().length===2);await frames();check('lazy-remount-uses-current-editable-mode',false,external);
    crepe.setReadonly(true);await frames();check('remounted-code-locks-without-document-change',true,external);
  }catch(error){rows.push({name:'structural-error',passed:false,state:String(error)});}
  finally{await crepe.destroy();rows.push({name:'all-code-lifetimes-balanced',passed:created===destroyed,state:{created,destroyed}});}
  return {passed:rows.every(row=>row.passed),rows,created,destroyed,scope:'Low-level mode contract preserves its initial configured document; exact native raw-source preservation is separately asserted in the production pane lock test.'};
}
void run().then(result=>{const out=document.createElement('pre');out.id='scratch-result';out.textContent=JSON.stringify(result);document.body.append(out);});
