/** Real disposable native profile. IPC is a test controller, never a browser
 * authority port; owners are captured here, not accepted in command packets. */
import { DatabaseSync } from 'node:sqlite';
import { captureQaGenerationScope } from '../qa-generation-paths.js';
import { openQaPublishedGeneration, readQaVerifiedGeneration } from '../qa-generation-selection.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase, LeaseToken } from '../chat-queue-store.js';
import { observeProcess } from '../session-lock.js';
import { createQaTransferPreparer, nativeQaTransferIo } from '../qa-transfer-destination.js';
import { createApprovalQueue } from '../approval-queue.js';
import type { QaMigrationAction } from '../qa-migration-recovery.js';
const input=JSON.parse(process.argv[2]!) as {insrcHome:string;workspaceRoot:string;globalStorageRoot:string;windowKey:string};
const scopeInput={insrcHome:input.insrcHome,workspaceRoot:input.workspaceRoot,globalStorageRoot:input.globalStorageRoot};
const scope=captureQaGenerationScope(scopeInput),generation=await openQaPublishedGeneration(scope),native=readQaVerifiedGeneration(generation);
const queue=createChatQueueStore({generation,path:native.paths.queuePath,mode:'session-leases',qa:{},storageRegistration:createQaStorageRegistration({...scopeInput,generation}),pluginVersion:'native-import-profile-fixture',now:()=>Date.now(),openDatabase:p=>new DatabaseSync(p) as unknown as SqliteDatabase});
const observed=observeProcess(process.pid);if(observed.kind!=='present')throw Error('Actual native profile identity unavailable');
const owner={windowKey:input.windowKey,pid:process.pid,pidStartedAt:observed.startedAt};queue.presence(owner);
const beat=setInterval(()=>queue.presence(owner),250);
const send=(value:unknown)=>process.send?.(value);
const approvals=createApprovalQueue(),tokens=new Map<number,LeaseToken>();
let pauseNext=false,paused=false,resume:(()=>void)|undefined,pending=0;
const preparer=createQaTransferPreparer(queue.qaTransfers!,{
 io:{...nativeQaTransferIo,async open(...args:Parameters<typeof nativeQaTransferIo.open>){
  const fd=await nativeQaTransferIo.open(...args),sync=fd.sync.bind(fd);
  fd.sync=async()=>{await sync();if(pauseNext&&String(args[0]).endsWith('.head.json')){pauseNext=false;paused=true;send({event:'paused',pid:process.pid});await new Promise<void>(resolve=>{resume=()=>{paused=false;resolve();};});}};
  return fd;
 }}});
const intent={provider:'codex' as const,cwd:input.workspaceRoot,permissionMode:'manual' as const,runConfig:{}};
process.on('message',(packet:unknown)=>{void(async()=>{
 const m=packet as {id:number;op:string;action?:QaMigrationAction;seq?:number;sessionId?:string;view?:number;at?:number};
 try{
 let value:unknown;
 switch(m.op){
  case 'project':value=queue.qaMigration!.project(m.sessionId??'s',m.view??1);break;
  case 'pause':pauseNext=true;value=true;break;
  case 'release':paused=false;resume?.();resume=undefined;value=true;break;
  case 'execute':pending++;try{value=await queue.qaMigration!.execute(m.action!,owner,intent,preparer.run);}finally{pending--;}break;
  case 'held':{
   const old={...owner,windowKey:'old'};queue.presence(old);
   value={ack:queue.acknowledge(2,old)??null,retry:queue.retryNow(7),resend:queue.resendFrom(7,'refused-native-import-resend',owner.windowKey),
    attach:queue.attachCli({sessionId:'s',seq:7,epoch:'legacy-unverified'}, {pid:process.pid,startedAt:owner.pidStartedAt}),leases:queue.leases()};break;
  }
  case 'ack':{if(m.at!==undefined){await new Promise(r=>setTimeout(r,Math.max(0,m.at!-Date.now())));send({event:'claim-start',seq:m.seq,at:Date.now(),pid:process.pid});}const token=queue.acknowledge(m.seq!,owner);if(token)tokens.set(m.seq!,token);value=token??null;break;}
  case 'finish':{const token=tokens.get(m.seq!);value=token?queue.finish(token,{kind:'done'}):null;tokens.delete(m.seq!);break;}
  case 'grant':{
   approvals.enqueue({requestId:'profile-permission',turnId:'native-fixture',title:'Shell',detail:'Fixture explicit tool decision',toolName:'shell_exec',blockKind:'tool-gate',resolution:'turn-ended'});
   value={decision:approvals.decide('profile-permission','approve'),grants:approvals.grantChain()};break;
  }
  case 'busy':value=pending;break;
  case 'snapshot':value={leases:queue.leases(),rows:queue.list(),grants:approvals.grantChain()};break;
  case 'quit':if(pending||paused)throw Error('Accepted native work is still pending');clearInterval(beat);queue.close();send({id:m.id,value:true});process.disconnect();return;
  default:throw Error('Unknown native fixture command');
 }
 send({id:m.id,value});
 }catch(error){send({id:m.id,error:error instanceof Error?error.message:'Native fixture error'});}
 })();});
send({event:'ready',pid:process.pid,startedAt:owner.pidStartedAt,windowKey:owner.windowKey,queuePath:native.paths.queuePath,profileRoot:input.globalStorageRoot,sessionRoot:native.paths.profileSessions});
