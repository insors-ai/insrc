/** Real native controls shared by active-Find action/recovery/timing fixtures. */
import assert from 'node:assert/strict';
import {nativeBrowserAction} from './scratch-native-cdp.js';
export async function activateNativeFind(port:number,query='Original',pane='.scratch-pane') {
 let contextFence:string|undefined;
 const observe=async(selector:string,expression:string)=>{const read=await nativeBrowserAction(port,selector,{mode:'observe',...(contextFence?{contextFence}:{}),expression});contextFence=read.contextFence;return read.value;};
 const before=await observe(`${pane} .scratch-find-bar input`,'return el.value;');
 await nativeBrowserAction(port,`${pane} .scratch-find-bar input:not(:disabled)`,{click:true});
 await nativeBrowserAction(port,`${pane} .scratch-find-bar input`,{keys:[{key:'a',ctrl:true}],text:query});
 const end=Date.now()+18000;
 while(true){
  const state=await observe(`${pane} .scratch-find-bar`,'return {phase:el.dataset.phase,query:el.querySelector("input").value,count:el.querySelector(".scratch-find-status").textContent};');
  if(state.query===query&&['ready','no-match'].includes(state.phase))return{before,...state};
  assert.notEqual(state.phase,'unavailable',JSON.stringify(state));assert.ok(Date.now()<end,'Native Find activation deadline');
  await new Promise(r=>setTimeout(r,20));
 }
}
