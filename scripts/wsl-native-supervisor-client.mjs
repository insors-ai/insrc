/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { spawnSync } from 'node:child_process';
import { Socket } from 'node:net';
import { createInterface } from 'node:readline';

const MAX_REQUEST = 32 * 1024 * 1024;
const MAX_RESPONSE = 32 * 1024 * 1024;
const PEER_CHECK = `
import os, socket, struct
with socket.socket(fileno=3) as peer:
 if peer.family != socket.AF_UNIX or peer.type != socket.SOCK_STREAM:
  raise SystemExit(2)
 pid, uid, gid = struct.unpack('3i', peer.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
 if pid <= 1 or uid != 0 or gid != 0 or os.getuid() == 0:
  raise SystemExit(2)
 fd = os.pidfd_open(pid)
 os.close(fd)
`;

/** Consume the invocation's inherited channel. No address or PID is accepted. */
export function connectWslQualificationSupervisor() {
 const identity = spawnSync('/usr/bin/python3', ['-I','-S','-B','-c',PEER_CHECK], {
  stdio:['ignore','ignore','ignore',3],env:{LANG:'C'},timeout:3000,
 });
 if(identity.error || identity.status!==0)throw new Error('authenticated WSL qualification supervisor unavailable');
 const socket=new Socket({fd:3,readable:true,writable:true});
 let pending=null, closed=false, buffered=0, nextSequence=0;
 const lines=createInterface({input:socket,crlfDelay:Infinity});
 function fail(error){
  const operation=pending;
  pending=null;
  closed=true;
  if(operation){clearTimeout(operation.timer);operation.reject(error);}
  socket.destroy();
 }
 socket.prependListener('data',chunk=>{
  buffered+=chunk.length;
  if(buffered>MAX_RESPONSE)fail(new Error('qualification supervisor response exceeds budget'));
 });
 socket.on('error',()=>fail(new Error('qualification supervisor channel failed')));
 socket.on('close',()=>fail(new Error('qualification supervisor channel closed')));
 lines.on('line',line=>{
  const operation=pending;
  if(closed)return;
  if(!operation||Buffer.byteLength(line)>MAX_RESPONSE){
   fail(new Error('unexpected qualification supervisor response'));
   return;
  }
  let response;
  try{response=JSON.parse(line);}catch{
   fail(new Error('invalid qualification supervisor response'));
   return;
  }
  if(response?.version!==1||response.sequence!==operation.sequence){
   fail(new Error('qualification supervisor response correlation failed'));
   return;
  }
  if(response.status==='confirm-export-authority'){
   if(!operation.confirmExportAuthority){
    fail(new Error('unexpected post-export qualification authority request'));
    return;
   }
   const confirm=operation.confirmExportAuthority;
   operation.confirmExportAuthority=undefined;
   buffered=0;
   void Promise.resolve().then(confirm).then(validUntil=>{
    if(closed||pending!==operation)return;
    if(!Number.isSafeInteger(validUntil)||validUntil<=Date.now())throw new Error('qualification authority expired');
    socket.write(JSON.stringify({version:1,sequence:operation.sequence,command:response.status,value:validUntil})+'\n');
   }).catch(error=>fail(error));
   return;
  }
  pending=null;
  buffered=0;
  clearTimeout(operation.timer);
  if(response.status==='ok')operation.resolve(response.result);
  else operation.reject(new Error('qualification supervisor refused '+operation.command));
 });
 return {
  async request(command,value,timeout=40000,confirmExportAuthority){
   if(closed||pending)throw new Error('qualification supervisor channel unavailable');
   const sequence=++nextSequence;
   const message=JSON.stringify({version:1,sequence,command,value})+'\n';
   if(Buffer.byteLength(message)>MAX_REQUEST)throw new Error('qualification supervisor request exceeds budget');
   return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>fail(new Error('qualification supervisor deadline')),timeout);
    pending={timer,sequence,command,resolve,reject,confirmExportAuthority};
    socket.write(message);
   });
  },
  close(){
   fail(new Error('qualification supervisor channel closed'));
  },
 };
}
