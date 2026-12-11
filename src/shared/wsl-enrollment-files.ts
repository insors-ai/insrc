/* Copyright (c) Procix Software India. Licensed under the MIT License. */
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, opendirSync, readFileSync, readSync, renameSync, statfsSync, writeFileSync } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { userInfo } from 'node:os';
import { canonicalJson } from '../design/corpus/canonical.js';
import { parseWslJson } from './wsl-codec.js';

export class WslEnrollmentStorageError extends Error {
 constructor(readonly reason: 'context' | 'recovery' | 'capacity' | 'busy' | 'unavailable') { super(`WSL enrollment storage: ${reason}`); this.name = 'WslEnrollmentStorageError'; }
}
export const refuseEnrollment = (reason: WslEnrollmentStorageError['reason']): never => { throw new WslEnrollmentStorageError(reason); };
export interface WslEnrollmentFilesystemScope {
 readonly home: string; readonly uid: number; readonly user: string;
 readonly bootId: string; readonly device: string; readonly mountId: string;
 readonly filesystemUuid: string;
}
export type WslEnrollmentFilesystemEvent = `${'before'|'after'}-${'directory-create'|'file-create'|'file-write'|'file-read'|'file-sync'|'directory-sync'|'rename'}`;
interface FilesystemControl {
 readonly signal?: AbortSignal | undefined;
 readonly fault?: ((event: WslEnrollmentFilesystemEvent) => void) | undefined;
}
interface LockBinding { flockSync(fd: number, operation: string): void }
/** Reuse the installed project-memory fs-ext dependency's kernel primitive,
 * without importing project-memory, databases or its ownership policy. */
async function kernelLock(): Promise<LockBinding> {
 const name = 'fs-ext'; let value: unknown;
 try { const module = await import(name) as { default?: unknown }; value = module.default ?? module; }
 catch { return refuseEnrollment('unavailable'); }
 if (!value || typeof (value as Partial<LockBinding>).flockSync !== 'function') return refuseEnrollment('unavailable');
 return value as LockBinding;
}
export async function prepareEnrollmentKernelLock(): Promise<void> { await kernelLock(); }
const same = (a: BigIntStats, b: BigIntStats) => a.dev === b.dev && a.ino === b.ino;
export function enrollmentPath(path: string): void {
 if (!isAbsolute(path) || path === '/' || path !== resolve(path) || path.endsWith('/') || /[\x00-\x1f\x7f]/.test(path) || Buffer.byteLength(path) > 4096) refuseEnrollment('context');
}
export function currentEnrollmentUser(scope: WslEnrollmentFilesystemScope): void {
 const actual = userInfo();
 if (process.platform !== 'linux' || !process.getuid || !process.geteuid || process.getuid() === 0 || process.getuid() !== process.geteuid()
  || actual.uid !== scope.uid || process.getuid() !== scope.uid || actual.username !== scope.user || actual.homedir !== scope.home
  || readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim() !== scope.bootId) refuseEnrollment('context');
 enrollmentPath(scope.home);
}
function owned(stat: BigIntStats, uid: number, directory: boolean): void {
 if ((directory ? !stat.isDirectory() : !stat.isFile()) || stat.uid !== BigInt(uid) || (stat.mode & 0o077n) !== 0n || (!directory && (stat.nlink !== 1n || stat.size > 65536n))) refuseEnrollment('recovery');
}
/** SourceInstallationStore's pinned-descriptor pattern, extended to every
 * ancestor and a separate enrollment namespace; never uses its release journal. */
export class WslEnrollmentFiles {
 private readonly pins = new Map<string,{ fd: number; stat: BigIntStats; private: boolean }>();
 private guard: { directory: string; fd: number; stat: BigIntStats } | undefined;
 constructor(private readonly scope: WslEnrollmentFilesystemScope,private readonly control?: FilesystemControl) { currentEnrollmentUser(scope); }
 private checkpoint(event: WslEnrollmentFilesystemEvent): void {this.control?.signal?.throwIfAborted();this.control?.fault?.(event);this.control?.signal?.throwIfAborted();}
 private flush(fd: number,directory: boolean): void {
  this.checkpoint(directory?'before-directory-sync':'before-file-sync');fsyncSync(fd);this.checkpoint(directory?'after-directory-sync':'after-file-sync');
 }
 directory(path: string, privacy = true): number {
  enrollmentPath(path);
  let current = '/';
  if (!this.pins.has('/')) {
   const fd = openSync('/',constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
   this.pins.set('/',{ fd, stat: fstatSync(fd,{bigint:true}), private:false });
  }
  for (const component of path.slice(1).split('/')) {
   const parent = this.pins.get(current)!; current = join(current,component);
   if (!this.pins.has(current)) {
    const fd = openSync(`/proc/self/fd/${parent.fd}/${component}`,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    const stat = fstatSync(fd,{bigint:true});
    this.pins.set(current,{fd,stat,private:false});
   }
   const pin = this.pins.get(current)!;
   if (!pin.stat.isDirectory() || (pin.stat.uid !== 0n && pin.stat.uid !== BigInt(this.scope.uid)) || (pin.stat.mode&0o022n)!==0n) refuseEnrollment('recovery');
   if (current === this.scope.home || current.startsWith(this.scope.home+'/')) this.filesystem(pin.fd);
  }
  const pin = this.pins.get(path)!;
  if (privacy) { owned(fstatSync(pin.fd,{bigint:true}),this.scope.uid,true); pin.private = true; }
  this.recheck(); return pin.fd;
 }
 private filesystem(fd: number): void {
  const stat = fstatSync(fd,{bigint:true}), fs = statfsSync(`/proc/self/fd/${fd}`,{bigint:true});
  const match = /^mnt_id:\s*([0-9]+)$/m.exec(readFileSync(`/proc/self/fdinfo/${fd}`,'utf8'));
  if (fs.type !== 0xef53n || String(stat.dev) !== this.scope.device || match?.[1] !== this.scope.mountId) refuseEnrollment('context');
 }
 recheck(): void {
  this.control?.signal?.throwIfAborted();
  currentEnrollmentUser(this.scope);
  for (const [path,pin] of this.pins) {
   const now = fstatSync(pin.fd,{bigint:true}), named = lstatSync(path,{bigint:true});
   if (!now.isDirectory() || !named.isDirectory() || !same(now,pin.stat) || !same(now,named)
    || now.uid !== pin.stat.uid || now.gid !== pin.stat.gid || now.mode !== pin.stat.mode) refuseEnrollment('recovery');
   if (pin.private) owned(now,this.scope.uid,true);
   if (path === this.scope.home || path.startsWith(this.scope.home+'/')) this.filesystem(pin.fd);
  }
  if (this.guard) {
   const now=fstatSync(this.guard.fd,{bigint:true}), named=lstatSync(this.path(this.guard.directory,'enrollment.lock'),{bigint:true});
   owned(now,this.scope.uid,false);
   if (now.size!==0n || !same(now,this.guard.stat) || !same(now,named)) refuseEnrollment('recovery');
  }
 }
 path(directory: string, name: string): string {
  if (!name || name === '.' || name === '..' || /[/\\\x00-\x1f\x7f]/.test(name)) return refuseEnrollment('context');
  const pin = this.pins.get(directory); if (!pin) return refuseEnrollment('context');
  return `/proc/self/fd/${pin.fd}/${name}`;
 }
 entries(directory: string, maximum: number, overflow: 'capacity' | 'recovery' = 'capacity'): string[] {
  const fd = this.directory(directory), names: string[] = [], stream = opendirSync(`/proc/self/fd/${fd}`);
  try { let entry; while ((entry=stream.readSync())) { if (names.length>=maximum) return refuseEnrollment(overflow); names.push(entry.name); } }
  finally { stream.closeSync(); }
  this.recheck(); return names;
 }
 createDirectory(path: string): void {
  this.directory(dirname(path),false); this.recheck();
  this.checkpoint('before-directory-create');mkdirSync(this.path(dirname(path),path.slice(dirname(path).length+1)),{mode:0o700});this.checkpoint('after-directory-create');
  this.directory(path); this.sync(dirname(path));
 }
 sync(path: string): void { this.flush(this.directory(path,false),true); this.recheck(); }
 read(directory: string, name: string, missing = false): string | undefined {
  this.directory(directory); let fd: number;
  try { fd=openSync(this.path(directory,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK); }
  catch (error) { if (missing && (error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
  try {
   const before=fstatSync(fd,{bigint:true}); owned(before,this.scope.uid,false);
   if (before.size < 1n) return refuseEnrollment('recovery');
   this.checkpoint('before-file-read');const b=Buffer.alloc(Number(before.size)+1), count=readSync(fd,b,0,b.length,0);this.checkpoint('after-file-read');
   const after=fstatSync(fd,{bigint:true}), named=lstatSync(this.path(directory,name),{bigint:true});
   owned(after,this.scope.uid,false);
   if (count!==Number(before.size) || !same(before,after) || !same(after,named) || before.mtimeNs!==after.mtimeNs || before.ctimeNs!==after.ctimeNs) return refuseEnrollment('recovery');
   parseWslJson(b.subarray(0,count)); this.flush(fd,false); this.sync(directory); this.recheck();
   return new TextDecoder('utf-8',{fatal:true}).decode(b.subarray(0,count));
  } finally { closeSync(fd); }
 }
 writeNew(directory: string, name: string, value: unknown): string {
  const bytes=canonicalJson(value,65536); parseWslJson(bytes);
  this.directory(directory); this.recheck();
  this.checkpoint('before-file-create');const fd=openSync(this.path(directory,name),constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  try { this.checkpoint('after-file-create');this.checkpoint('before-file-write');writeFileSync(fd,bytes);this.checkpoint('after-file-write');this.flush(fd,false); owned(fstatSync(fd,{bigint:true}),this.scope.uid,false); }
  finally { closeSync(fd); }
  this.sync(directory);
  if (this.read(directory,name)!==bytes) return refuseEnrollment('recovery'); return bytes;
 }
 rename(directory: string, from: string, to: string): void {
  this.directory(directory); this.recheck();this.checkpoint('before-rename');renameSync(this.path(directory,from),this.path(directory,to));this.checkpoint('after-rename');this.sync(directory);
 }
 identity(path: string): { readonly filesystemUuid: string; readonly inode: string } {
  const fd=this.directory(path), stat=fstatSync(fd,{bigint:true});
  return { filesystemUuid:this.scope.filesystemUuid, inode:String(stat.ino) };
 }
 async lock<T>(directory: string, work: () => Promise<T>): Promise<T> {
  const binding=await kernelLock(); this.directory(directory); this.recheck();
  const fd=openSync(this.path(directory,'enrollment.lock'),constants.O_RDWR|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
   const original=fstatSync(fd,{bigint:true}); owned(original,this.scope.uid,false); if (original.size!==0n) return refuseEnrollment('recovery');
   try { binding.flockSync(fd,'exnb'); } catch (error) { if ((error as NodeJS.ErrnoException).code==='EAGAIN' || (error as NodeJS.ErrnoException).code==='EWOULDBLOCK') return refuseEnrollment('busy'); throw error; }
   this.guard={directory,fd,stat:original};
   this.recheck(); const result=await work();
   if (!same(original,lstatSync(this.path(directory,'enrollment.lock'),{bigint:true}))) return refuseEnrollment('recovery');
   owned(fstatSync(fd,{bigint:true}),this.scope.uid,false); this.recheck(); return result;
  } finally { this.guard=undefined; closeSync(fd); }
 }
 createLock(directory: string): void {
  this.directory(directory);this.checkpoint('before-file-create');const fd=openSync(this.path(directory,'enrollment.lock'),constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  try {this.checkpoint('after-file-create');this.flush(fd,false); owned(fstatSync(fd,{bigint:true}),this.scope.uid,false); } finally { closeSync(fd); }
  this.sync(directory);
 }
 close(): void { const pins=[...this.pins.values()].reverse(); this.pins.clear(); for (const pin of pins) closeSync(pin.fd); }
}
