import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { nativeScratchRun } from './fixtures/scratch-native-runner.js';

test('scratch real native rich authoring explicit Send picker and note actions', {skip:process.env['INSRC_NATIVE_AUTHORING_TESTS']!=='1',timeout:300000},async()=>{
  assert.equal(process.env['INSRC_NATIVE_PRIVATE_DISPLAY'],'1','Native authoring requires a private display');assert.ok(process.env['INSRC_XCLIP_BIN'],'Real image paste needs a private-display clipboard owner');
  const evidencePath=process.env['INSRC_NATIVE_EVIDENCE']?.replace('{suite}','authoring');
  const h=await nativeScratchRun('./scratch-editor-authoring-host.ts',{workspace:true});let result:unknown;
  try{result=await h.launch('authoring');const r=result as {passed:boolean;exitCode:number;timedOut:boolean;checks?:{rejectedOversizePasteAndFallback?:{noUnstagedDraftLost:boolean};nativeLinkFieldPaste?:{cancelPreservesSource:boolean;confirmUpdatesLink:boolean;imagePastePreservesSource:boolean;textboxUndoPreservesSource:boolean;textboxSaveUsesDocumentBarrier:boolean};failedRecoveryFallback?:{fallbackDisabled:boolean;richPaneRetained:boolean;copyIncludesMarkdown:boolean}}};assert.equal(r.passed,true,JSON.stringify(r));assert.equal(r.exitCode,0,JSON.stringify(r));assert.equal(r.timedOut,false);assert.equal(r.checks?.rejectedOversizePasteAndFallback?.noUnstagedDraftLost,true);assert.equal(r.checks?.nativeLinkFieldPaste?.cancelPreservesSource,true);assert.equal(r.checks?.nativeLinkFieldPaste?.confirmUpdatesLink,true);assert.equal(r.checks?.nativeLinkFieldPaste?.imagePastePreservesSource,true);assert.equal(r.checks?.nativeLinkFieldPaste?.textboxUndoPreservesSource,true);assert.equal(r.checks?.nativeLinkFieldPaste?.textboxSaveUsesDocumentBarrier,true);assert.equal(r.checks?.failedRecoveryFallback?.fallbackDisabled,true);assert.equal(r.checks?.failedRecoveryFallback?.richPaneRetained,true);assert.equal(r.checks?.failedRecoveryFallback?.copyIncludesMarkdown,true);}
  finally{if(evidencePath)await writeFile(evidencePath,JSON.stringify({retainedRoot:h.root,result},null,2));await h.dispose({retainFiles:true});}
});
