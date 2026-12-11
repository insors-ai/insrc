/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Private fixed metadata protocol for installed entry admission, not a daemon
// command, Windows gateway, RPC/MCP tunnel or release selector.
import { createInterface } from 'node:readline';
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const [root,operation]=process.argv.slice(2);
if(!root||realpathSync(root)!==root||!['cli','mcp','control'].includes(operation)||process.argv.length!==4
 ||process.execArgv.length||process.env.NODE_OPTIONS||process.env.NODE_PATH)throw new Error('Invalid fixed WSL entry invocation');
const {openInstalledWslEntry}=await import(pathToFileURL(join(root,'out/shared/wsl-entry-admission.js')).href);
let lease;
const send=value=>process.stdout.write(JSON.stringify(value)+'\n');
try{
 lease=await openInstalledWslEntry(root,operation);
 send({version:1,phase:'ready',root,role:lease.role,stateRoot:lease.scope.stateRoot,toolchain:lease.installation(root).toolchain});
 const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
 for await(const line of lines){
  if(line==='close-v1'){await lease.close();lease=null;send({version:1,phase:'closed'});break;}
  if(line==='check-v1'){await lease.recheck(root);send({version:1,phase:'checked'});}
  else if(line==='source-route-v1'||line==='source-control-v1'){
   const reply=await lease.run(root,async()=>{
    const {resolveSourceLaunch,resolveSourceControl}=await import(pathToFileURL(join(root,'out/shared/source-routing.js')).href);
    const route=await (line==='source-route-v1'?resolveSourceLaunch:resolveSourceControl)(lease.scope.stateRoot);
    if(!route)return null;
    const selected=line==='source-route-v1'?route.launch:route.manager.pin;
    await lease.recheck(selected.root);
    if(lease.installation(selected.root).runtime!==selected.runtime)throw Error('Source route runtime differs from its admitted owner');
    return {launchRoot:selected.root,runtime:selected.runtime,controlRoot:route.manager.pin.root,installationRoot:route.store.installationRoot};
   });
   send({version:1,phase:line==='source-route-v1'?'route':'control',route:reply});
  }else throw new Error('Unknown fixed WSL entry operation');
 }
}catch(error){process.stderr.write('WSL entry unavailable: '+String(error.message??error).slice(0,2048)+'\n');process.exitCode=2;}
finally{if(lease)await lease.close();}
