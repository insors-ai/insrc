import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createScratchSourceReader, nodeScratchReadFs, ScratchRefused, ScratchNotFound, ScratchStoreError, type ScratchReadFs, type ScratchReadStat } from '../scratchpad-files.js';
import { createScratchStore, ScratchRefused as PluginRefused } from '../../../vscode-plugin/src/chat/scratch-store.js';

const root = '/fixture/scratches';
const stat = (size: number): ScratchReadStat => ({ isFile: true, isDirectory: false, isSymbolicLink: false, size, mtimeMs: 1, ino: 2 });
const refused = (reason: string) => (error: unknown): boolean => error instanceof ScratchRefused && error.reason === reason;
function fixture(bytes: Uint8Array) {
  let position = 0, closed = 0, opened = 0, consumed = 0;
  const bounds: number[] = [];
  const state = { root: { ...stat(0), isFile: false, isDirectory: true, ino: 1 }, file: stat(bytes.length), after: undefined as (() => void) | undefined };
  const fs: ScratchReadFs = {
    readdir: async () => ['note.md'],
    lstat: async path => ({ ...(path === root ? state.root : state.file) }),
    open: async () => {
      opened++;
      return {
        stat: async () => ({ ...state.file }),
        read: async (limit = 65536) => {
          bounds.push(limit); const chunk = bytes.subarray(position, position + Math.min(limit, 65536));
          position += chunk.length; consumed += chunk.length; state.after?.();
          return { bytes: chunk, bytesRead: chunk.length };
        },
        close: async () => { closed++; },
      };
    },
  };
  return { fs, state, bounds, reader: createScratchSourceReader({ root, fs }), observations: () => ({ closed, opened, consumed }) };
}

test('saved scratch reader preserves full bounded UTF8 bytes BOM EOL and digest without writes', async () => {
  const bytes = Buffer.from('\ufeff# Unicode🙂\r\n' + 'a'.repeat(1048576 - Buffer.byteLength('\ufeff# Unicode🙂\r\n')));
  const h = fixture(bytes), source = await h.reader.read('note.md');
  assert.deepEqual(source.bytes, bytes); assert.equal(source.content, bytes.toString('utf8'));
  assert.equal(source.sourceDigest, createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(source.ref, { repo: 'insrc:scratchpads:home', stableId: 'note.md' });
  assert.deepEqual(h.observations(), { closed: 1, opened: 1, consumed: 1048576 });
  assert.equal(h.bounds.at(-1), 1);
});

test('saved scratch reader refuses unsafe identities root and file types symlinks invalid UTF8 and oversized streams', async () => {
  const h = fixture(Buffer.from('safe'));
  for (const id of ['../note.md', '/note.md', 'dir/note.md', '.hidden.md', 'note.txt', 'a'.repeat(253) + '.md']) await assert.rejects(h.reader.read(id), refused('unsafe'));
  assert.equal(h.observations().opened, 0);
  h.state.root.isSymbolicLink = true; await assert.rejects(h.reader.read('note.md'), refused('unsafe'));
  h.state.root.isSymbolicLink = false; h.state.root.isDirectory = false; await assert.rejects(h.reader.read('note.md'), refused('unsafe'));
  h.state.root.isDirectory = true; h.state.file = { ...stat(4), isFile: false, isDirectory: false }; await assert.rejects(h.reader.read('note.md'), refused('unsafe'));
  h.state.file = { ...stat(4), isSymbolicLink: true }; await assert.rejects(h.reader.read('note.md'), refused('unsafe'));
  const invalid = fixture(Uint8Array.of(0xc3, 0x28)); await assert.rejects(invalid.reader.read('note.md'), refused('invalid-utf8')); assert.equal(invalid.observations().closed, 1);
  const oversized = fixture(new Uint8Array(1048577)); await assert.rejects(oversized.reader.read('note.md'), refused('oversized')); assert.deepEqual(oversized.observations(), { closed: 1, opened: 1, consumed: 0 });
  const growing = fixture(new Uint8Array(1048576 + 500)); growing.state.file = stat(1048576);
  await assert.rejects(growing.reader.read('note.md'), refused('oversized'));
  assert.equal(growing.observations().consumed, 1048577); assert.equal(growing.bounds.at(-1), 1); assert.equal(growing.observations().closed, 1);
});

test('saved scratch reader rejects changed inode size timestamps and root identity after opening and closes its descriptor', async () => {
  for (const mutate of [
    (h: ReturnType<typeof fixture>) => { h.state.file.ino++; },
    (h: ReturnType<typeof fixture>) => { h.state.file.size++; },
    (h: ReturnType<typeof fixture>) => { h.state.file.mtimeMs++; },
    (h: ReturnType<typeof fixture>) => { h.state.root.ino++; },
  ]) {
    const h = fixture(Buffer.from('source')); let done = false;
    h.state.after = () => { if (!done) { done = true; mutate(h); } };
    await assert.rejects(h.reader.read('note.md'), refused('changed-during-read')); assert.equal(h.observations().closed, 1);
  }
  const h = fixture(Buffer.from('source'));
  const identity = { dev: '1', ino: '9007199254740993', mtimeNs: '1000000001', ctimeNs: '1000000002' };
  h.state.file = { ...stat(6), identity };
  h.state.after = () => { h.state.file = { ...h.state.file, identity: { ...identity, ctimeNs: '1000000003' } }; };
  await assert.rejects(h.reader.read('note.md'), refused('changed-during-read')); assert.equal(h.observations().closed, 1);
});

test('saved scratch inventory distinguishes absent root permissions unsafe root and disappearing entries', async () => {
  const missing = Object.assign(new Error('missing'), { code: 'ENOENT' });
  const denied = Object.assign(new Error('denied'), { code: 'EACCES' });
  const h = fixture(Buffer.from('source'));
  const absent = createScratchSourceReader({ root, fs: { ...h.fs, lstat: async () => { throw missing; } } });
  assert.deepEqual(await absent.inventory(), []); await assert.rejects(absent.read('note.md'), ScratchNotFound);
  const permission = createScratchSourceReader({ root, fs: { ...h.fs, lstat: async () => { throw denied; } } });
  await assert.rejects(permission.inventory(), ScratchStoreError); await assert.rejects(permission.read('note.md'), ScratchStoreError);
  const vanished = createScratchSourceReader({ root, fs: { ...h.fs, lstat: async path => { if (path !== root) throw missing; return h.state.root; } } });
  assert.deepEqual(await vanished.inventory(), []);
  const scanFailed = createScratchSourceReader({ root, fs: { ...h.fs, readdir: async () => { throw missing; } } });
  await assert.rejects(scanFailed.inventory(), ScratchNotFound);
  h.state.root.isSymbolicLink = true; await assert.rejects(h.reader.inventory(), refused('unsafe'));
});

test('real shared scratch reader and extension store preserve bytes identities and no-follow refusal', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'scratch-shared-reader-')), directory = join(temporary, 'scratches');
  try {
    await mkdir(directory); const path = join(directory, 'note.md'), original = Buffer.from('\ufeff# Original🙂\r\n\r\nbody\r\n');
    await writeFile(path, original);
    const reader = createScratchSourceReader({ root: directory }), store = createScratchStore({ root: directory });
    assert.equal(PluginRefused, ScratchRefused);
    const source = await reader.read('note.md'), legacy = await store.readScratch('note.md');
    assert.equal(source.content, legacy.content); assert.deepEqual(await readFile(path), original);
    assert.deepEqual(source.ref, (await store.resolveScratch('note.md')).ref);
    assert.ok(source.stat.identity?.dev); assert.ok(source.stat.identity?.mtimeNs); assert.ok(source.stat.identity?.ctimeNs);
    assert.deepEqual((await reader.inventory()).map(row => row.id), ['note.md']);
    await symlink(path, join(directory, 'linked.md')); await assert.rejects(reader.read('linked.md'), ScratchRefused); await assert.rejects(store.readScratch('linked.md'), ScratchRefused);
    const linkedRoot = join(temporary, 'linked-root'); await symlink(directory, linkedRoot);
    await assert.rejects(createScratchSourceReader({ root: linkedRoot }).inventory(), ScratchRefused);
    // A symlink swapped in precisely at open is refused by the real no-follow syscall.
    const raced = createScratchSourceReader({ root: directory, fs: { ...nodeScratchReadFs, open: async file => { await unlink(file); await symlink(join(temporary, 'outside.md'), file); return nodeScratchReadFs.open(file); } } });
    await assert.rejects(raced.read('note.md'), ScratchRefused);
    await unlink(path); await writeFile(path, original);
    // A replaced root after reading cannot publish bytes from an obsolete binding.
    let replaced = false;
    const replacedRoot = createScratchSourceReader({ root: directory, fs: { ...nodeScratchReadFs, open: async file => {
      const handle = await nodeScratchReadFs.open(file);
      return { ...handle, read: async limit => {
        const chunk = await handle.read(limit);
        if (!replaced) { replaced = true; await rename(directory, join(temporary, 'old')); await mkdir(directory); await writeFile(join(directory, 'note.md'), 'replacement'); }
        return chunk;
      } };
    } } });
    await assert.rejects(replacedRoot.read('note.md'), ScratchRefused);
    assert.deepEqual(await readFile(join(temporary, 'old', 'note.md')), original);
  } finally { await rm(temporary, { recursive: true, force: true }); }
});
