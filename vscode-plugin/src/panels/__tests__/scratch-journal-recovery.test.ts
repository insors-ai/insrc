import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir, rm, open, stat, unlink, symlink, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { ScratchRecoveryStore, type ScratchRecoveryIO } from '../scratch-editor-recovery.js';
import { SCRATCH_MESSAGE_BYTES, SCRATCH_NOTE_BYTES, scratchEditId } from '../scratch-editor-protocol.js';
import { type ScratchJournalHeader, SCRATCH_JOURNAL_STEPS, parseScratchJournalFrame } from '../scratch-pending-journal.js';
const header = (uri: string, window = 'window_a', pane = 'pane', epoch = 'epoch_1'): ScratchJournalHeader => ({ type: 'journal-open', schemaVersion: 2, documentUri: uri, windowSessionId: window, paneSessionId: pane, epoch, codecFingerprint: 'b'.repeat(64), baseVersion: 1, baseDigest: 'a'.repeat(64), startSeq: 0, markdown: '# Original\n' });
const frame = (h: ScratchJournalHeader, toSeq = 1, text = 'typing') => { const { type: _, markdown: __, startSeq: ___, ...identity } = h; return { ...identity, type: 'journal-frame' as const, fromSeq: toSeq - 1, toSeq, editId: scratchEditId(toSeq), steps: [{ stepType: 'replace', from: 1, to: 1, slice: { content: [{ type: 'text', text }] } }] }; };
const checkpoint = (h: ScratchJournalHeader, draftSeq: number) => { const { type: _, markdown: __, startSeq: ___, ...identity } = h; return { ...identity, type: 'journal-checkpoint' as const, draftSeq, editId: scratchEditId(draftSeq), admissionVersion: 1, admissionDigest: h.baseDigest }; };
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>(r => resolve = r); return { promise, resolve }; };
async function fixture(run: (root: string, uri: string, dir: string) => Promise<void>) { const dir = await mkdtemp(join(tmpdir(), 'insrc-journal-')); try {
    await run(join(dir, 'recovery'), pathToFileURL(join(dir, 'note.md')).href, dir);
}
finally {
    await rm(dir, { recursive: true, force: true });
} }
const until = async (check: () => boolean) => { const end = Date.now() + 3000; while (!check()) {
    assert.ok(Date.now() < end, 'async storage checkpoint');
    await new Promise(r => setTimeout(r, 5));
} };
test('ScratchJournalRecovery: changed frames are immutable durable before receipt and complete after release', async () => fixture(async (root, uri) => {
    const writes: {
        name: string;
        text: string;
    }[] = [], gate = deferred();
    let block = false, entered = false;
    const store = new ScratchRecoveryStore(root, { windowSessionId: 'window_a', io: { open: (async (...args: Parameters<typeof open>) => {
                const handle = await open(...args), name = String(args[0]);
                if (name.includes('.tmp-')) {
                    const original = handle.writeFile.bind(handle);
                    handle.writeFile = (async (...values: Parameters<typeof handle.writeFile>) => { writes.push({ name, text: String(values[0]) }); await original(...values); }) as typeof handle.writeFile;
                }
                if (name === root) {
                    const original = handle.sync.bind(handle);
                    handle.sync = async () => { if (block) {
                        entered = true;
                        await gate.promise;
                    } await original(); };
                }
                return handle;
            }) as typeof open } });
    const h = { ...header(uri), markdown: 'x'.repeat(SCRATCH_NOTE_BYTES) };
    assert.equal((await store.beginJournal(h)).durableThroughSeq, 0);
    const baseName = (await readdir(root))[0]!, before = await stat(join(root, baseName)), baseBytes = await readFile(join(root, baseName));
    block = true;
    let received = false;
    const pending = store.appendJournal(frame(h)).then(receipt => { received = true; return receipt; });
    await until(() => entered);
    const releasing = store.releaseJournal(h);
    assert.equal(received, false);
    gate.resolve();
    assert.equal((await pending).durableThroughSeq, 1);
    await releasing;
    block = false;
    await store.beginJournal(h);
    assert.equal((await store.appendJournal(frame(h, 2))).durableThroughSeq, 2);
    const after = await stat(join(root, baseName));
    assert.equal(after.ino, before.ino);
    assert.equal(after.mtimeMs, before.mtimeMs);
    assert.deepEqual(await readFile(join(root, baseName)), baseBytes);
    assert.equal(writes.length, 3);
    assert.equal(writes.filter(w => JSON.parse(w.text).type === 'journal-open').length, 1);
    assert.ok(writes.slice(1).every(w => !Object.hasOwn(JSON.parse(w.text), 'markdown') && !Object.hasOwn(JSON.parse(w.text), 'frames')));
    const records = await new ScratchRecoveryStore(root, { windowSessionId: 'new_window' }).listJournals(uri, h.codecFingerprint);
    assert.equal(records.problems.length, 0);
    assert.deepEqual(records.records[0]!.frames.map(f => f.toSeq), [1, 2]);
    assert.equal(records.records[0]!.header.markdown, h.markdown);
    for (const name of await readdir(root))
        assert.equal((await stat(join(root, name))).mode & 0o777, 0o600);
}));
test('ScratchJournalRecovery: independent origins duplicates and exact current coverage preserve newer frames', async () => fixture(async (root, uri) => {
    const a = new ScratchRecoveryStore(root, { windowSessionId: 'window_a' }), same = new ScratchRecoveryStore(root, { windowSessionId: 'window_a' }), b = new ScratchRecoveryStore(root, { windowSessionId: 'window_b' });
    const h = header(uri);
    await a.beginJournal(h);
    await same.beginJournal(h);
    await a.appendJournal(frame(h));
    await same.appendJournal(frame(h, 2));
    const before = await readdir(root);
    assert.equal((await a.appendJournal(frame(h))).durableThroughSeq, 2);
    assert.deepEqual(await readdir(root), before);
    await assert.rejects(a.appendJournal(frame(h, 1, 'different')), /duplicate/);
    await a.beginJournal(h);
    await assert.rejects(a.appendJournal(frame(h, 4)), /gap/);
    assert.equal(await a.clearAppliedJournal(h, checkpoint(h, 1), () => true), false);
    assert.deepEqual((await a.listJournals(uri)).records[0]!.frames.map(f => f.toSeq), [1, 2]);
    for (const owned of [header(uri, 'window_a', 'other_pane'), header(uri, 'window_a', 'pane', 'epoch_2')]) {
        await a.beginJournal(owned);
        await a.appendJournal(frame(owned));
    }
    const other = header(uri, 'window_b');
    await b.beginJournal(other);
    await b.appendJournal(frame(other));
    await assert.rejects(a.appendJournal(frame(other)), /foreign/);
    await assert.rejects(a.beginJournal({ ...h, markdown: 'changed base' }), /base changed/);
    const foreignUri = header(uri.replace('note.md', 'other.md'));
    await a.beginJournal(foreignUri);
    await a.appendJournal(frame(foreignUri));
    assert.equal((await a.listJournals(uri)).records.length, 4);
    assert.equal((await a.listJournals(foreignUri.documentUri)).records.length, 1);
    await a.beginJournal(h);
    assert.equal(await a.clearAppliedJournal(h, checkpoint(h, 2), () => false), false);
    assert.equal((await a.listJournals(uri)).records.length, 4);
    assert.equal(await a.clearAppliedJournal(h, checkpoint(h, 2), () => true), true);
    assert.equal((await b.listJournals(uri)).records.length, 3);
    assert.equal((await b.listJournals(foreignUri.documentUri)).records.length, 1);
}));
test('ScratchJournalRecovery: failed publication never returns receipt and retains the last available contiguous record', async () => fixture(async (root, uri) => {
    for (const failure of ['open', 'write', 'sync', 'rename', 'directory-sync']) {
        const storage = join(root, failure);
        let fail = false;
        const io: Partial<ScratchRecoveryIO> = { rename: async (...args) => { if (fail && failure === 'rename')
                throw Error('rename failure'); const { rename } = await import('node:fs/promises'); return rename(...args); }, open: (async (...args: Parameters<typeof open>) => {
                const name = String(args[0]);
                if (fail && failure === 'open' && name.includes('.tmp-'))
                    throw Error('open failure');
                const handle = await open(...args);
                if (fail && name.includes('.tmp-')) {
                    if (failure === 'write')
                        handle.writeFile = async () => { throw Error('write failure'); };
                    if (failure === 'sync')
                        handle.sync = async () => { throw Error('sync failure'); };
                }
                if (fail && failure === 'directory-sync' && name === storage)
                    handle.sync = async () => { throw Error('directory-sync failure'); };
                return handle;
            }) as typeof open };
        const store = new ScratchRecoveryStore(storage, { windowSessionId: 'window_a', io }), h = header(uri);
        await store.beginJournal(h);
        await store.appendJournal(frame(h));
        fail = true;
        await assert.rejects(store.appendJournal(frame(h, 2)), /failure/);
        fail = false;
        const found = await store.listJournals(uri);
        assert.equal(found.problems.length, 0);
        assert.equal(found.records.length, 1);
        assert.equal(found.records[0]!.header.markdown, h.markdown);
        assert.equal(found.records[0]!.frames[0]!.toSeq, 1);
        assert.equal((await readdir(storage)).some(n => n.startsWith('.tmp-')), false);
        await store.beginJournal(h);
        assert.equal((await store.appendJournal(frame(h, 2))).durableThroughSeq, 2);
    }
}));
test('ScratchJournalRecovery: corrupt gapped symlink and incompatible journals stay inert alongside a real legacy reader', async () => fixture(async (root, uri, dir) => {
    const store = new ScratchRecoveryStore(root, { windowSessionId: 'window_a' }), h = header(uri);
    await store.retain(uri, { type: 'draft', paneSessionId: 'legacy', draftSeq: 1, editId: 'edit_1', baseVersion: 1, baseDigest: h.baseDigest, markdown: '# Legacy\n', apply: false });
    await store.beginJournal(h);
    await store.appendJournal(frame(h));
    await store.appendJournal(frame(h, 2));
    const old = await readFile(new URL('./fixtures/scratch-recovery-v1.ts.txt', import.meta.url), 'utf8'), output = join(dir, 'legacy-reader.mjs');
    await build({ stdin: { contents: old, resolveDir: fileURLToPath(new URL('../', import.meta.url)), sourcefile: 'scratch-editor-recovery.ts', loader: 'ts' }, outfile: output, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' });
    const legacy = await import(pathToFileURL(output).href) as {
        ScratchRecoveryStore: typeof ScratchRecoveryStore;
    };
    const oldReader = new legacy.ScratchRecoveryStore(root, { windowSessionId: 'legacy_window' });
    assert.equal((await oldReader.list(uri))[0]!.draft.markdown, '# Legacy\n');
    const baseName = (await readdir(root)).find(n => n.includes('-base-'))!, future = baseName.replace(/^v2-/, 'v3-');
    await writeFile(join(root, future), JSON.stringify({ ...h, schemaVersion: 3 }));
    const before = await readdir(root);
    const incompatible = await store.listJournals(uri, 'f'.repeat(64));
    assert.equal(incompatible.records.length, 0);
    assert.ok(incompatible.problems.length >= 2);
    assert.deepEqual(await readdir(root), before);
    assert.equal((await oldReader.list(uri)).length, 1);
    const first = (await readdir(root)).find(n => n.startsWith('v2-') && n.includes('-1-'))!;
    await unlink(join(root, first));
    let result = await store.listJournals(uri);
    assert.equal(result.records.length, 0);
    assert.ok(result.problems.some(p => /gap/.test(p.message)));
    await assert.rejects(store.appendJournal(frame(h, 3)), /base/);
    await writeFile(join(root, first), 'malformed');
    result = await store.listJournals(uri);
    assert.ok(result.problems.some(p => /malformed|corrupt/.test(p.message)));
    await unlink(join(root, first));
    await symlink(join(root, baseName), join(root, first));
    result = await store.listJournals(uri);
    assert.equal(result.records.length, 0);
    assert.ok(result.problems.length);
    assert.ok((await readdir(root)).includes(first));
    await unlink(join(root, first));
    await writeFile(join(root, first), 'x'.repeat(SCRATCH_MESSAGE_BYTES + 1));
    result = await store.listJournals(uri);
    assert.equal(result.records.length, 0);
    assert.ok(result.problems.some(p => /bounded|limit/.test(p.message)));
    const legacyRecord = (await oldReader.list(uri))[0]!;
    assert.equal(await oldReader.discard(legacyRecord), true);
    assert.equal((await oldReader.list(uri)).length, 0);
    assert.ok((await readdir(root)).includes(future), 'legacy discard leaves incompatible journals untouched');
}));
test('ScratchPendingJournalBounds: persisted admission refuses oversized step counts and epoch bytes without mutating the durable head', async () => fixture(async (root, uri) => {
    const store = new ScratchRecoveryStore(root, { windowSessionId: 'window_a' }), h = header(uri);
    await store.beginJournal(h);
    const invalid = { ...frame(h), steps: Array.from({ length: SCRATCH_JOURNAL_STEPS + 1 }, () => frame(h).steps[0]!) };
    await assert.rejects(store.appendJournal(invalid), /Invalid/);
    assert.equal((await readdir(root)).length, 1);
    for (let seq = 1; seq <= 4; seq++)
        await store.appendJournal(frame(h, seq, 'x'.repeat(1800000)));
    const before = await readdir(root);
    await assert.rejects(store.appendJournal(frame(h, 5, 'x'.repeat(1800000))), /epoch/);
    assert.deepEqual(await readdir(root), before);
    const found = await store.listJournals(uri);
    assert.equal(found.problems.length, 0);
    assert.equal(found.records[0]!.durableThroughSeq, 4);
    const extra = parseScratchJournalFrame(frame(h, 5, 'x'.repeat(1800000)))!, json = JSON.stringify(extra), prefix = before.find(name => name.includes('-4-'))!.replace(/-4-[a-f0-9]{64}\.json$/, '');
    const name = prefix + '-5-' + createHash('sha256').update(json).digest('hex') + '.json';
    await writeFile(join(root, name), json, { mode: 0o600 });
    const corrupt = await store.listJournals(uri);
    assert.equal(corrupt.records.length, 0);
    assert.ok(corrupt.problems.some(p => /epoch/.test(p.message)));
    assert.ok((await readdir(root)).includes(name));
}));
test('ScratchJournalRecovery: private roots and no-follow immutable targets refuse unsafe publication', async () => fixture(async (root, uri, dir) => {
    const outside = join(dir, 'outside');
    await mkdir(outside, { mode: 0o700 });
    await symlink(outside, root);
    const linked = new ScratchRecoveryStore(root, { windowSessionId: 'window_a' });
    await assert.rejects(linked.beginJournal(header(uri)), /plain directory/);
    assert.deepEqual(await readdir(outside), []);
    await unlink(root);
    const store = new ScratchRecoveryStore(root, { windowSessionId: 'window_a' }), h = header(uri);
    await store.beginJournal(h);
    await store.appendJournal(frame(h));
    const base = (await readdir(root)).find(n => n.includes('-base-'))!, baseBytes = await readFile(join(root, base));
    await unlink(join(root, base));
    await symlink(join(dir, 'unrelated'), join(root, base));
    await assert.rejects(store.appendJournal(frame(h, 2)));
    assert.equal((await readdir(root)).length, 2);
    await unlink(join(root, base));
    await writeFile(join(root, base), baseBytes, { mode: 0o600 });
    await store.beginJournal(h);
    const second = frame(h, 2), canonical = parseScratchJournalFrame(second)!, json = JSON.stringify(canonical), prefix = base.replace(/-base-[a-f0-9]{64}\.json$/, ''), target = prefix + '-2-' + createHash('sha256').update(json).digest('hex') + '.json';
    await writeFile(join(root, target), 'corrupt', { mode: 0o600 });
    await assert.rejects(store.appendJournal(second), /malformed|corrupt/);
    assert.equal(await readFile(join(root, target), 'utf8'), 'corrupt', 'immutable corrupt target must not be overwritten');
}));
