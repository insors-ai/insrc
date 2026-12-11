/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Explicit developer qualification preparation. No installer/application route,
// grant issuer, package manager elevation, support promotion or user-store work.
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { closeSync, constants, fstatSync, mkdirSync, openSync, readFileSync, realpathSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRun } from './test-harness/context.mjs';
import { withRun } from './test-harness/process.mjs';
import { prepareBuild } from './test-harness/build.mjs';
import { inventoryFile, inventoryWslCandidate, inventoryWslTools } from './wsl-native-inventory.mjs';
import { runtimeInventory } from './node-runtime-store.mjs';

const archiveSha256='07c8aafa60644fb81adefa1ee7da860eb1920851ffdc9a37020ab0be47fbc10e';
const hash=b=>createHash('sha256').update(b).digest('hex');
const need=(ok,message)=>{if(!ok)throw new Error('WSL candidate preparation unavailable: '+message);};
const producerRoot=fileURLToPath(new URL('../',import.meta.url));

/** npm refuses to load the same file as both user and global configuration.
 * Distinct exclusive empty files also avoid inherited credentials/settings. */
export function createWslCandidateBuildEnvironment(work) {
 need(realpathSync(work)===work && statSync(work).uid===process.getuid() && !(statSync(work).mode&0o077),'private build environment');
 for(const name of ['home','npm-cache'])mkdirSync(join(work,name),{mode:0o700});
 for(const name of ['user.npmrc','global.npmrc'])writeFileSync(join(work,name),'',{flag:'wx',mode:0o600});
 return {PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'C.UTF-8',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'file',
  HOME:join(work,'home'),npm_config_cache:join(work,'npm-cache'),npm_config_userconfig:join(work,'user.npmrc'),npm_config_globalconfig:join(work,'global.npmrc'),
  npm_config_target:'22.22.1',npm_config_runtime:'node',ONNXRUNTIME_NODE_INSTALL_CUDA:'skip',INSRC_LIVE_TESTS:'0'};
}

/** Retain the entire owned build/evidence workspace on success or uncertainty.
 * The caller is an explicit developer/qualification owner, never a launch path.
 * Final guarded native proving cases and qualification signatures are separate. */
export async function prepareWslNativeCandidate({source,commit,nodeArchive,qualificationWork}) {
 const previousMask=process.umask(0o077);
 try {
 need(process.platform==='linux' && process.arch==='x64' && process.versions.node==='22.22.1' && process.getuid()>0,'Linux x64 Node22.22.1 non-root developer session');
 need(/microsoft-standard-WSL2/.test(readFileSync('/proc/sys/kernel/osrelease','utf8')),'actual WSL kernel');
 source=realpathSync(source);qualificationWork=realpathSync(qualificationWork);
 need(source===realpathSync(producerRoot),'producer must belong to the exact clean source');
 const intent=JSON.parse(readFileSync(join(qualificationWork,'intent.json'),'utf8'));
 need(intent.installationPurpose==='qualification' && dirname(qualificationWork).endsWith('/.insrc-wsl-bootstrap-v1/qualification')
  && qualificationWork.endsWith('/'+intent.enrollmentId),'private qualification workspace');
 need(process.getuid()===intent.selection.linuxUid && qualificationWork.startsWith(intent.selection.linuxHome+'/'),'current qualification user');
 for(const root of [source,qualificationWork])need(statfsSync(root).type===0xef53 && realpathSync(root)===root,'Linux ext4 roots');
 const parent=statSync(qualificationWork);need(parent.uid===process.getuid() && !(parent.mode&0o077),'private qualification owner');
 need(/^[a-f0-9]{40}$/.test(commit),'exact source commit');
 const clean={PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'C.UTF-8',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'file'};
 const git=args=>execFileSync('/usr/bin/git',args,{cwd:source,env:clean,encoding:'utf8',timeout:15000,maxBuffer:1024*1024});
 need(git(['rev-parse','HEAD']).trim()===commit && git(['status','--porcelain','--untracked-files=all'])==='','exact clean source checkout');
 need(inventoryFile(nodeArchive).sha256===archiveSha256,'pinned official Node archive');
 const work=join(qualificationWork,'fixture','native-'+randomUUID());mkdirSync(work,{mode:0o700});
 const env=createWslCandidateBuildEnvironment(work);
 const run=createRun(work,{mode:'build',budgets:{runMs:7200000,buildMs:3600000,fileMs:3600000}});
 run.environment=()=>({...env,INSRC_TEST_RUN_ID:run.runId,INSRC_TEST_ROOT:work});
 let result;
 await withRun(run,async scope=>{
  const execute=async(command,args,cwd=work,environment=env)=>{
   const observed=await scope.start(command,args,{cwd,env:environment,budgetMs:3600000});
   need(observed.code===0 && !observed.timedOut && !observed.interrupted && !observed.launchError,'owned build command; inspect '+observed.log);
   return observed;
  };
  // Authentication is independent of candidate code. Reuse the exact offline
  // provisioner, then compare the controller's Node bytes with that extraction.
  const provision=await execute('/bin/bash',[join(producerRoot,'scripts/provision-node-runtime.sh'),join(work,'runtime'),realpathSync(nodeArchive)]);
  const runtime=readFileSync(provision.log,'utf8').trim();
  need(runtime===join(work,'runtime/runtimes/node-v22.22.1-linux-x64',archiveSha256,'distribution'),'fixed owned runtime result');
  need(inventoryFile(process.execPath).sha256===inventoryFile(join(runtime,'bin/node')).sha256,'controller Node differs from authenticated runtime');
  const headers=readFileSync(join(runtime,'include/node/node_version.h'),'utf8');
  need(/#define NODE_MAJOR_VERSION 22\b/.test(headers) && /#define NODE_MINOR_VERSION 22\b/.test(headers) && /#define NODE_PATCH_VERSION 1\b/.test(headers),'owned pinned headers');
  const checkout=join(work,'candidate');
  await execute('/usr/bin/git',['-c','core.hooksPath=/dev/null','clone','--no-hardlinks','--no-checkout','--',source,checkout]);
  await execute('/usr/bin/git',['-c','core.hooksPath=/dev/null','checkout','--detach',commit],checkout);
  const npmrc=readFileSync(join(checkout,'.npmrc'),'utf8');
  need(/^target="22\.22\.1"$/m.test(npmrc) && /^runtime="node"$/m.test(npmrc),'candidate header pin');
  const buildEnv={...env,PATH:join(runtime,'bin')+':'+env.PATH,npm_config_nodedir:runtime};
  const tools=inventoryWslTools(buildEnv.PATH.split(':'));
  writeFileSync(join(work,'prerequisites.v1.json'),JSON.stringify(tools,null,2)+'\n',{flag:'wx',mode:0o600});
  need(tools.every(t=>!t.required||t.status==='present'),'required build tools absent; see prerequisites.v1.json');
  const install=await execute(join(runtime,'bin/node'),[join(runtime,'lib/node_modules/npm/bin/npm-cli.js'),'ci','--no-audit','--no-fund'],checkout,buildEnv);
  // The existing coordinator builds every required stage once, preserving its
  // input/output drift checks. It runs under the byte-identical verified Node.
  const build=createRun(checkout,{mode:'build',budgets:{runMs:7200000,buildMs:3600000,fileMs:3600000}});
  build.environment=()=>({...buildEnv,INSRC_TEST_RUN_ID:build.runId,INSRC_TEST_ROOT:checkout});
  const prepared=await withRun(build,inner=>prepareBuild(build,inner));
  const pin=openSync(checkout,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_DIRECTORY);
  let inventory;
  try{
   const filesystem={device:String(fstatSync(pin,{bigint:true}).dev),mountId:/^mnt_id:\s*(\d+)$/m.exec(readFileSync('/proc/self/fdinfo/'+pin,'utf8'))?.[1]};
   need(filesystem.mountId && statfsSync('/proc/self/fd/'+pin).type===0xef53,'candidate root mount');
   inventory=inventoryWslCandidate(checkout,{runtimeRoot:runtime,archiveSha256,tools,filesystem});
  }finally{closeSync(pin);}
  result={version:1,domain:'wsl-s1-candidate-preparation-v1',qualification:false,sourceCommit:commit,work,checkout,
   producerSha256:inventoryFile(fileURLToPath(import.meta.url)).sha256,headerInventorySha256:hash(runtimeInventory(join(runtime,'include/node'))),
   buildPolicy:{nodeVersion:'22.22.1',target:'linux-x64',nativeHeaders:'owned-runtime/include/node',npmCommand:['ci','--no-audit','--no-fund'],cuda:'skip',liveProviders:false,userConfig:'private-empty',globalConfig:'distinct-private-empty',umask:'0077'},
   controllerRunId:run.runId,buildRunId:build.runId,installLogSha256:inventoryFile(install.log).sha256,prepared,inventory};
 });
 result.cleanup=JSON.parse(readFileSync(join(run.workspace,'cleanup.json'),'utf8'));
 need(result.cleanup.confirmedClosed,'candidate build closure');
 const output=join(work,'candidate-inventory.v1.json');writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});
 return {output,sha256:inventoryFile(output).sha256,status:result.inventory.status,qualification:false};
 }finally{process.umask(previousMask);}
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [source,commit,nodeArchive,qualificationWork,...extra]=process.argv.slice(2);
 need(qualificationWork && !extra.length,'usage: prepare-wsl-native-candidate.mjs SOURCE COMMIT NODE_ARCHIVE QUALIFICATION_WORK');
 try{process.stdout.write(JSON.stringify(await prepareWslNativeCandidate({source,commit,nodeArchive,qualificationWork}))+'\n');}
 catch(error){process.stderr.write(error.message+'\n');process.stdout.write(JSON.stringify({version:1,domain:'wsl-s1-candidate-preparation-result-v1',phase:'unavailable'})+'\n');process.exitCode=2;}
}
