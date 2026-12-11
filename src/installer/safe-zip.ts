import yauzl from 'yauzl';
import type { Entry, ZipFile } from 'yauzl';
import { createWriteStream, constants } from 'node:fs';
import type { Stats } from 'node:fs';
import { mkdir, open, lstat, readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { InstallerError } from './contracts.js';
import { assertRelativeFile } from './location.js';
import { BUNDLE_LIMITS, canonicalJson, digest, parseInventory, parseApplicationInventory } from './release-descriptor.js';
import type { BundleDescriptor, InventoryFile, PayloadInventory } from './release-descriptor.js';
import { closeOwnedFile } from './owned-file.js';
import type { CandidateIntegrityOperation } from './candidate-integrity.js';
const verifiedInventories = new WeakMap<PayloadInventory, { root: Stats; canonicalSha256: string; operation: CandidateIntegrityOperation | undefined; signal: AbortSignal | undefined }>();
const sameInode = (a: Stats, b: Stats): boolean => a.dev === b.dev && a.ino === b.ino && a.uid === b.uid && a.isDirectory() === b.isDirectory() && !b.isSymbolicLink();
const MAX_PENDING_FILE_WRITES = 8;
export type ExtractionLimits = typeof BUNDLE_LIMITS extends infer T ? { [K in keyof T]: number } : never;
const unsafe = (message: string): InstallerError => new InstallerError('archive-unsafe', message);
export async function readBoundedFile(path: string, limit: number): Promise<Buffer> {
  const initial = await lstat(path);
  if (!initial.isFile() || initial.isSymbolicLink() || initial.nlink !== 1 || initial.size > limit) throw unsafe('Unsafe or oversized record');
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = await file.stat(); if (!stat.isFile() || stat.size > limit) throw unsafe('Unsafe record');
    const bytes = Buffer.alloc(stat.size + 1); let count = 0;
    while (count < bytes.length) { const result = await file.read(bytes, count, bytes.length - count, null); if (!result.bytesRead) break; count += result.bytesRead; }
    if (count > stat.size) throw unsafe('Record grew during read'); return bytes.subarray(0, count);
  } finally { await closeOwnedFile(file); }
}
export async function extractSafeZip(archive: string, destination: string, descriptor: BundleDescriptor, options: { signal?: AbortSignal | undefined; limits?: Partial<ExtractionLimits> | undefined } = {}): Promise<PayloadInventory> {
  const limits = { ...BUNDLE_LIMITS, ...options.limits };
  if (Object.values(limits).some(n => !Number.isSafeInteger(n) || n <= 0) || Object.entries(limits).some(([key, n]) => n > BUNDLE_LIMITS[key as keyof typeof BUNDLE_LIMITS])) throw unsafe('Extraction limits may only be tightened');
  const abort = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, abort.signal]) : abort.signal;
  signal.throwIfAborted();
  const zip = await new Promise<ZipFile>((resolve, reject) => yauzl.open(archive, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true, autoClose: false }, (error, value) => error ? reject(error) : resolve(value!)));
  let failure: unknown, pending: { resolve: (entry: Entry | null) => void; reject: (error: unknown) => void } | undefined;
  let fileClosureFailure: InstallerError | undefined;
  const fileWrites: Promise<void>[] = [];
  const components = new Map<string, { path: string; directory: boolean }>();
  const extracted = new Map<string, { bytes: number; sha256: string; mode: number }>(), seen = new Set<string>();
  let expandedBytes = 0, count = 0;
  const closed = new Promise<void>(resolve => zip.once('close', resolve));
  const fail = (error: unknown): void => { failure ??= error; abort.abort(error); pending?.reject(error); pending = undefined; };
  async function writeEntry(entry: Entry, name: string, path: string, permissions: number): Promise<void> {
    try {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      signal.throwIfAborted();
      const input = await new Promise<NodeJS.ReadableStream>((resolve, reject) => zip.openReadStream(entry, (error, value) => error ? reject(error) : resolve(value!)));
      const hash = createHash('sha256'); let bytes = 0;
      const counter = new Transform({ transform(chunk: Buffer, _encoding, callback) {
        bytes += chunk.length;
        if (bytes > entry.uncompressedSize) { callback(unsafe('Actual ZIP bytes exceed declared limit')); return; }
        hash.update(chunk); callback(null, chunk);
      } });
      await pipeline(input, counter, createWriteStream(path, { flags: 'wx', mode: permissions }), { signal });
      if (bytes !== entry.uncompressedSize) throw unsafe('Truncated ZIP entry');
      signal.throwIfAborted();
      const file = await open(path, 'r+');
      try { await file.sync(); } finally { await closeOwnedFile(file); }
      extracted.set(name, { bytes, sha256: hash.digest('hex'), mode: permissions });
    } catch (error) {
      if (error instanceof InstallerError && error.code === 'resource-close-uncertain') fileClosureFailure ??= error;
      fail(error);
    }
  }
  zip.on('error', fail);
  zip.on('entry', (entry: Entry) => { const receiver = pending; pending = undefined; receiver?.resolve(entry); });
  zip.on('end', () => { const receiver = pending; pending = undefined; receiver?.resolve(null); });
  const cancel = () => fail(new InstallerError('cancelled', 'Bundle extraction cancelled'));
  options.signal?.addEventListener('abort', cancel, { once: true });
  try {
    if (zip.entryCount > limits.entries) throw unsafe('Archive entry count exceeds bound');
    while (true) {
      signal.throwIfAborted(); if (failure) throw failure;
      const entry = await new Promise<Entry | null>((resolve, reject) => { pending = { resolve, reject }; zip.readEntry(); });
      if (!entry) break;
      if (++count > limits.entries || (entry.generalPurposeBitFlag & 0x41) !== 0 || ![0, 8].includes(entry.compressionMethod)) throw unsafe('Encrypted, unsupported or excessive entries');
      const directory = entry.fileName.endsWith('/'), name = directory ? entry.fileName.slice(0, -1) : entry.fileName;
      try { assertRelativeFile(name); } catch { throw unsafe('Unsafe ZIP path'); }
      const utf8 = (entry.generalPurposeBitFlag & 0x800) !== 0;
      if ((utf8 && (!Buffer.from(entry.fileName, 'utf8').equals(entry.fileNameRaw))) || (!utf8 && (entry.fileNameRaw.some(byte => byte > 127) || entry.fileNameRaw.toString('ascii') !== entry.fileName))) throw unsafe('Ambiguous ZIP filename encoding');
      const parts = name.split('/');
      if (parts.length > 64) throw unsafe('ZIP path depth exceeds bound');
      for (let index = 0; index < parts.length; index++) {
        const prefix = parts.slice(0, index + 1).join('/'), folded = prefix.normalize('NFC').toLowerCase(), isDirectory = index < parts.length - 1 || directory;
        const previous = components.get(folded);
        if (previous && (previous.path !== prefix || previous.directory !== isDirectory)) throw unsafe('Aliasing or conflicting ZIP path component');
        components.set(folded, { path: prefix, directory: isDirectory });
        if (components.size > limits.entries * 2) throw unsafe('ZIP filesystem entry count exceeds bound');
      }
      if (name === '.release.json') throw unsafe('Reserved receipt path');
      const key = name.normalize('NFC').toLowerCase();
      if (seen.has(key)) throw unsafe('Duplicate or case-colliding ZIP path'); seen.add(key);
      const mode = entry.externalFileAttributes >>> 16, kind = mode & 0o170000;
      if ((mode & 0o7000) || (entry.externalFileAttributes & 0x400)) throw unsafe('Special ZIP attributes');
      if (kind !== 0 && kind !== (directory ? 0o040000 : 0o100000)) throw unsafe('Symlink or special ZIP entry');
      if (!directory && (entry.externalFileAttributes & 0x10)) throw unsafe('Directory attribute on file entry');
      if (![entry.uncompressedSize, entry.compressedSize].every(n => Number.isSafeInteger(n) && n >= 0)
        || entry.uncompressedSize > (name === 'inventory.json' ? limits.inventoryBytes : limits.entryBytes)
        || entry.uncompressedSize / Math.max(1, entry.compressedSize) > limits.ratio
        || expandedBytes + entry.uncompressedSize > limits.expanded) throw unsafe('ZIP size or expansion ratio exceeds bound');
      expandedBytes += entry.uncompressedSize;
      const path = join(destination, name);
      if (directory) {
        if (entry.uncompressedSize !== 0) throw unsafe('Directory entry contains bytes');
        await mkdir(path, { recursive: true, mode: 0o700 }); continue;
      }
      const permissions = (mode & 0o111) ? 0o755 : 0o644;
      // Reserve paths and expanded bytes in archive order before admitting writes.
      fileWrites.push(writeEntry(entry, name, path, permissions));
      if (fileWrites.length === MAX_PENDING_FILE_WRITES) {
        await Promise.all(fileWrites);
        fileWrites.length = 0;
      }
    }
    await Promise.all(fileWrites);
    signal.throwIfAborted();
    const inventoryBytes = await readBoundedFile(join(destination, 'inventory.json'), limits.inventoryBytes);
    if (inventoryBytes.length > limits.inventoryBytes || digest(inventoryBytes) !== descriptor.inventorySha256) throw unsafe('Inventory identity differs');
    const inventory = parseApplicationInventory(JSON.parse(inventoryBytes.toString('utf8')) as unknown);
    if (inventory.files.length + 1 !== extracted.size) throw unsafe('Inventory and archive membership differ');
    for (const record of inventory.files) {
      const actual = extracted.get(record.path);
      if (!actual || actual.bytes !== record.bytes || actual.sha256 !== record.sha256 || actual.mode !== record.mode) throw unsafe(`Inventory mismatch: ${record.path}`);
    }
    validatePayloadEntries(inventory, descriptor);
    return inventory;
  } finally {
    options.signal?.removeEventListener('abort', cancel);
    // A rejected archive must stop and drain its writers before closing the reader.
    abort.abort();
    await Promise.all(fileWrites);
    try { zip.close(); await closed; }
    finally { if (fileClosureFailure) throw fileClosureFailure; }
  }
}
export function validatePayloadEntries(inventory: PayloadInventory, descriptor: BundleDescriptor): void {
  const files = new Map(inventory.files.map(file => [file.path, file]));
  const manifest = descriptor.manifest;
  parseApplicationInventory(inventory);
  for (const path of [manifest.daemonEntry, manifest.managerEntry, manifest.tuiEntry, ...manifest.migrations.map(hook => hook.module)]) if (!files.has(path)) throw unsafe(`Payload entrypoint absent: ${path}`);
  for (const [name, asset] of [['bootstrap.mjs', descriptor.bootstrap], ['native/control.node', descriptor.native]] as const) { const file = files.get(name); if (!file || file.sha256 !== asset.sha256 || file.bytes !== asset.bytes) throw unsafe('Control asset identity differs from inventory'); }
}
/** Existing release retry is a full revalidation, never trust a success marker. */
export async function verifyPublishedPayload(directory: string, descriptor: BundleDescriptor, signal?: AbortSignal, operation?: CandidateIntegrityOperation): Promise<PayloadInventory> {
  const root = await lstat(directory); if (!root.isDirectory() || root.isSymbolicLink()) throw unsafe('Unsafe immutable release root');
  const inventoryBytes = await readBoundedFile(join(directory, 'inventory.json'), BUNDLE_LIMITS.inventoryBytes);
  if (inventoryBytes.length > BUNDLE_LIMITS.inventoryBytes || digest(inventoryBytes) !== descriptor.inventorySha256) throw unsafe('Immutable inventory differs');
  const inventory = parseApplicationInventory(JSON.parse(inventoryBytes.toString('utf8')) as unknown);
  await verifyPayloadInventory(directory, inventory, { receipt: '.release.json', signal, operation });
  validatePayloadEntries(inventory, descriptor); return inventory;
}
/** Hash a regular file through one owned handle and recheck both file identities. */
export async function verifyInventoryFile(file: string, record: InventoryFile, stat: Stats, signal?: AbortSignal): Promise<void> {
  if (!stat.isFile() || stat.nlink !== 1 || stat.size !== record.bytes
    || (process.platform !== 'win32' && ((stat.mode & 0o111) ? 0o755 : 0o644) !== record.mode)) throw unsafe('Immutable payload membership differs');
  if (await hashInventoryFile(file, stat, signal) !== record.sha256) throw unsafe('Immutable payload digest or identity differs');
}

/** Hash a bounded file already present in a private tree. */
export async function hashInventoryFile(file: string, stat: Stats, signal?: AbortSignal): Promise<string> {
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > BUNDLE_LIMITS.entryBytes) throw unsafe('Unsafe inventory file');
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const initial = await handle.stat();
    if (!sameInode(stat, initial) || !initial.isFile() || initial.nlink !== 1 || initial.size !== stat.size
      || initial.mode !== stat.mode || initial.ctimeMs !== stat.ctimeMs) throw unsafe('Immutable payload changed before reading');
    const hash = createHash('sha256'), buffer = Buffer.allocUnsafe(Math.max(1, Math.min(stat.size, 256 * 1024))); let bytes = 0;
    while (true) {
      signal?.throwIfAborted(); const result = await handle.read(buffer, 0, buffer.length, null); signal?.throwIfAborted();
      if (!result.bytesRead) break;
      bytes += result.bytesRead; if (bytes > stat.size) throw unsafe('Immutable payload grew'); hash.update(buffer.subarray(0, result.bytesRead));
    }
    const after = await handle.stat(), current = await lstat(file);
    if (bytes !== stat.size || !sameInode(initial, after) || !sameInode(initial, current)
      || after.nlink !== 1 || current.nlink !== 1 || after.size !== initial.size || current.size !== initial.size
      || after.mode !== initial.mode || current.mode !== initial.mode || after.mtimeMs !== initial.mtimeMs || current.mtimeMs !== initial.mtimeMs
      || after.ctimeMs !== initial.ctimeMs || current.ctimeMs !== initial.ctimeMs) throw unsafe('Immutable payload digest or identity differs');
    return hash.digest('hex');
  } finally { await closeOwnedFile(handle); }
}

/** Shared complete tree verification; receipt mode is explicit and never inferred. */
export async function verifyPayloadInventory(directory: string, input: PayloadInventory, options: { receipt: '.release.json' | '.dev-release.json'; signal?: AbortSignal | undefined; operation?: CandidateIntegrityOperation | undefined }): Promise<void> {
  verifiedInventories.delete(input);
  const inventory = structuredClone(parseInventory(input)), { signal } = options;
  const root = await lstat(directory); if (!root.isDirectory() || root.isSymbolicLink()) throw unsafe('Unsafe payload root');
  const expected = new Map(inventory.files.map(file => [file.path, file]));
  if (expected.has('.dev-release.json')) throw unsafe('Inventory cannot include a receipt');
  const components = new Map<string, string>();
  let count = 0;
  async function visit(path: string, prefix = ''): Promise<void> {
    for (const name of await readdir(path)) {
      signal?.throwIfAborted();
      const relative = prefix ? `${prefix}/${name}` : name, file = join(path, name), stat = await lstat(file);
      assertRelativeFile(relative);
      const folded = relative.normalize('NFC').toLowerCase(), prior = components.get(folded);
      if (prior !== undefined && prior !== relative) throw unsafe('Payload path components collide');
      components.set(folded, relative);
      if (++count > BUNDLE_LIMITS.entries * 2 + 1) throw unsafe('Immutable payload has excessive entries');
      if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile()) || (stat.isFile() && stat.nlink !== 1)) throw unsafe('Immutable payload has special entries');
      if (stat.isDirectory()) { await visit(file, relative); continue; }
      if (relative === 'inventory.json' || relative === options.receipt) continue;
      const record = expected.get(relative);
      if (!record) throw unsafe('Immutable payload membership differs');
      await verifyInventoryFile(file, record, stat, signal);
      expected.delete(relative);
    }
  }
  await visit(directory); if (expected.size) throw unsafe('Immutable payload file missing');
  signal?.throwIfAborted();
  if (!sameInode(root, await lstat(directory))) throw unsafe('Immutable payload root changed');
  verifiedInventories.set(input, { root, canonicalSha256: digest(canonicalJson(inventory)), operation: options.operation, signal });
}

/** Original full-verification result only; JSON/clone data grants no authority.
 * A native rename may change its path, but must preserve the captured inode. */
export async function assertVerifiedPayloadInventory(input: PayloadInventory, directory: string, operation?: CandidateIntegrityOperation): Promise<void> {
  const proof = verifiedInventories.get(input);
  if (!proof || proof.operation !== operation || proof.canonicalSha256 !== digest(canonicalJson(input))) throw new InstallerError('candidate-conflict', 'Application inventory lacks its original operation-bound full verification');
  proof.signal?.throwIfAborted();
  if (!sameInode(proof.root, await lstat(directory))) throw new InstallerError('candidate-conflict', 'Verified application publication inode differs');
  proof.signal?.throwIfAborted();
}
