/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Private native qualification fixture packaging. No signing or installed CLI.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync,cpSync,lstatSync,mkdirSync,readFileSync,readdirSync,writeFileSync } from 'node:fs';
import { join,relative,resolve } from 'node:path';
import { build } from 'esbuild';
import { canonicalJson } from '../out/design/corpus/canonical.js';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function replaceOnce(source,needle,replacement){
 assert.equal(source.split(needle).length,2,'current native fixture injection seam changed');
 return source.replace(needle,replacement);
}

/** Keep the real bootstrap's authenticated assets, startup handshake, job and
 * deadlines. Only its private profile execution gets a fixture envelope/fault
 * callback; the production profile codec/filesystem implementation is intact. */
export function prepareWslEnrollmentHost({preparedBootstrap,profileSource,fixtureSource,root,ownerSid,profilePrefix}){
 assert.match(root,/^[A-Z]:\\[^\0\r\n]+$/);assert.match(ownerSid,/^S-(?:[0-9]+-)+[0-9]+$/);
 assert.match(profilePrefix,/^[a-z0-9][a-z0-9-]{0,20}$/);
 assert.ok(!preparedBootstrap.includes('__INSRC_WSL_'),'bootstrap must already be independently prepared');
 const expression='new WindowsProfileStore(WindowsProfileStore.FixedRoot(),null).Execute(request[4])';
 let bootstrap=replaceOnce(preparedBootstrap,expression,'EnrollmentNativeFixture.Execute(request[4])');
 const marker='   if(reason!=null&&closed&&stderr!=null)';
 bootstrap=replaceOnce(bootstrap,marker,
  '   if(args[0]=="profile-v1")Console.Error.WriteLine("insrc t16 host-job-closed "+(closed?"true":"false"));\n'+marker);
 const profiles=replaceOnce(profileSource,
  'return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"insrc-wsl-profiles-v1");',
  'return '+JSON.stringify(root)+';');
 const fixture=replaceOnce(replaceOnce(fixtureSource,'__INSRC_T16_PROFILE_PREFIX__',profilePrefix),'__INSRC_T16_OWNER_SID__',ownerSid);
 return {bootstrap,profiles,fixture,sourceHashes:{bootstrap:hash(bootstrap),profiles:hash(profiles),fixture:hash(fixture)}};
}

/** Fixed enrollment entry, frozen public policy and a create-only measured
 * payload, following the existing native-suite fixture composition. */
export async function packageWslEnrollmentFixture({sourceRoot,output,bootstrapPayload,config}){
 assert.equal(config.bootstrapPolicy.lane,'source');assert.equal(config.selection.linuxUid,1000);
 assert.ok(config.namespaceRoot.startsWith(config.selection.linuxHome+'/'));
 assert.notEqual(config.namespaceRoot,join(config.selection.linuxHome,'.insrc'));
 const source=resolve(sourceRoot),destination=resolve(output);
 mkdirSync(destination,{mode:0o700});mkdirSync(join(destination,'scripts'),{mode:0o700});
 const result=await build({absWorkingDir:source,entryPoints:['scripts/__tests__/fixtures/wsl-enrollment-native-entry.mjs'],
  bundle:true,platform:'node',format:'esm',target:'node22',write:false,metafile:true,logLevel:'silent',
  banner:{js:'import { createRequire as __createRequire } from "node:module";const require=__createRequire(import.meta.url);'},
  define:{__INSRC_WSL_ENROLLMENT_POLICY__:JSON.stringify(config)},
  plugins:[{name:'library-only-helpers',setup(builder){
   builder.onLoad({filter:/scripts\/[^/]+\.mjs$/},args=>({contents:readFileSync(args.path,'utf8').replaceAll('process.argv[1]','undefined'),loader:'js'}));
  }}],
 });
 assert.equal(result.outputFiles.length,1);assert.ok(result.outputFiles[0].contents.length<=8388608);
 assert.ok(!Object.keys(result.metafile.inputs).some(path=>/src\/db\/|src\/daemon\/index\.|node_modules\/(?:@lancedb|lmdb|keytar)/.test(path)),'enrollment must not import application/store implementations');
 writeFileSync(join(destination,'scripts/entry.mjs'),result.outputFiles[0].contents,{flag:'wx',mode:0o600});
 cpSync(join(source,'scripts/__tests__/fixtures/wsl-native-candidate-driver.py'),join(destination,'scripts/owner.py'),{errorOnExist:true,force:false});
 cpSync(join(bootstrapPayload,'node_modules/fs-ext'),join(destination,'node_modules/fs-ext'),{recursive:true,errorOnExist:true,force:false});
 mkdirSync(join(destination,'src/assets'),{recursive:true,mode:0o700});
 cpSync(join(source,'src/assets/node-runtime-policy.json'),join(destination,'src/assets/node-runtime-policy.json'),{errorOnExist:true,force:false});
 const manifest=[];
 function visit(directory){
  chmodSync(directory,0o700);
  for(const name of readdirSync(directory).sort()){
   const path=join(directory,name),stat=lstatSync(path);assert.ok(!stat.isSymbolicLink());
   if(stat.isDirectory())visit(path);
   else{assert.ok(stat.isFile());chmodSync(path,0o600);manifest.push({path:relative(destination,path),sha256:hash(readFileSync(path))});}
  }
 }
 visit(destination);
 const wire=canonicalJson(manifest,1048576);writeFileSync(join(destination,'harness-manifest.v1.json'),wire,{flag:'wx',mode:0o600});
 const harnessFingerprint=hash(wire),fixtureNamespaceDigest=hash(canonicalJson({version:1,domain:'wsl-enrollment-native-fixture-v1',namespaceRoot:config.namespaceRoot}));
 const bootstrapArtifactDigest=hash(canonicalJson({version:1,domain:'wsl-enrollment-native-bootstrap-v1',harnessFingerprint,
  bootstrapSha256:config.bootstrapSha256,profileImageSha256:config.profileImageSha256,runtime:config.runtimeInventorySha256}));
 return {manifest,harnessFingerprint,fixtureNamespaceDigest,bootstrapArtifactDigest,entrySha256:hash(result.outputFiles[0].contents),manifestSha256:hash(wire),buildInputs:result.metafile};
}
