/** Plain installed Node entrypoint. Preparation is read-only. Execution requires
 * exact helper/runtime hashes and an explicit offline window confirmation. The
 * operator uses this only after the rollout BUILD/helper has human approval. */
import { createHash,randomUUID } from 'node:crypto';
import { readFileSync,realpathSync,fstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { captureQaGenerationScope,qaGenerationId,readQaGenerationScope } from './chat/qa-generation-paths.js';
import type { QaGenerationScope } from './chat/qa-generation-paths.js';
import { acquireQaHostAdmission } from './chat/qa-host-admission.js';
import { assertQaOfflineCensus,assertQaSourceSqlQuiescent,publishQaGeneration } from './chat/qa-generation-publication.js';
import { reconcileQaOfflineGeneration } from './chat/qa-offline-maintenance.js';
import { captureQaLegacySnapshot } from './chat/qa-legacy-snapshot.js';
import { stageQaGeneration } from './chat/qa-generation-stage.js';
import { installQaImportedExecutionGuards } from './chat/qa-import-guards.js';
import { prepareQaAttachmentAliases } from './chat/qa-attachment-aliases.js';
import { QaNativeFiles } from './chat/qa-migration-files.js';
import { verifyQaCensusDomain } from './chat/qa-native-domain.js';
import { hasQaStorageCoverage,readQaStorageCoverage } from './chat/qa-storage-inventory.js';
import type { SqliteDatabase } from './chat/chat-queue-store.js';
import { queuePathOf } from './chat/chat-queue-identity.js';
const hash=(v:Uint8Array)=>createHash('sha256').update(v).digest('hex');
const refuse=(reason:string):never=>{throw Error('Offline chat helper refused: '+reason);};
const self=()=>realpathSync(fileURLToPath(import.meta.url));
function runtime():void {const [major,minor,patch]=process.versions.node.split('.').map(Number);if(process.versions['electron']!==undefined||major!==22||minor===undefined||patch===undefined||minor<22||minor===22&&patch<1)refuse('use verified Node22.22.1 or newer within Node22');}
function offlineSources(scope:QaGenerationScope,sources:readonly QaGenerationScope[]){
  const native=readQaGenerationScope(scope),identities=sources.map(readQaGenerationScope);
  if(!identities.length||identities.length>256||!identities.some(s=>s.insrcHome===native.insrcHome&&s.workspaceRoot===native.workspaceRoot&&s.globalStorageRoot===native.globalStorageRoot)||identities.some(s=>s.insrcHome!==native.insrcHome)||new Set(identities.map(s=>JSON.stringify(s))).size!==identities.length)return refuse('source scope ownership');
  return identities;
}
function preflight(scope:QaGenerationScope,operatorDomain=false):void {
  assertQaOfflineCensus();const native=readQaGenerationScope(scope),files=new QaNativeFiles();let db:DatabaseSync|undefined;
  try{const path=queuePathOf(native.insrcHome,native.repoKey);db=new DatabaseSync(files.path(path),{readOnly:true});
    // An untracked store has no historic PID-domain attestation. Only the actual
    // initial native census can cover it; a nested namespace is not empty proof.
    if(operatorDomain){if(hasQaStorageCoverage(db as unknown as SqliteDatabase))readQaStorageCoverage(db as unknown as SqliteDatabase,path);else verifyQaCensusDomain(undefined);}
    assertQaSourceSqlQuiescent(db);}finally{db?.close();files.close();}
}
export async function startQaOfflineMigration(scope:QaGenerationScope,migrationId:string,generationId:string,sourceScopes:readonly QaGenerationScope[]=[scope]):Promise<{state:'published';migrationId:string;generationId:string}>{
  if(!qaGenerationId(migrationId)||!qaGenerationId(generationId))return refuse('invalid operation identity');
  offlineSources(scope,sourceScopes);for(const source of sourceScopes)preflight(source);const native=readQaGenerationScope(scope),admission=acquireQaHostAdmission(native.insrcHome);if(!admission)return refuse('maintenance busy');
  const files=new QaNativeFiles();
  try{
    for(const source of sourceScopes){if(readQaGenerationScope(source).insrcHome!==native.insrcHome)return refuse('source homes need separate verified maintenance ownership');preflight(source);}
    const root=join(native.insrcHome,'chat-migrations',native.repoKey,migrationId);const stat=fstatSync(files.directory(root,true),{bigint:true});if(!process.getuid||stat.uid!==BigInt(process.getuid())||stat.mode&0o077n)return refuse('private operation directory required');
    files.writeAtomic(join(root,'operation.json'),Buffer.from(JSON.stringify({version:1,migrationId,generationId,scope:native,sourceScopes:offlineSources(scope,sourceScopes),helperHash:hash(readFileSync(self()))})));
    const snapshot=await captureQaLegacySnapshot(scope,migrationId,{sourceScopes}),stage=await stageQaGeneration(scope,generationId,snapshot);
    await installQaImportedExecutionGuards(stage);const aliases=await prepareQaAttachmentAliases(stage);
    await publishQaGeneration(stage,snapshot,aliases,{admission,sourceScopes});return {state:'published',migrationId,generationId};
  }finally{files.close();admission.release();}
}
/** No approval, host shutdown, lock acquisition or migration is performed. */
export function prepareQaOfflineHandoff(scope:QaGenerationScope,operation:'start'|'resume'|'abort',migrationId:string,generationId:string,sourceScopes:readonly QaGenerationScope[]=[scope]){
  runtime();if(!/\.(?:c?js)$/.test(self()))return refuse('prepare the bundled installed helper, not TypeScript source');
  if(!qaGenerationId(migrationId)||!qaGenerationId(generationId))return refuse('invalid operation identity');
  offlineSources(scope,sourceScopes);const native=readQaGenerationScope(scope),helper=self(),node=realpathSync(process.execPath),helperHash=hash(readFileSync(helper)),nodeHash=hash(readFileSync(node));
  return {state:'prepared' as const,executable:node,args:[helper,'--mode','run','--operation',operation,'--home',native.insrcHome,'--workspace',native.workspaceRoot,'--profile-storage',native.globalStorageRoot,'--migration',migrationId,'--generation',generationId,'--source-scopes',JSON.stringify(sourceScopes.map(s=>{const n=readQaGenerationScope(s);return {insrcHome:n.insrcHome,workspaceRoot:n.workspaceRoot,globalStorageRoot:n.globalStorageRoot};})),'--helper-sha256',helperHash,'--node-sha256',nodeHash,'--confirm-offline',migrationId],helperHash,nodeHash,
    window:'After human approval of the final rollout BUILD and this exact installed helper, close every supported VS Code/Claude/Codex/Vibe session for this user, including this chat. Run the exact command outside those applications. Active or unknown writers cause refusal. Preparation has not migrated any data.'};
}
export async function qaMaintenanceMain(argv:readonly string[]):Promise<unknown>{
  runtime();const allowed=new Set(['mode','operation','home','workspace','profile-storage','migration','generation','helper-sha256','node-sha256','confirm-offline','source-scopes']),values=new Map<string,string>();
  for(let i=0;i<argv.length;i+=2){const key=argv[i],value=argv[i+1];if(!key?.startsWith('--')||!allowed.has(key.slice(2))||!value||value.startsWith('--')||values.has(key.slice(2)))return refuse('unknown duplicate or missing argument');values.set(key.slice(2),value);}
  const require=(name:string)=>values.get(name)??refuse('missing '+name),scope=captureQaGenerationScope({insrcHome:require('home'),workspaceRoot:require('workspace'),globalStorageRoot:require('profile-storage')});
  const sourceValue=values.get('source-scopes');
  let sourceScopes:readonly QaGenerationScope[]=[scope];
  if(sourceValue!==undefined){if(Buffer.byteLength(sourceValue)>1024*1024)return refuse('source scope capacity');const inputs:unknown=JSON.parse(sourceValue);if(!Array.isArray(inputs)||!inputs.length||inputs.length>256)return refuse('source scope capacity');sourceScopes=inputs.map(value=>captureQaGenerationScope(value));}
  offlineSources(scope,sourceScopes);
  const mode=values.get('mode')??'prepare',operation=values.get('operation')??'start';if(!['start','resume','abort'].includes(operation))return refuse('unknown operation');
  if(operation!=='start'&&(!values.has('migration')||!values.has('generation')))return refuse('resume and abort require the existing exact migration and generation');
  const migrationId=values.get('migration')??randomUUID(),generationId=values.get('generation')??randomUUID();if(!qaGenerationId(migrationId)||!qaGenerationId(generationId))return refuse('invalid operation identity');
  if(mode==='prepare')return prepareQaOfflineHandoff(scope,operation as 'start'|'resume'|'abort',migrationId,generationId,sourceScopes);
  if(mode==='preflight'){for(const source of sourceScopes)preflight(source,true);return {state:'offline',migrationId,generationId};}
  if(mode!=='run')return refuse('unknown mode');
  for(const source of sourceScopes)preflight(source,true);
  if(require('confirm-offline')!==migrationId||require('helper-sha256')!==hash(readFileSync(self()))||require('node-sha256')!==hash(readFileSync(realpathSync(process.execPath))))return refuse('explicit offline window or exact helper/runtime binding is missing or stale');
  if(operation==='start')return startQaOfflineMigration(scope,migrationId,generationId,sourceScopes);
  const result=await reconcileQaOfflineGeneration(scope,generationId,operation as 'resume'|'abort',{expectedMigrationId:migrationId,sourceScopes});if(result.migrationId!==migrationId)return refuse('operation migration identity');return result;
}
if(process.argv[1]&&realpathSync(process.argv[1])===self()){
  qaMaintenanceMain(process.argv.slice(2)).then(result=>process.stdout.write(JSON.stringify(result)+'\n')).catch(error=>{process.stderr.write(JSON.stringify({state:'refused',error:error instanceof SyntaxError?'invalid private metadata; original evidence retained':error instanceof Error?error.message:'unavailable native maintenance; original evidence retained'})+'\n');process.exitCode=1;});
}
