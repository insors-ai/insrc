/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Installer/release-owned build API; no runtime configuration, signing endpoint
// or grant issuer. A prepared capsule still needs separate sc2 application proof.
import assert from 'node:assert/strict';
import { createHash,createPrivateKey,createPublicKey,sign,constants } from 'node:crypto';
import { mkdirSync,writeFileSync,readFileSync,realpathSync,mkdtempSync,rmSync,existsSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { build,stop } from 'esbuild';
import { canonicalJson } from '../out/design/corpus/canonical.js';
import { runtimeInventory,verifyRuntimeObject } from './node-runtime-store.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function packageWslEntryOwner({sourceRoot,installationRoot,runtimeRoot,factorySource,signingKey,recovery}){
 assert.equal(process.platform,'linux');assert.equal(process.arch,'x64');assert.equal(process.versions.node,'22.22.1');
 const source=realpathSync(sourceRoot),root=realpathSync(installationRoot),runtime=realpathSync(runtimeRoot);
 assert.notEqual(source,root,'prepare a separate owned installation, never rewrite the development checkout');
 const key=createPrivateKey(signingKey),pub=createPublicKey(key);assert.equal(key.asymmetricKeyType,'rsa');assert.ok(pub.asymmetricKeyDetails.modulusLength>=3072);
 const owner=join(root,'out/wsl-owner');mkdirSync(owner,{mode:0o700});mkdirSync(join(root,'out/shared'),{recursive:true,mode:0o700});
 // Reuse the existing archive authority, including fresh extraction. Cached
 // inventory.json beside an altered distribution is never sufficient proof.
 const fresh=mkdtempSync(join(owner,'.runtime-check-'));
 try{
  const distribution=execFileSync('/bin/bash',[join(source,'scripts/provision-node-runtime.sh'),fresh,join(dirname(runtime),'archive.tar.gz')],{
   env:{PATH:'/usr/bin:/bin:/usr/sbin:/sbin',HOME:process.env.HOME,PYTHONDONTWRITEBYTECODE:'1'},encoding:'utf8',timeout:180000,maxBuffer:4096}).trim();
  verifyRuntimeObject(distribution,dirname(runtime));
 }finally{rmSync(fresh,{recursive:true,force:true});}
 const files=[];
 const put=(path,bytes)=>{mkdirSync(join(root,path,'..'),{recursive:true,mode:0o700});writeFileSync(join(root,path),bytes,{mode:0o600});files.push({path,sha256:hash(bytes)});};
 const publicKey=pub.export({format:'der',type:'spki'}).toString('base64');
 try{
  put('out/shared/wsl-entry-context.js',readFileSync(join(source,'out/shared/wsl-entry-context.js')));
  if(recovery){
   assert.equal(recovery.target,'linux-x64');
   assert.match(recovery.publicKey,/^ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI[A-Za-z0-9+/]{43}$/);
   // Fixed installer-owned programs, measured with the factory/runtime. No
   // caller-supplied command or user-selected code is admitted by this option.
   for(const name of ['insrc-release-bootstrap','insrc-source-recovery']){
    const program=await build({absWorkingDir:source,entryPoints:['src/bin/'+name+'.ts'],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent',
     banner:{js:'import { createRequire as __createRequire } from "node:module";const require=__createRequire(import.meta.url);'},
     define:{__INSRC_WSL_RECOVERY_ROOT__:JSON.stringify(root),__INSRC_RELEASE_KEY__:JSON.stringify(recovery.publicKey),__INSRC_SOURCE_TARGET__:JSON.stringify(recovery.target)},
     plugins:[{name:'independent-recovery-core',setup(b){
      b.onResolve({filter:/wsl-entry-admission\.js$/},()=>({path:pathToFileURL(join(root,'out/shared/wsl-entry-admission.js')).href,external:true}));
      b.onResolve({filter:/wsl-entry-context\.js$/},()=>({path:pathToFileURL(join(root,'out/shared/wsl-entry-context.js')).href,external:true}));
     }}]});
    put('out/bin/'+name+'.js',program.outputFiles[0].contents);
   }
  }
  const factory=await build({absWorkingDir:source,stdin:{contents:factorySource,resolveDir:source,sourcefile:'fixed-wsl-entry-factory.mjs',loader:'js'},
   bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent',
   banner:{js:'import { createRequire as __createRequire } from "node:module";const require=__createRequire(import.meta.url);'},
   plugins:[{name:'fixed-entry-core',setup(b){b.onResolve({filter:/^insrc:wsl-entry-core$/},()=>({path:'../shared/wsl-entry-admission.js',external:true}));}}]});
  put('out/wsl-owner/factory.mjs',factory.outputFiles[0].contents);
  put('out/wsl-owner/entry.mjs',readFileSync(join(source,'scripts/wsl-entry-owner.mjs')));
  put('out/wsl-owner/runtime-inventory.v1.json',Buffer.from(runtimeInventory(runtime)));
  for(const name of ['fs-ext.js','package.json','build/Release/fs_ext.node'])put('node_modules/fs-ext/'+name,readFileSync(join(source,'node_modules/fs-ext',name)));
  files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  const runtimeDescriptor={root:runtime,inventory:'out/wsl-owner/runtime-inventory.v1.json',
   executables:[join(runtime,'bin/node'),...(existsSync(join(root,'tools/node'))?[join(root,'tools/node')]:[])].map(path=>{
    assert.equal(realpathSync(path),path);const sha256=hash(readFileSync(path));
    assert.equal(sha256,hash(readFileSync(join(runtime,'bin/node'))),'application Node must match the authenticated official runtime');
    return {path,sha256};
   })};
  const payloadDigest=hash(canonicalJson({files,runtime:runtimeDescriptor},1048576));
  const core=await build({absWorkingDir:source,entryPoints:['src/shared/wsl-entry-admission.ts'],bundle:true,platform:'node',format:'esm',target:'node22',write:false,logLevel:'silent',
   banner:{js:'import { createRequire as __createRequire } from "node:module";const require=__createRequire(import.meta.url);'},
   define:{__INSRC_WSL_ENTRY_INSTALLER_PUBLIC_KEY__:JSON.stringify(publicKey),__INSRC_WSL_ENTRY_PAYLOAD_DIGEST__:JSON.stringify(payloadDigest)},
   plugins:[{name:'shared-entry-context',setup(b){b.onResolve({filter:/wsl-entry-context\.js$/},()=>({path:'./wsl-entry-context.js',external:true}));}}]});
  put('out/shared/wsl-entry-admission.js',core.outputFiles[0].contents);
  files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  const manifest=canonicalJson({version:1,domain:'wsl-entry-assets-v1',files,runtime:runtimeDescriptor},1048576);
  writeFileSync(join(owner,'assets.v1.json'),manifest,{flag:'wx',mode:0o600});
  writeFileSync(join(owner,'assets.v1.sig'),sign('sha256',Buffer.concat([Buffer.from('insrc.wsl.entry-assets.v1\0'),Buffer.from(manifest)]),{key,padding:constants.RSA_PKCS1_PADDING}),{flag:'wx',mode:0o600});
  const template=readFileSync(join(source,'scripts/wsl-entry-owner.py'),'utf8'),marker='DESCRIPTOR = None';assert.equal(template.split(marker).length,2);
  const program=template.replace(marker,'DESCRIPTOR = '+JSON.stringify({root,manifestSha256:hash(manifest)}));
  const env=readFileSync(join(source,'scripts/node-runtime-env.sh'),'utf8');assert.equal(env.split("  encoded=''\n").length,2);
  mkdirSync(join(root,'scripts'),{recursive:true});writeFileSync(join(root,'scripts/node-runtime-env.sh'),env.replace("  encoded=''\n","  encoded='"+Buffer.from(program).toString('base64')+"'\n"),{mode:0o600});
  return {version:1,domain:'wsl-entry-owner-build-v1',qualification:false,root,manifestSha256:hash(manifest),publicKey,files};
 }finally{stop();}
}
