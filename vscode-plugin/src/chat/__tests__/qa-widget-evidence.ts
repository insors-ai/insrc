/** Shared evidence metadata for required offline Chrome qualification. */
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpus, totalmem, platform, release, arch } from 'node:os';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { QaRequestV1 } from '../../../../src/shared/chat-qa.js';
import type { QaRequestV1 as Request } from '../../../../src/shared/chat-qa.js';
export const qaRoot=resolve(fileURLToPath(new URL('../../../../',import.meta.url)));
export const qaEvidence=process.env['INSRC_QA_EVIDENCE_DIR']?resolve(qaRoot,process.env['INSRC_QA_EVIDENCE_DIR']!):join(qaRoot,'docs/epics/present-structured-q-chat-E20261206dd79c329/S002/evidence');
export const qaSources=['src/shared/chat-qa.ts','src/shared/chat-qa-schema.ts','src/shared/chat-qa-state.ts','src/shared/chat-qa-validation.ts',...['qa-widget-protocol','qa-widget-controller','qa-widget-renderer','qa-widget-client','chat-panel','render-registry','protocol'].map(n=>'vscode-plugin/src/chat/'+n+'.ts'),...['qa-widget-protocol.test','qa-widget-controller.test','qa-widget-renderer.test','qa-widget-integration.test','qa-widget-browser.test','qa-widget-performance.test','qa-widget-dom-fixture','qa-widget-browser-fixture','qa-widget-evidence'].map(n=>'vscode-plugin/src/chat/__tests__/'+n+'.ts')];
export const sha256=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex');
export function qaSourceManifest(){return Object.fromEntries(qaSources.map(p=>[p,sha256(readFileSync(join(qaRoot,p)))]));}
export function writeQaEvidence(name:string,body:Record<string,unknown>){mkdirSync(qaEvidence,{recursive:true});writeFileSync(join(qaEvidence,name),JSON.stringify({at:new Date().toISOString(),node:process.version,reference:{os:platform(),release:release(),arch:arch(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,ramBytes:totalmem(),vscode:spawnSync('code',['--version'],{encoding:'utf8',timeout:5000}).stdout?.trim()||'unavailable'},sources:qaSourceManifest(),...body},null,2)+'\n');}
/** Exact 256 KiB, 32-question request; all choice questions have 32 options. */
export function maximumQaRequest():Request{
 const q:any=Array.from({length:32},(_,i)=>i===0?{id:'q0',title:'Freeform',prompt:'',required:false,type:'text'}:{id:'q'+i,title:'Question '+i,prompt:'',required:false,type:'multiple',feedback:'none',minSelections:0,maxSelections:32,options:Array.from({length:32},(_,j)=>({id:'o'+j,label:'Option '+j}))});
 const r={version:1 as const,id:'Maximum',title:'Maximum-size structured questions',questions:q};let remaining=262144-Buffer.byteLength(JSON.stringify(r));for(const question of q){const size=Math.min(8192,remaining);question.prompt='p'.repeat(size);remaining-=size;}assert.equal(remaining,0);assert.equal(Buffer.byteLength(QaRequestV1.canonical(r)),262144);assert.equal(QaRequestV1.validate(r).ok,true);return r;
}
