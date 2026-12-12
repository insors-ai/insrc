/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Private child of the admitted suite owner. Never installed or registered as
// an application command. The parent authenticates these bytes before launch.
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { createHash } from 'node:crypto';
import { runWslNativeOperation } from '../../wsl-native-operations.mjs';
const input=JSON.parse(readFileSync(0,'utf8'));
const root=realpathSync(input.candidate),require=createRequire(root+'/package.json');
const pins=new Map(input.nativePins.map(p=>[p.path,p.sha256]));
const verifyNative=path=>{
 const actual=realpathSync(path);if(!actual.startsWith(root+'/'))throw new Error('native resolution escaped candidate');
 const expected=pins.get(actual.slice(root.length+1));
 if(!expected||createHash('sha256').update(readFileSync(actual)).digest('hex')!==expected)throw new Error('native byte drift');
 return actual;
};
if(input.definition.file)verifyNative(root+'/'+input.definition.file);
const originalResolve=Module._resolveFilename;
Module._resolveFilename=function(...args){
 const file=originalResolve.apply(this,args);
 if(file.startsWith('/')&&!realpathSync(file).startsWith(root+'/'))throw new Error('module resolution escaped candidate');
 return file;
};
const loaded=[];
const original=process.dlopen;
process.dlopen=function(module,file,...flags){
 const actual=verifyNative(file);
 loaded.push(actual.slice(root.length+1));const value=original.call(this,module,file,...flags);verifyNative(file);return value;
};
// resolve() itself has no module effects. The operation's package must resolve
// within the measured candidate, including its transitive CommonJS imports.
if(input.definition.package&&!input.definition.file){
 const resolved=realpathSync(require.resolve(root+'/'+input.definition.package));
 if(!resolved.startsWith(root+'/'))throw new Error('package resolution escaped candidate');
}
const observed=await runWslNativeOperation(input.definition,{candidate:root,directory:input.directory,
 credentialService:input.credentialService,credentialRecovery:input.credentialRecovery,
 busAddress:process.env.DBUS_SESSION_BUS_ADDRESS,
 recheckCredentialSession:async()=>{
  // The Python parent holds these exact live service processes and pins the
  // socket directory until this child has exited. No ambient session is used.
  if(!process.env.DBUS_SESSION_BUS_ADDRESS?.startsWith(input.busPrefix))throw new Error('private bus missing');
 }});
const paths=[...new Set(readFileSync('/proc/self/maps','utf8').split('\n').flatMap(line=>{
 const match=/^\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+(\/.*)$/.exec(line);return match?[match[1]]:[];
}))].sort();
const libraries=paths.filter(p=>/\.(?:node|so(?:\.[\w.-]+)?)$/.test(p)).map(path=>({path,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')}));
process.stdout.write(JSON.stringify({...observed,nativeLoads:[...new Set(loaded)].sort(),libraries}));
