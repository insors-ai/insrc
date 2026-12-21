/** Private descriptor-bound chat migration IO; callers still verify native scope. */
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, opendirSync, readSync, writeSync, linkSync, unlinkSync } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, basename, join } from 'node:path';
import { assertQaGenerationPath, qaGenerationId } from './qa-generation-paths.js';
const same = (a: BigIntStats, b: BigIntStats) => a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
/** Descriptor-pinned ancestor traversal follows the existing native enrollment
 * and source-installation pattern, without coupling to those lifecycle stores. */
export type QaAtomicFilePoint = 'temp-created' | 'temp-partial' | 'temp-synced' | 'linked' | 'temp-unlinked' | 'directory-synced';
export interface QaAtomicFileEvent {readonly path:string;readonly point:QaAtomicFilePoint}
/** Native observer/fault port. Paths identify reached operations, never content.
 * Not exposed through maintenance CLI arguments or browser/config payloads. */
export interface QaMigrationIoEvent {
  readonly operation: 'directory' | 'generation' | 'write' | 'copy' | 'sync' | 'backup' | 'stage-queue';
  readonly path: string;
  readonly point: 'before' | 'created' | 'partial' | 'written' | 'file-synced' | 'directory-synced' | 'cutover' | 'guards-committed' | 'item-recorded' | 'import-committed';
  readonly source?: string | undefined;
  readonly bytes?: number | undefined;
}
export type QaMigrationIoCheckpoint = (event: QaMigrationIoEvent) => void;
export class QaNativeFiles {
  constructor(private readonly atomicCheckpoint?:((event:QaAtomicFileEvent)=>void)|undefined,
    private readonly ioCheckpoint?: QaMigrationIoCheckpoint | undefined){}
  observe(event: QaMigrationIoEvent): void { this.ioCheckpoint?.(event); }
  private readonly dirs = new Map<string, { fd: number; stat: BigIntStats }>();
  directory(path: string, create = false): number {
    assertQaGenerationPath(path);
    if (!this.dirs.has(path)) {
      if (path === '/') {
        const fd = openSync('/', constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
        this.dirs.set(path, { fd, stat: fstatSync(fd, { bigint: true }) });
      } else {
        const parent = dirname(path), fd = this.directory(parent, create), name = path.slice(parent === '/' ? 1 : parent.length + 1);
        const pinned = `/proc/self/fd/${fd}/${name}`;
        if (create) {
          try {
            mkdirSync(pinned, { mode: 0o700 }); this.observe({ operation: 'directory', path, point: 'created' });
            fsyncSync(fd); this.observe({ operation: 'directory', path, point: 'directory-synced' });
          } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
        }
        const child = openSync(pinned, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        this.dirs.set(path, { fd: child, stat: fstatSync(child, { bigint: true }) });
      }
    }
    this.check(); return this.dirs.get(path)!.fd;
  }
  check(): void {
    for (const [path, pin] of this.dirs) {
      const now = fstatSync(pin.fd, { bigint: true }), named = lstatSync(path, { bigint: true });
      if (!now.isDirectory() || !named.isDirectory() || now.dev !== pin.stat.dev || now.ino !== pin.stat.ino || named.dev !== now.dev || named.ino !== now.ino) throw Error('directory-changed');
    }
  }
  path(path: string): string {
    const parent = dirname(path), fd = this.directory(parent), name = path.slice(parent.length + 1);
    if (!name || name === '.' || name === '..' || name.includes('/')) throw Error('invalid-name');
    return `/proc/self/fd/${fd}/${name}`;
  }
  names(path: string): string[] {
    const fd = this.directory(path), stream = opendirSync(`/proc/self/fd/${fd}`), names: string[] = [];
    try { let entry; while ((entry = stream.readSync())) { if (names.length >= 65536) throw Error('capacity'); names.push(entry.name); } }
    finally { stream.closeSync(); }
    this.check(); return names.sort();
  }
  read(path: string, limit: number): Buffer {
    const fd = openSync(this.path(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = fstatSync(fd, { bigint: true });
      if (!before.isFile() || before.size > BigInt(limit)) throw Error('unbounded-file');
      const bytes = Buffer.alloc(Number(before.size)); let at = 0;
      while (at < bytes.length) { const n = readSync(fd, bytes, at, bytes.length - at, at); if (!n) throw Error('truncated-file'); at += n; }
      if (!same(before, fstatSync(fd, { bigint: true }))) throw Error('file-changed');
      this.check(); return bytes;
    } finally { closeSync(fd); }
  }
  hash(path: string): { hash: string; bytes: number } {
    const fd = openSync(this.path(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = fstatSync(fd, { bigint: true }); if (!before.isFile()) throw Error('file-type');
      const h = createHash('sha256'), buffer = Buffer.alloc(256 * 1024); let bytes = 0;
      for (;;) { const n = readSync(fd, buffer, 0, buffer.length, bytes); if (!n) break; h.update(buffer.subarray(0, n)); bytes += n; }
      if (!same(before, fstatSync(fd, { bigint: true })) || BigInt(bytes) !== before.size) throw Error('file-changed');
      return { hash: h.digest('hex'), bytes };
    } finally { closeSync(fd); }
  }
  *lines(path: string): Generator<string> {
    const fd = openSync(this.path(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = fstatSync(fd, { bigint: true }); if (!before.isFile()) throw Error('file-type');
      const buffer = Buffer.alloc(256 * 1024); let offset = 0, pending = Buffer.alloc(0);
      for (;;) {
        const n = readSync(fd, buffer, 0, buffer.length, offset); if (!n) break; offset += n;
        const all = Buffer.concat([pending, buffer.subarray(0, n)]); let start = 0;
        for (;;) { const end = all.indexOf(10, start); if (end < 0) break; if (end - start > (16 * 1024 * 1024)) throw Error('reference-line-capacity'); yield new TextDecoder('utf-8', { fatal: true }).decode(all.subarray(start, end)); start = end + 1; }
        pending = Buffer.from(all.subarray(start)); if (pending.length > (16 * 1024 * 1024)) throw Error('reference-line-capacity');
      }
      if (pending.length) yield new TextDecoder('utf-8', { fatal: true }).decode(pending);
      if (!same(before, fstatSync(fd, { bigint: true }))) throw Error('file-changed');
    } finally { closeSync(fd); }
  }
  write(path: string, bytes: Uint8Array): void {
    const fd = openSync(this.path(path), constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_WRONLY, 0o600);
    try {
      this.observe({ operation: 'write', path, point: 'created', bytes: 0 });
      let at = 0;
      while (at < bytes.length) {
        const n = writeSync(fd, bytes, at, Math.min(256 * 1024, bytes.length - at)); if (n <= 0) throw Error('write-stalled'); at += n;
        if (at < bytes.length) this.observe({ operation: 'write', path, point: 'partial', bytes: at });
      }
      this.observe({ operation: 'write', path, point: 'written', bytes: at });
      fsyncSync(fd); this.observe({ operation: 'write', path, point: 'file-synced', bytes: at });
    }
    finally { closeSync(fd); }
    fsyncSync(this.directory(dirname(path))); this.observe({ operation: 'write', path, point: 'directory-synced', bytes: bytes.length }); this.check();
  }
  /** Publish only complete, synced metadata under its authoritative name.
   * Failed independent temporaries remain evidence; existing names never change. */
  writeAtomic(path:string,bytes:Uint8Array):void {
    if(bytes.byteLength>1024*1024)throw Error('atomic-metadata-capacity');
    const temp=join(dirname(path),'.'+basename(path)+'.'+randomUUID()+'.pending');
    const checkpoint=(point:QaAtomicFilePoint)=>this.atomicCheckpoint?.({path,point});
    const fd=openSync(this.path(temp),constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW|constants.O_WRONLY,0o600);
    try{
      checkpoint('temp-created');let at=0;
      while(at<bytes.length){const amount=at===0&&bytes.length>1?Math.floor(bytes.length/2):Math.min(65536,bytes.length-at);const n=writeSync(fd,bytes,at,amount);if(n<=0)throw Error('atomic-write-stalled');at+=n;if(at<bytes.length)checkpoint('temp-partial');}
      fsyncSync(fd);checkpoint('temp-synced');this.check();
      linkSync(this.path(temp),this.path(path));checkpoint('linked');
      unlinkSync(this.path(temp));checkpoint('temp-unlinked');
      fsyncSync(this.directory(dirname(path)));this.check();checkpoint('directory-synced');
    }finally{closeSync(fd);}
  }
  /** Finish a crash after atomic link but before temporary-name retirement.
   * Only same-inode, exact-byte protocol aliases may be unlinked. Independent
   * partial temporaries and unknown hardlinks remain untouched. */
  completeAtomicWrite(path:string,bytes:Uint8Array):void {
    if(bytes.byteLength>1024*1024)throw Error('atomic-metadata-capacity');
    const fd=openSync(this.path(path),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try{
      const before=fstatSync(fd,{bigint:true});
      if(!before.isFile()||!process.getuid||before.uid!==BigInt(process.getuid())||before.nlink<1n||before.size!==BigInt(bytes.length))throw Error('atomic-custody-changed');
      const contents=Buffer.alloc(bytes.length);let at=0;while(at<contents.length){const n=readSync(fd,contents,at,contents.length-at,at);if(!n)throw Error('atomic-custody-truncated');at+=n;}
      if(!contents.equals(Buffer.from(bytes))||!same(before,fstatSync(fd,{bigint:true})))throw Error('atomic-custody-changed');
      const prefix='.'+basename(path)+'.',aliases:string[]=[];
      if(before.nlink>1n)for(const name of this.names(dirname(path))){
        if(!name.startsWith(prefix)||!name.endsWith('.pending')||!qaGenerationId(name.slice(prefix.length,-'.pending'.length)))continue;
        const alias=join(dirname(path),name),stat=lstatSync(this.path(alias),{bigint:true});
        if(stat.isFile()&&stat.dev===before.dev&&stat.ino===before.ino)aliases.push(alias);
      }
      if(before.nlink!==BigInt(aliases.length+1))throw Error('atomic-custody-has-unknown-links');
      const named=lstatSync(this.path(path),{bigint:true});if(named.dev!==before.dev||named.ino!==before.ino||!same(before,fstatSync(fd,{bigint:true})))throw Error('atomic-custody-changed');
      for(const alias of aliases){const stat=lstatSync(this.path(alias),{bigint:true});if(!stat.isFile()||stat.dev!==before.dev||stat.ino!==before.ino)throw Error('atomic-alias-changed');unlinkSync(this.path(alias));}
      const after=fstatSync(fd,{bigint:true}),final=lstatSync(this.path(path),{bigint:true});
      if(after.nlink!==1n||after.size!==before.size||after.mtimeNs!==before.mtimeNs||final.dev!==after.dev||final.ino!==after.ino)throw Error('atomic-custody-changed');
      fsyncSync(fd);fsyncSync(this.directory(dirname(path)));this.check();
    }finally{closeSync(fd);}
  }
  copyExclusive(source: string, destination: string): { hash: string; bytes: number } {
    const input = openSync(this.path(source), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    let output: number | undefined;
    try {
      const before = fstatSync(input, { bigint: true });
      if (!before.isFile() || !process.getuid || before.uid !== BigInt(process.getuid()) || before.nlink !== 1n) throw Error('independent-file-required');
      output = openSync(this.path(destination), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      this.observe({ operation: 'copy', source, path: destination, point: 'created', bytes: 0 });
      const buffer = Buffer.alloc(256 * 1024), hash = createHash('sha256'); let bytes = 0;
      for (;;) {
        const n = readSync(input, buffer, 0, buffer.length, bytes); if (!n) break;
        hash.update(buffer.subarray(0, n)); let at = 0;
        while (at < n) { const wrote = writeSync(output, buffer, at, n - at); if (wrote <= 0) throw Error('copy-stalled'); at += wrote; } bytes += n;
        if (BigInt(bytes) < before.size) this.observe({ operation: 'copy', source, path: destination, point: 'partial', bytes });
      }
      this.observe({ operation: 'copy', source, path: destination, point: 'written', bytes });
      if (!same(before, fstatSync(input, { bigint: true })) || !same(before, lstatSync(this.path(source), { bigint: true })) || BigInt(bytes) !== before.size) throw Error('source-changed');
      fsyncSync(output); this.observe({ operation: 'copy', source, path: destination, point: 'file-synced', bytes });
      fsyncSync(this.directory(dirname(destination))); this.observe({ operation: 'copy', source, path: destination, point: 'directory-synced', bytes }); this.check();
      return { hash: hash.digest('hex'), bytes };
    } finally { if (output !== undefined) closeSync(output); closeSync(input); }
  }
  verifiedRange(path: string, expectedHash: string, expectedBytes: number, offset: number, length: number): Buffer {
    const fd = openSync(this.path(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = fstatSync(fd, { bigint: true });
      if (!before.isFile() || before.nlink !== 1n || !process.getuid || before.uid !== BigInt(process.getuid()) || before.size !== BigInt(expectedBytes) || offset > expectedBytes) throw Error('Retained custody changed');
      const buffer = Buffer.alloc(256 * 1024), result = Buffer.alloc(Math.min(length, expectedBytes - offset)), hash = createHash('sha256'); let bytes = 0;
      for (;;) {
        const n = readSync(fd, buffer, 0, buffer.length, bytes); if (!n) break;
        hash.update(buffer.subarray(0, n));
        const from = Math.max(offset, bytes), to = Math.min(offset + result.length, bytes + n);
        if (to > from) buffer.copy(result, from - offset, from - bytes, to - bytes);
        bytes += n;
      }
      if (bytes !== expectedBytes || hash.digest('hex') !== expectedHash || !same(before, fstatSync(fd, { bigint: true })) || !same(before, lstatSync(this.path(path), { bigint: true }))) throw Error('Retained custody changed');
      this.check(); return result;
    } finally { closeSync(fd); }
  }
  sync(path: string): void {
    const fd = openSync(this.path(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = fstatSync(fd, { bigint: true });
      if (!before.isFile() || before.nlink !== 1n || !process.getuid || before.uid !== BigInt(process.getuid())) throw Error('independent-file-required');
      fsyncSync(fd);
      this.observe({ operation: 'sync', path, point: 'file-synced' });
      if (!same(before, fstatSync(fd, { bigint: true })) || !same(before, lstatSync(this.path(path), { bigint: true }))) throw Error('file-changed');
      fsyncSync(this.directory(dirname(path))); this.observe({ operation: 'sync', path, point: 'directory-synced' }); this.check();
    } finally { closeSync(fd); }
  }
  close(): void { for (const { fd } of [...this.dirs.values()].reverse()) closeSync(fd); this.dirs.clear(); }
}
