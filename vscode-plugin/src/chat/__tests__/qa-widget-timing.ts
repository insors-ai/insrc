/** Wait for distinct real frame timestamps; repeated callbacks remain in elapsed time.
 * Same trusted native sampling for memory and disk qualification. */
import assert from 'node:assert/strict';
import type { qaBrowserFixture } from './qa-widget-browser-fixture.js';
import { until } from './qa-widget-browser-fixture.js';
type Fixture=Awaited<ReturnType<typeof qaBrowserFixture>>;
/** Nearest-rank p95: sorted[ceil(.95*n)-1], never an average or a rounded maximum. */
export function p95(values:number[]){assert.ok(values.length>0);assert.ok(values.every(n=>Number.isFinite(n)&&n>=0));return [...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]!;}
export async function observe(f:Fixture){await f.evaluate(`window.qaTiming={inputs:[],tabs:[],acks:[]};
 function nextPaint(start,trusted,target){requestAnimationFrame(function(a){function second(b){if(b<=a){requestAnimationFrame(second);return;}target.push({ms:performance.now()-start,frame1:a,frame2:b,trusted:trusted});}requestAnimationFrame(second);});}
 document.addEventListener('input',function(e){if(!e.target.closest('.insrc-qa'))return;const start=performance.now(),trusted=e.isTrusted;nextPaint(start,trusted,qaTiming.inputs);},true);
 document.addEventListener('click',function(e){if(!e.target.closest('.insrc-qa [role=tab]'))return;const start=performance.now(),trusted=e.isTrusted;nextPaint(start,trusted,qaTiming.tabs);},true);
 window.addEventListener('message',function(e){const m=e.data&&e.data.payload;if(m&&m.type==='qa-ack')qaTiming.acks.push({editId:m.editId,receivedEpoch:performance.timeOrigin+performance.now()});});`);}
export async function typeKey(f:Fixture,count:number){await f.rpc('Input.dispatchKeyEvent',{type:'char',text:'x',key:'x',unmodifiedText:'x'});await until(async()=>await f.evaluate('qaTiming.inputs.length')>=count,'paint observation');}
export async function saved(f:Fixture,selector='.insrc-qa'){await until(async()=>await f.evaluate('document.querySelector('+JSON.stringify(selector+' .qa-status')+')?.textContent.includes("Saved in this session")'),'truthful saved acknowledgement');}
export function validateFrames(samples:any[],minimum:number,budget:number){assert.ok(samples.length>=minimum);assert.ok(samples.every(s=>s.trusted&&s.frame2>s.frame1&&s.ms>0));assert.ok(p95(samples.map(s=>s.ms))<=budget,'p95 paint budget: '+p95(samples.map(s=>s.ms)));}

