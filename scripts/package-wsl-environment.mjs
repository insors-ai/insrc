/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { constants, createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { buildSync } from 'esbuild';
import { copyNodeRuntimeAssets } from './node-runtime-assets.mjs';
import { canonicalJson } from '../out/design/corpus/canonical.js';
import { decodeWslBootstrapPolicy, WSL_BOOTSTRAP_NODE_SHA256 } from '../out/shared/wsl-bootstrap-policy.js';
import { measureWslBootstrapTree } from '../out/shared/wsl-bootstrap-assets.js';

const source = fileURLToPath(new URL('../', import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const requireValue = condition => { if (!condition) throw new Error('Invalid WSL bootstrap packaging inputs'); };
const read = path => { const s = lstatSync(path); requireValue(s.isFile()); return readFileSync(path); };
const baseNames = ['observer.exe','context-probe.exe','wsl-environment.ps1','wsl-environment-entry.ps1','wsl-environment-probe.sh','system-wsl.exe'];
export function renderWslEnvironmentProbe(policy) {
 const frozen = { ...policy.linuxProfile, contextProbeSha256: policy.contextProbeSha256, sourceActorSha256: policy.sourceActorSha256,
  sourceActorHomeRelative: '.insrc-wsl-bootstrap-v1/helpers/' + policy.sourceActorSha256 + '/insrc-source-actor' };
 const template = read(join(source, 'scripts/wsl-environment-probe.sh')).toString('utf8');
 const marker = "POLICY_WIRE = '__INSRC_WSL_PREFLIGHT_POLICY_V1__'";
 requireValue(template.split(marker).length === 2);
 return Buffer.from(template.replace(marker, () => 'POLICY_WIRE = ' + JSON.stringify(canonicalJson(frozen))));
}

/** Build-time API. A caller supplies its authenticated base assets and signing
 * owner; runtime requests cannot supply these values. This does not compile or
 * qualify a Windows release, issue grants or enable production support. */
export function packageWslEnvironment({ policy: input, baseDirectory, output, nodeArchive, sourceActor, signingKey }) {
 requireValue(process.platform === 'linux' && process.arch === 'x64' && process.versions.node === '22.22.1');
 const policy = decodeWslBootstrapPolicy(input), key = createPrivateKey(signingKey);
 const publicKey = createPublicKey(key), der = publicKey.export({ format: 'der', type: 'spki' });
 requireValue(der.toString('base64') === policy.installerPublicKey && key.asymmetricKeyType === 'rsa');
 const inventory = read(join(baseDirectory, 'bootstrap.inventory.v1')), signature = read(join(baseDirectory, 'bootstrap.inventory.v1.sig'));
 requireValue(verify('sha256', Buffer.concat([Buffer.from('insrc.wsl.bootstrap-inventory.v1\0'), inventory]),
  { key: publicKey, padding: constants.RSA_PKCS1_PADDING }, signature));
 const lines = inventory.toString('ascii').split('\n');
 requireValue(inventory.every(b => b === 10 || b >= 32 && b <= 126) && lines.length === 12
  && lines.slice(0,5).join('\n') === ['insrc-wsl-bootstrap-inventory-v1','lane='+policy.lane,'role=installer','operation=s1-fixed-v1','sequence=1'].join('\n') && lines[11] === '');
 const originals = new Map();
 baseNames.forEach((name, index) => {
  const [path, length, digest, extra] = lines[index + 5].split(' ');
  requireValue(path === name && extra === undefined && /^[1-9][0-9]*$/.test(length) && Number(length) <= 16777216 && /^[a-f0-9]{64}$/.test(digest));
  if (name !== 'system-wsl.exe') {
   const bytes = read(join(baseDirectory, name)); requireValue(bytes.length === Number(length) && hash(bytes) === digest); originals.set(name, bytes);
  }
 });
 requireValue(hash(originals.get('context-probe.exe')) === policy.contextProbeSha256
  && originals.get('wsl-environment-probe.sh').equals(renderWslEnvironmentProbe(policy)));
 const archive = read(nodeArchive), actor = read(sourceActor);
 requireValue(archive.length <= 167772160 && hash(archive) === WSL_BOOTSTRAP_NODE_SHA256
  && hash(actor) === policy.sourceActorSha256 && actor.subarray(0,5).equals(Buffer.from([127,69,76,70,2])) && actor.readUInt16LE(18) === 62);
 output = resolve(output); mkdirSync(output, { mode: 0o700 });
 const payload = join(output, 'linux-payload'); mkdirSync(payload, { mode: 0o700 });
 const put = (name, bytes, executable = false) => {
  mkdirSync(dirname(join(payload,name)), { recursive: true, mode: 0o700 });
  writeFileSync(join(payload,name), bytes, { flag: 'wx', mode: executable ? 0o700 : 0o600 });
 };
 copyNodeRuntimeAssets(source,payload);
 put('package.json', canonicalJson({ type: 'module', private: true }));
 put('bootstrap-policy.v1.json', canonicalJson(policy));
 put('out/bin/insrc-source-actor',actor,true);
 for (const name of ['fs-ext.js','package.json','build/Release/fs_ext.node','LICENSE.txt']) put('node_modules/fs-ext/'+name,read(join(source,'node_modules/fs-ext',name)));
 put('LICENSE',read(join(source,'LICENSE')));
 const bundled = buildSync({absWorkingDir:source,entryPoints:['src/bin/insrc-wsl-environment.ts'],bundle:true,
  platform:'node',format:'esm',target:'node22',write:false,metafile:true,
  banner:{js:'import { createRequire as __insrcCreateRequire } from "node:module";const require=__insrcCreateRequire(import.meta.url);'},
  define:{__INSRC_WSL_BOOTSTRAP_POLICY__:JSON.stringify(canonicalJson(policy))},logLevel:'silent'});
 requireValue(bundled.outputFiles.length===1&&bundled.outputFiles[0].contents.length<=8388608);
 writeFileSync(join(output,'bootstrap.build-inputs.json'),canonicalJson(bundled.metafile),{flag:'wx',mode:0o600});
 put('out/bin/insrc-wsl-environment.js',bundled.outputFiles[0].contents);
 // Normalize every measured mode before hashing; preserve public asset names.
 function modes(directory) {
  chmodSync(directory,0o700);
  for (const name of readdirSync(directory)) {
   const path=join(directory,name),stat=lstatSync(path);
   if(stat.isDirectory())modes(path);else{requireValue(stat.isFile());chmodSync(path,name.endsWith('.sh')||name==='insrc-source-actor'?0o700:0o600);}
  }
 }
 modes(payload);
 const manifest=canonicalJson(measureWslBootstrapTree(payload),65536);
 writeFileSync(join(output,'wsl-linux-files.v1.json'),manifest,{flag:'wx',mode:0o600});
 const names=JSON.parse(manifest).entries.map(e=>e.path);
 const tar=execFileSync('/usr/bin/tar',['--format=ustar','--mtime=@0','--owner=0','--group=0','--numeric-owner','--no-recursion','-cf','-','-C',payload,...names],{maxBuffer:16777216});
 const compressed=gzipSync(tar,{level:9});requireValue(compressed.length<=8388608);
 writeFileSync(join(output,'wsl-linux-bootstrap.tar.gz'),compressed,{flag:'wx',mode:0o600});
 copyFileSync(nodeArchive,join(output,'node-v22.22.1-linux-x64.tar.gz'));
 const digests={ 'wsl-linux-bootstrap.tar.gz':hash(compressed),'wsl-linux-files.v1.json':hash(manifest),'node-v22.22.1-linux-x64.tar.gz':WSL_BOOTSTRAP_NODE_SHA256 };
 let launcher=read(join(source,'scripts/wsl-linux-bootstrap.py')).toString('utf8');
 const probe=read(join(source,'scripts/wsl-environment-probe.sh')).toString('utf8');
 const start=probe.indexOf('import base64, ctypes,'),end=probe.indexOf('\ndef digest_image(');
 requireValue(start>0&&end>start&&launcher.split('# __INSRC_WSL_BOOTSTRAP_PRIMITIVES__').length===2&&launcher.split('__INSRC_WSL_BOOTSTRAP_CONSTANTS__').length===2);
 launcher=launcher.replace('# __INSRC_WSL_BOOTSTRAP_PRIMITIVES__',()=>probe.slice(start,end))
  .replace('__INSRC_WSL_BOOTSTRAP_CONSTANTS__',Buffer.from(canonicalJson({policy,digests})).toString('base64'));
 requireValue(Buffer.byteLength(launcher)<=262144);
 writeFileSync(join(output,'wsl-linux-bootstrap.py'),launcher,{flag:'wx',mode:0o600});
 const extras=['wsl-linux-bootstrap.py','wsl-linux-bootstrap.tar.gz','node-v22.22.1-linux-x64.tar.gz','wsl-linux-files.v1.json'];
 const environment=Buffer.from(['insrc-wsl-environment-inventory-v1','lane='+policy.lane,'role=installer','operation=environment-v1','sequence=1',
  'baseInventorySha256='+hash(inventory),'nodeVersion=22.22.1','linuxTarget=linux-x64','nodeArchiveSha256='+WSL_BOOTSTRAP_NODE_SHA256,
  ...extras.map(name=>{const bytes=read(join(output,name));return name+' '+bytes.length+' '+hash(bytes);}), ''].join('\n'));
 writeFileSync(join(output,'bootstrap.environment.inventory.v1'),environment,{flag:'wx',mode:0o600});
 writeFileSync(join(output,'bootstrap.environment.inventory.v1.sig'),sign('sha256',Buffer.concat([Buffer.from('insrc.wsl.environment-inventory.v1\0'),environment]),{key,padding:constants.RSA_PKCS1_PADDING}),{flag:'wx',mode:0o600});
 for(const [name,bytes] of originals)writeFileSync(join(output,name),bytes,{flag:'wx',mode:0o600});
 writeFileSync(join(output,'bootstrap.inventory.v1'),inventory,{flag:'wx',mode:0o600});writeFileSync(join(output,'bootstrap.inventory.v1.sig'),signature,{flag:'wx',mode:0o600});
 const modulus=Buffer.from(publicKey.export({format:'jwk'}).n,'base64url').toString('base64');
 const prepared=read(join(source,'src/native/wsl-environment/bootstrap.cs')).toString('utf8')
  .replace('__INSRC_WSL_INSTALLER_RSA_MODULUS__',modulus).replace('__INSRC_WSL_INSTALLER_LANE__',policy.lane)
  .replace('__INSRC_WSL_INVENTORY_SHA256__',hash(inventory)).replace('__INSRC_WSL_ENVIRONMENT_INVENTORY_SHA256__',hash(environment));
 requireValue(!prepared.includes('__INSRC_WSL_'));
 writeFileSync(join(output,'bootstrap.prepared.cs'),prepared,{flag:'wx',mode:0o600});
 writeFileSync(join(output,'profile-store.cs'),read(join(source,'src/native/wsl-environment/profile-store.cs')),{flag:'wx',mode:0o600});
 return { version:1,domain:'wsl-s1-packaged-bootstrap-v1',inventoryDigest:hash(environment),payloadManifestDigest:hash(manifest),output };
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [policy,baseDirectory,output,nodeArchive,sourceActor,key,...extra]=process.argv.slice(2);
 if(!key||extra.length)throw new Error('usage: package-wsl-environment.mjs POLICY_JSON BASE_DIRECTORY OUTPUT NODE_ARCHIVE SOURCE_ACTOR RSA_SIGNING_KEY');
 process.stdout.write(JSON.stringify(packageWslEnvironment({policy:JSON.parse(read(policy)),baseDirectory,output,nodeArchive,sourceActor,signingKey:read(key)}))+'\n');
}
