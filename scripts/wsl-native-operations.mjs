/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Private qualification primitives. The owning runner must verify its matching
// S1 qualification grant and retained namespace before calling this module.
// No CLI dispatch or caller-supplied executable/command is exposed here.
import assert from 'node:assert/strict';
import { constants, closeSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execute=promisify(execFile);
const inside=(root,path)=>path===root||path.startsWith(root+'/');
function location(root,path){const result=resolve(root,path);assert.ok(inside(root,result));return result;}
function fixture(root){
 assert.equal(realpathSync(root),root);const s=lstatSync(root);
 assert.ok(s.isDirectory() && s.uid===process.getuid() && (s.mode&0o077)===0);
 return root;
}

/** The caller has already bound this SDK to a private Secret Service session. */
export async function verifyWslCredentialOverwrite(sdk,recheckCredentialSession,
 service='insrc-native-fixture-'+randomUUID()){
 const account='fixture';
 const initial='synthetic-create-'+randomUUID(),replacement='synthetic-update-'+randomUUID();
 let stage='session',mutationAttempted=false;
 try{
  await recheckCredentialSession();
  stage='initial absence';
  if(await sdk.getPassword(service,account)!==null)throw new Error();
  stage='create';
  mutationAttempted=true;
  await sdk.setPassword(service,account,initial);
  stage='create readback';
  if(await sdk.getPassword(service,account)!==initial)throw new Error();
  stage='overwrite';
  await recheckCredentialSession();
  await sdk.setPassword(service,account,replacement);
  stage='overwrite readback';
  if(await sdk.getPassword(service,account)!==replacement)throw new Error();
  stage='delete and absence';
  if(await sdk.deletePassword(service,account)!==true ||
     await sdk.getPassword(service,account)!==null)throw new Error();
  stage='final session';
  await recheckCredentialSession();
  return 'synthetic-overwrite-and-deletion-confirmed';
 }catch{
  let cleanup=mutationAttempted?'unconfirmed':'unnecessary';
  if(mutationAttempted){
   try{
    await recheckCredentialSession();
    try{await sdk.deletePassword(service,account);}catch{/* Verify absence independently. */}
    if(await sdk.getPassword(service,account)===null){
     await recheckCredentialSession();
     cleanup='confirmed';
    }
   }catch{/* Any loss of session or failed read leaves cleanup unconfirmed. */}
  }
  // SDK and assertion diagnostics may contain the generated credential values.
  throw new Error('credential fixture failed at '+stage+'; cleanup '+cleanup);
 }
}

/** All loads happen lazily, after the owning runner's admission boundary.
 * Returned observations contain assertions/outcomes, never credential values. */
export async function runWslNativeOperation(definition,context){
 const root=realpathSync(context.candidate),directory=fixture(context.directory);
 assert.ok(!process.env.NODE_OPTIONS && !process.env.NODE_PATH);
 const candidate=createRequire(join(root,'package.json'));
 const load=()=>candidate(location(root,definition.package));
 const result={id:definition.id,operation:definition.operation,observed:'completed'};
 switch(definition.operation){
  case 'parser-core':assert.equal(typeof load(),'function');break;
  case 'parser':{
   const Parser=candidate('tree-sitter'),grammar=load(),parser=new Parser();
   try{
    parser.setLanguage(definition.variant==='default'?grammar:grammar[definition.variant]);
    const tree=parser.parse(definition.sample);assert.ok(tree);assert.equal(tree.rootNode.hasError,false);assert.ok(tree.rootNode.childCount>0);
    result.rootType=tree.rootNode.type;
   }finally{parser.reset();}break;
  }
  case 'lmdb':{
   const sdk=load(),path=join(directory,'lmdb');let db=sdk.open({path});
   try{await db.put('fixture',{value:42,values:[1,2,3]});assert.deepEqual(db.get('fixture'),{value:42,values:[1,2,3]});}finally{await db.close();}
   db=sdk.open({path});try{assert.equal(db.get('fixture').value,42);await db.remove('fixture');assert.equal(db.get('fixture'),undefined);}finally{await db.close();}
   result.persistence='reopened-and-deleted';break;
  }
  case 'lance':{
   const sdk=load(),path=join(directory,'lance');let db=await sdk.connect(path);
   try{const table=await db.createTable('fixture',[{id:1,vector:[0.1,0.2]}]);assert.equal(await table.countRows(),1);table.close();}finally{db.close();}
   db=await sdk.connect(path);
   try{const table=await db.openTable('fixture');assert.equal(await table.countRows(),1);const rows=await table.query().toArray();assert.equal(rows[0].id,1);table.close();await db.dropTable('fixture');assert.deepEqual(await db.tableNames(),[]);}finally{db.close();}
   result.persistence='reopened-and-deleted';break;
  }
  case 'duckdb':{
   const sdk=load(),db=await sdk.DuckDBInstance.create(':memory:');let connection;
   try{connection=await db.connect();const rows=await connection.runAndReadAll('SELECT 42::INTEGER AS value');assert.equal(rows.getRowObjects()[0].value,42);}finally{connection?.closeSync();db.closeSync();}
   result.query='42';break;
  }
  case 'flock':{
   const sdk=load(),path=join(directory,'flock');writeFileSync(path,'',{flag:'wx',mode:0o600});
   const a=openSync(path,constants.O_RDWR|constants.O_NOFOLLOW),b=openSync(path,constants.O_RDWR|constants.O_NOFOLLOW);
   try{sdk.flockSync(a,'exnb');assert.throws(()=>sdk.flockSync(b,'exnb'),e=>['EAGAIN','EWOULDBLOCK'].includes(e.code));sdk.flockSync(a,'un');sdk.flockSync(b,'exnb');sdk.flockSync(b,'un');}finally{closeSync(a);closeSync(b);}
   result.lock='contended-released-reacquired';break;
  }
  case 'credential':{
   assert.equal(typeof context.recheckCredentialSession,'function');
   assert.equal(process.env.DBUS_SESSION_BUS_ADDRESS,context.busAddress);
   for(const key of ['HOME','XDG_DATA_HOME','XDG_CONFIG_HOME','XDG_RUNTIME_DIR'])assert.ok(inside(directory,realpathSync(process.env[key])));
   if(!/^insrc-native-fixture-[a-f0-9]{32}$/.test(context.credentialService??''))throw new Error('owned credential service missing');
   if(context.credentialRecovery===true){
    try{
     await context.recheckCredentialSession();
     const sdk=load();
     try{await sdk.deletePassword(context.credentialService,'fixture');}catch{/* Check absence independently. */}
     if(await sdk.getPassword(context.credentialService,'fixture')!==null)throw new Error();
     await context.recheckCredentialSession();
     result.credential='synthetic-recovery-absence-confirmed';
    }catch{throw new Error('credential recovery cleanup unconfirmed');}
   }else{
    result.credential=await verifyWslCredentialOverwrite(load(),()=>context.recheckCredentialSession(),context.credentialService);
   }
   break;
  }
  case 'watcher':{
   const sdk=load();let accept,reject;const event=new Promise((a,b)=>{accept=a;reject=b;});
   const timer=setTimeout(()=>reject(new Error('owned watcher event unavailable')),5000);
   const file=join(directory,'event.txt');let subscription;
   try{subscription=await sdk.subscribe(directory,(error,events)=>{if(error)reject(error);else if(events.some(e=>e.path===file))accept();},{backend:'inotify'});writeFileSync(file,'fixture',{flag:'wx',mode:0o600});await event;}
   finally{clearTimeout(timer);if(subscription)await subscription.unsubscribe();}result.watcher='event-and-unsubscribe';break;
  }
  case 'canvas':{
   const sdk=load(),canvas=sdk.createCanvas(2,2);canvas.getContext('2d').fillRect(0,0,2,2);const png=await canvas.encode('png');assert.ok(png.length>8);assert.equal(png.subarray(1,4).toString(),'PNG');break;
  }
  case 'sharp':{
   const sharp=load(),png=await sharp({create:{width:2,height:2,channels:3,background:{r:255,g:0,b:0}}}).png().toBuffer();assert.equal((await sharp(png).metadata()).width,2);break;
  }
  case 'msgpackr':{const sdk=load(),value={value:42,values:[1,2,3]};assert.deepEqual(sdk.unpack(sdk.pack(value)),value);break;}
  case 'onnx-load':assert.equal(typeof load().InferenceSession.create,'function');break;
  case 'oracle-load':assert.equal(typeof load().getConnection,'function');break;
  case 'esbuild':{
   const sdk=load();try{assert.match((await sdk.transform('const value: number = 1;', {loader:'ts'})).code,/value/);}finally{sdk.stop();}break;
  }
  case 'addon-load':{
   const file=location(root,definition.file);
   try{const binding=candidate(file);assert.ok(binding && (typeof binding==='function'||Object.getOwnPropertyNames(binding).length>0));result.loaded=relative(root,file);}
   catch(error){
    assert.ok(definition.allowOldAbiRefusal && error.code==='ERR_DLOPEN_FAILED' && /NODE_MODULE_VERSION\s+115\b/.test(error.message) && /NODE_MODULE_VERSION\s+127\b/.test(error.message),error.message);
    result.observed='expected-node-abi-115-refusal';
   }break;
  }
  case 'shared-library-load':{
   await execute('/usr/bin/python3',['-I','-S','-B','-c','import ctypes,os,sys;ctypes.CDLL(sys.argv[1],mode=os.RTLD_LOCAL|os.RTLD_NOW)',location(root,definition.file)],{timeout:10000,maxBuffer:4096,env:{PATH:'/usr/bin:/bin'}});break;
  }
  case 'esbuild-binary':{
   const {stdout}=await execute(location(root,definition.file),['--version'],{cwd:directory,env:{PATH:'/usr/bin:/bin'},timeout:10000,maxBuffer:4096});assert.match(stdout.trim(),/^\d+\.\d+\.\d+$/);break;
  }
  case 'helper-load':{
   let code=0,stdout;
   try{({stdout}=await execute(location(root,definition.file),definition.args,{cwd:directory,env:{PATH:'/usr/bin:/bin'},timeout:10000,maxBuffer:4096}));}
   catch(error){assert.equal(typeof error.code,'number');code=error.code;stdout=error.stdout;}
   assert.equal(code,definition.code);if(definition.text)assert.equal(stdout.trim(),definition.text);result.helper='fixed-load-probe';break;
  }
  default:throw new Error('undeclared native operation');
 }
 return result;
}
