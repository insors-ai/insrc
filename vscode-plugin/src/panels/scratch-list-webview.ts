/** Browser-only bootstrap, kept inline under the existing per-document nonce.
 * Source text is escaped by renderScratchCardContent before entering row HTML. */
export const scratchListBootstrap = String.raw`
(()=>{
 const vs=acquireVsCodeApi(),input=document.getElementById('scratch-search'),clear=document.getElementById('scratch-clear'),retry=document.getElementById('scratch-retry'),status=document.getElementById('scratch-status'),cards=document.getElementById('scratch-cards'),notice=document.getElementById('scratch-notice');
 let timer,version=0,active='',inputAt=0,painted='',rendered='',busy=false,viewRevision=0;
 const pending=new Set(),sessionId=crypto.randomUUID();
 const send=payload=>vs.postMessage({v:1,payload:{...payload,sessionId}});
 const countBytes=s=>new TextEncoder().encode(s).length;
 function enable(){cards.querySelectorAll('button').forEach(button=>{button.disabled=busy||pending.has(button.getAttribute('data-id'));});}
 function loading(){busy=true;enable();status.textContent='Searching saved notes…';status.setAttribute('data-state','loading');retry.hidden=true;}
 function search(){clearTimeout(timer);timer=undefined;version++;active='q_'+version;const query=input.value;
  if(countBytes(query)>512||query.normalize('NFKC').toLowerCase().trim().split(/\s+/u).filter(Boolean).length>16){active='';busy=true;enable();status.textContent='Search supports up to 512 bytes and 16 terms. Shorten the query or clear it.';status.setAttribute('data-state','error');return;}
  loading();send({type:'scratch-search',requestId:active,query,queryGeneration:version,inputAt});
 }
 function changed(immediate){active='';rendered='';painted='';inputAt=performance.now();clearTimeout(timer);loading();if(immediate)search();else timer=setTimeout(search,150);}
 input.addEventListener('input',()=>changed(input.value===''));
 input.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();input.value='';changed(true);}});
 clear.addEventListener('click',()=>{input.value='';input.focus();changed(true);});
 retry.addEventListener('click',()=>{if(!active){search();return;}loading();send({type:'scratch-retry',requestId:active,queryGeneration:version});});
 function focusKey(){const el=document.activeElement;return document.hasFocus()&&el&&cards.contains(el)?{id:el.getAttribute('data-id'),role:el.classList.contains('scratch-delete')?'scratch-delete':'scratch-open'}:null;}
 function restore(key){if(!key||!document.hasFocus())return;const found=[...cards.querySelectorAll('.'+key.role)].find(el=>el.getAttribute('data-id')===key.id);if(found)found.focus();else input.focus();}
 cards.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button||!cards.contains(button)||button.disabled||!active)return;
  const id=button.getAttribute('data-id');if(!id)return;
  if(button.classList.contains('scratch-delete')){event.stopPropagation();pending.add(id);enable();notice.textContent='Deleting note…';send({type:'scratch-delete',id,requestId:active,queryGeneration:version});}
  else if(button.classList.contains('scratch-open'))send({type:'scratch-open',id,requestId:active,queryGeneration:version});
 });
 window.addEventListener('message',event=>{
  const envelope=event.data,m=envelope&&envelope.v===1?envelope.payload:null;
  if(!m||typeof m!=='object'||m.sessionId!==sessionId)return;
  if(m.type==='scratch-action'&&typeof m.id==='string'&&['deleted','cancelled','error'].includes(m.outcome)){pending.delete(m.id);enable();}
  if(m.requestId!==active||m.queryGeneration!==version)return;
  if(['scratch-result','scratch-error','scratch-invalidated'].includes(m.type)&&(!Number.isSafeInteger(m.viewRevision)||m.viewRevision<viewRevision))return;
  if(m.type==='scratch-invalidated'){viewRevision=m.viewRevision;rendered='';loading();return;}
  if(m.type==='scratch-result'){
   if(m.query!==input.value||typeof m.html!=='string'||countBytes(m.html)>2097152||typeof m.label!=='string'||countBytes(m.label)>1024||!['ready','indexing','degraded','empty','no-matches'].includes(m.state))return;
   viewRevision=m.viewRevision;const key=focusKey();cards.innerHTML=m.html;busy=false;enable();status.textContent=m.label;status.setAttribute('data-state',m.state);retry.hidden=false;retry.textContent='Refresh';restore(key);rendered=active;
   if(typeof m.inputAt==='number'&&m.inputAt>0&&m.inputAt===inputAt&&painted!==active){const captured=active;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(active!==captured||rendered!==captured||input.value!==m.query||painted===captured)return;painted=captured;window.dispatchEvent(new CustomEvent('insrc-scratch-list-painted',{detail:{requestId:captured,inputAt,paintedAt:performance.now(),indexEpoch:m.indexEpoch,generation:m.generation}}));}));}
  }else if(m.type==='scratch-error'){
   if(m.query!==input.value||typeof m.message!=='string'||countBytes(m.message)>1024)return;
   viewRevision=m.viewRevision;cards.replaceChildren();busy=false;status.textContent=m.message;status.setAttribute('data-state','error');retry.hidden=false;retry.textContent='Retry';
  }else if(m.type==='scratch-action'){
   if(typeof m.id!=='string'||!['deleted','cancelled','error'].includes(m.outcome)||typeof m.message!=='string'||countBytes(m.message)>1024)return;
   pending.delete(m.id);enable();notice.textContent=m.message;
   if(m.outcome==='deleted'){if(!Number.isSafeInteger(m.viewRevision))return;viewRevision=Math.max(viewRevision,m.viewRevision);const key=focusKey();[...cards.querySelectorAll('.scratch-card')].filter(card=>card.getAttribute('data-id')===m.id).forEach(card=>card.remove());restore(key);}
   else if(m.outcome==='cancelled'){const button=[...cards.querySelectorAll('.scratch-delete')].find(el=>el.getAttribute('data-id')===m.id);if(document.hasFocus()&&button&&(document.activeElement===document.body||document.activeElement===button||cards.contains(document.activeElement)&&document.activeElement.getAttribute('data-id')===m.id))button.focus();}
  }
 });
 send({type:'scratch-list-ready'});search();
})();`;
