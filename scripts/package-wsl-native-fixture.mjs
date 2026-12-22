/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Developer fixture packaging only; no signing, installation or public CLI.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync,cpSync,lstatSync,mkdirSync,readFileSync,readdirSync,writeFileSync } from 'node:fs';
import { join,relative,resolve } from 'node:path';
import { build } from 'esbuild';
import { canonicalJson } from '../out/design/corpus/canonical.js';

/** The controller freezes public policy and separately authenticates the exact
 * output/owned runtime before launch. Request data cannot select a key, image,
 * namespace or command in the bundled worker. Its only effectful stages require
 * genuine installer/qualification grants against these measured bytes. */
export async function packageWslNativeFixture({sourceRoot,output,bootstrapPayload,platformBaseline,config}){
 assert.equal(config.intent.installationPurpose,'qualification');assert.ok(!Object.hasOwn(config.intent,'bootstrapArtifactDigest'));
 assert.equal(config.bootstrapPolicy.lane,'source');
 const source=resolve(sourceRoot),destination=resolve(output),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
 const baseline=JSON.parse(readFileSync(platformBaseline,'utf8'));
 assert.ok(Array.isArray(baseline)&&baseline.length>0&&baseline.length<=25000);
 // Create-only staging makes every correction a new frozen package.
 mkdirSync(destination,{mode:0o700});mkdirSync(join(destination,'scripts/__tests__/fixtures'),{recursive:true,mode:0o700});
 writeFileSync(join(destination,'platform-baseline.v1.json'),canonicalJson(baseline,4194304),{flag:'wx',mode:0o600});
 const bundled=await build({absWorkingDir:source,entryPoints:['scripts/__tests__/fixtures/wsl-native-suite-entry.mjs'],bundle:true,
  platform:'node',format:'esm',target:'node22',write:false,metafile:true,logLevel:'silent',
  banner:{js:'import { createRequire as __createRequire } from "node:module";const require=__createRequire(import.meta.url);'},
  define:{__INSRC_WSL_NATIVE_POLICY__:JSON.stringify(config)},
  plugins:[{name:'library-only-helpers',setup(builder){
   // Imported packaging/runtime helpers also have standalone CLI guards. Their
   // import.meta.url becomes this bundle's URL, so explicitly compile those
   // guards out. The fixture entry itself retains its actual argv checks.
   builder.onLoad({filter:/scripts\/[^/]+\.mjs$/},args=>({contents:readFileSync(args.path,'utf8').replaceAll('process.argv[1]','undefined'),loader:'js'}));
  }}],
 });
 assert.equal(bundled.outputFiles.length,1);assert.ok(bundled.outputFiles[0].contents.length<=8388608);
 writeFileSync(join(destination,'scripts/entry.mjs'),bundled.outputFiles[0].contents,{flag:'wx',mode:0o600});
 const fixedFixtures=[
  'wsl-native-case-owner.py','wsl-native-case-worker.mjs','wsl-qualification-supervisor.py',
  'wsl-qualification-projection.py','wsl-qualification-images.py','wsl-qualification-trace.py',
  'wsl-qualification-disposal.py','wsl-qualification-channel.py',
  'wsl-qualification-case-launch.py','wsl-qualification-scope.py','wsl-qualification-control-launch.py',
  'wsl-qualification-baseline.py','wsl-qualification-readiness.ps1','wsl-qualification-export-controller.ps1',
 ];
 for(const name of fixedFixtures)cpSync(join(source,'scripts/__tests__/fixtures',name),join(destination,'scripts/__tests__/fixtures',name),{errorOnExist:true,force:false});
 cpSync(join(source,'scripts/wsl-native-operations.mjs'),join(destination,'scripts/wsl-native-operations.mjs'),{errorOnExist:true,force:false});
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
 const harnessFingerprint=hash(wire),fixtureNamespaceDigest=hash(canonicalJson({version:1,domain:'wsl-native-fixtures-v1',namespaceRoot:config.namespaceRoot}));
 const bootstrapArtifactDigest=hash(canonicalJson({version:1,domain:'wsl-native-fixture-bootstrap-v1',harnessFingerprint,bootstrapSha256:config.bootstrapSha256,runtime:config.runtimeInventorySha256}));
 return {manifest,harnessFingerprint,fixtureNamespaceDigest,bootstrapArtifactDigest,intent:{...config.intent,bootstrapArtifactDigest},
  entrySha256:hash(bundled.outputFiles[0].contents),manifestSha256:hash(wire),buildInputs:bundled.metafile};
}
