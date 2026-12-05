/** Test-only compatibility bridge for pre-v2 pane fixtures. Real production
 * pipeline tests import the pane directly and use the native controller/store. */
import {ScratchEditorPane as ProductionPane,createScratchCrepe} from '../../scratch-editor-webview.js';
import type {ScratchPaneOptions} from '../../scratch-editor-webview.js';
import {scratchFixtureJournalPost} from './scratch-journal-fixture-post.js';
export {createScratchCrepe};
export class ScratchEditorPane extends ProductionPane{
 constructor(root:HTMLElement,options:ScratchPaneOptions){
  let pane:ProductionPane;
  super(root,{...options,post:scratchFixtureJournalPost(options.post,value=>{void pane.receive(value);})});pane=this;
 }
}
