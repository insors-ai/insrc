/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { readFileSync,writeFileSync,mkdirSync,existsSync,copyFileSync,chmodSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { createHash,createPrivateKey,sign } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ownedSourceFixture,nativeOptions } from './owned-source-fixture.js';
export const {packageWslEntryOwner}=await import(new URL('../../package-wsl-entry-owner.mjs',import.meta.url).href);
const {canonicalJson}=await import(new URL('../../../out/design/corpus/canonical.js',import.meta.url).href);
const {wslAuthoritySigningBytes}=await import(new URL('../../../out/shared/wsl-runtime-admission.js',import.meta.url).href);
const {fingerprintWslExecutionV1}=await import(new URL('../../../out/shared/wsl-evidence.js',import.meta.url).href);
const hash=(b:Uint8Array|string)=>createHash('sha256').update(b).digest('hex');

export function model(f:ReturnType<typeof ownedSourceFixture>,bundle=false,role:'qualification'|'production'='qualification'){
 const vectors=JSON.parse(readFileSync('src/assets/wsl/wsl-authority-v1.vectors.json','utf8'));
 const state=join(f.root,'private-state');mkdirSync(state,{mode:0o700});
 const runtime=bundle?join(f.seed,'tools/node'):join(f.distribution,'bin/node');
 if(bundle){rmSync(join(f.seed,'.git'),{recursive:true});mkdirSync(join(f.seed,'tools'));copyFileSync(join(f.distribution,'bin/node'),runtime);chmodSync(runtime,0o700);}
 const effect=join(f.root,'application-effect'),target=join(f.seed,'out/cli/index.js');mkdirSync(join(f.seed,'out/cli'),{recursive:true});mkdirSync(join(f.seed,'out/bin'),{recursive:true});
 const body=`import fs from 'node:fs';fs.appendFileSync(${JSON.stringify(effect)},process.execPath+'\\n');`;
 writeFileSync(target,body);writeFileSync(join(f.seed,'out/bin/insrc-mcp.js'),body);
 if(bundle)writeFileSync(join(f.seed,'scripts/verify-installed-runtime.mjs'),`process.stdout.write(${JSON.stringify(runtime)});`);
 const subject=structuredClone(vectors.subject);subject.trees.source=hash(body);subject.trees.node=hash(readFileSync(runtime));
 const context=structuredClone(vectors.context[role]);context.binding.stateRoot=state;
 const payload=structuredClone(vectors.grants[role].body);payload.context=context;payload.payload.artifactFingerprint=fingerprintWslExecutionV1(subject).fingerprint;
 const seed=createHash('sha256').update('insrc WSL test-only '+role).digest();
 const key=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'});
 const envelope=canonicalJson({payload:Buffer.from(canonicalJson(payload)).toString('base64'),signature:sign(null,wslAuthoritySigningBytes(role,payload),key).toString('base64')});
 const record={vectors,subject,context,envelope,observation:{context:structuredClone(context),environment:structuredClone(vectors.environment),anchor:{purpose:role,installationId:context.binding.installationId,stateRoot:state,harnessFingerprint:role==='qualification'?vectors.harnessFingerprint:null,fixtureNamespaceDigest:role==='qualification'?vectors.fixtureNamespaceDigest:null}}};
 const data=join(f.root,'live-model.json');writeFileSync(data,JSON.stringify(record),{mode:0o600});
 const toolchain={node:join(f.distribution,'bin/node'),npm:join(f.distribution,'lib/node_modules/npm/bin/npm-cli.js'),identity:'22.22.1:linux-x64:07c8aafa60644fb81adefa1ee7da860eb1920851ffdc9a37020ab0be47fbc10e'};
 const config={root:f.seed,state,runtime,target,data,floor:join(f.root,'floors'),toolchain,role};
 return {config,record,effect,data};
}
export function factory(config:ReturnType<typeof model>['config']){
 return `import{readFileSync,mkdirSync,existsSync,appendFileSync}from'node:fs';import{createPublicKey,createHash}from'node:crypto';
import{WslEntryLease,WslAdmissionVerifier,WslAdmissionFloorStore}from'insrc:wsl-entry-core';
const c=${JSON.stringify(config)};
export async function open(operation,root){
 if(root!==c.root)throw Error('wrong installation');
 const read=()=>JSON.parse(readFileSync(c.data,'utf8')),v=read(),f=new WslAdmissionFloorStore(c.floor,'source',v.vectors.authorityId);
 if(!existsSync(c.floor)){mkdirSync(c.floor,{mode:448});f.initializeNew();}
 const verifier=new WslAdmissionVerifier({lane:'source',rootKey:createPublicKey({key:Buffer.from(v.vectors.publicKeys.root,'base64'),format:'der',type:'spki'}),floors:f,
 readCurrentTrust:async()=>read().vectors.trust.wire,observeCurrent:async()=>read().observation,
 verifyInstallerArtifact:async()=>{throw Error('not an installer owner');},
 verifyApplicationArtifact:async subject=>{if(createHash('sha256').update(readFileSync(c.target)).digest('hex')!==subject.trees.source||createHash('sha256').update(readFileSync(c.runtime)).digest('hex')!==subject.trees.node)throw Error('changed application bytes');},now:()=>v.vectors.now});
 return WslEntryLease.open(verifier,{role:c.role,operation,context:v.context,policy:v.vectors.policy,envelope:v.envelope,subject:v.subject},
 {stateRoot:c.state,installations:[{root:c.root,runtime:c.runtime,toolchain:c.toolchain}]},async()=>{if(existsSync(c.data+'.close-fail'))throw Error('fixture owner close failed');appendFileSync(c.data+'.owner-close','closed\\n',{mode:384});});
 }`;
}
export const linuxOptions={...nativeOptions,skip:nativeOptions.skip||process.platform!=='linux'||process.arch!=='x64'};
export function run(f:ReturnType<typeof ownedSourceFixture>,entry:string,...args:string[]){return spawnSync('/bin/bash',[join(f.scripts,entry),...args],{env:{...f.env,WSL_DISTRO_NAME:'S1-port-model',INSRC_DAEMON_ROOT:f.seed,INSRC_WSL_ADMITTED:'1',INSRC_WSL_QUALIFIED:'true',INSRC_WSL_OWNER_PID:'1'},encoding:'utf8',timeout:30000});}


/** Model ports sign an exact test body, never live Windows qualification. */
export function selectApplication(m:ReturnType<typeof model>,target:string):void {
 m.config.target=target;m.record.subject.trees.source=hash(readFileSync(target));
 const role=m.config.role,payload=structuredClone(m.record.vectors.grants[role].body);
 payload.context=m.record.context;payload.payload.artifactFingerprint=fingerprintWslExecutionV1(m.record.subject).fingerprint;
 const seed=createHash('sha256').update('insrc WSL test-only '+role).digest();
 const key=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'});
 m.record.envelope=canonicalJson({payload:Buffer.from(canonicalJson(payload)).toString('base64'),signature:sign(null,wslAuthoritySigningBytes(role,payload),key).toString('base64')});
 writeFileSync(m.data,JSON.stringify(m.record));
}
