import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureQaGenerationScope, qaGenerationPaths, readQaGenerationScope, QaGenerationRefused } from '../qa-generation-paths.js';
import type { QaGenerationScope } from '../qa-generation-paths.js';
import { parseQaGenerationPointer, parseQaMigrationJournal, QA_MIGRATION_LIMITS, readQaMigrationManifest, selectQaGenerationMetadata } from '../qa-migration-metadata.js';
import type { QaMigrationJournal, QaMigrationManifest } from '../qa-migration-metadata.js';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'qa-generation-')));
  const input = { insrcHome: join(root, 'home'), workspaceRoot: join(root, 'repo'), globalStorageRoot: join(root, 'profile') };
  for (const path of Object.values(input)) mkdirSync(path);
  const scope = captureQaGenerationScope(input), repoKey = readQaGenerationScope(scope).repoKey, generationId = randomUUID(), migrationId = randomUUID();
  const journal: QaMigrationJournal = {
    version: 1, migrationId, destination: { version: 1, repoKey, generationId, releaseHash: sha('qualified-release') },
    sources: [{ repoKey, workspaceRoot: input.workspaceRoot, globalStorageRoot: input.globalStorageRoot, queuePath: join(input.insrcHome, 'chat-queue', repoKey + '.sqlite'), schemaVersion: 3, dataVersion: 42, logicalHash: sha('raw-source'), nativeDomain: 'historically-unknown', writers: [{ pid: 123, startedAt: null, state: 'unknown' }] }],
    manifest: { chunks: [], items: 0, bytes: 0 }, stage: 'discovered', stageReceipt: null, retirementReceipt: null, publicationReceipt: null, abortProof: null,
  };
  const pointer = (j: QaMigrationJournal) => JSON.stringify({ version: 1, repoKey, migrationId, generationId, journalHash: sha(JSON.stringify(j)) });
  return { root, input, scope, journal, pointer, done: () => rmSync(root, { recursive: true, force: true }) };
}
const consume = async (manifest: QaMigrationManifest, read: (c: { name: string }) => Promise<string>) => {
  const all = []; for await (const chunk of readQaMigrationManifest(manifest, read)) all.push(...chunk); return all;
};
function chunk(raw: string, items = 1): QaMigrationManifest {
  const digest = sha(raw); return { chunks: [{ name: digest + '.json', sha256: digest, bytes: Buffer.byteLength(raw), items }], items, bytes: Buffer.byteLength(raw) };
}
test('generation metadata refuses forged scope, malformed journals and incomplete chunks', async () => {
  const f = fixture();
  try {
    const raw = JSON.stringify(f.journal), parsed = parseQaMigrationJournal(raw, f.scope);
    assert.deepEqual(parsed, f.journal);
    assert.equal(parsed.sources[0]?.schemaVersion, 3);
    assert.equal(parsed.sources[0]?.dataVersion, 42);
    assert.equal(parsed.sources[0]?.nativeDomain, 'historically-unknown');
    assert.equal(parsed.sources[0]?.writers[0]?.state, 'unknown');
    assert.ok(Object.isFrozen(parsed.sources[0]?.writers));
    assert.throws(() => parseQaMigrationJournal(raw, { ...f.scope }), QaGenerationRefused, 'structural scope copy grants nothing');
    for (const bad of [
      { ...f.journal, version: 2 }, { ...f.journal, roots: ['/forged'] },
      { ...f.journal, historicalCoverageComplete: true },
      { ...f.journal, destination: { ...f.journal.destination, repoKey: '0'.repeat(16) } },
      { ...f.journal, destination: { ...f.journal.destination, generationId: '../../source' } },
      { ...f.journal, stage: 'published' },
      { ...f.journal, stage: 'aborted', abortProof: sha('proof'), retirementReceipt: sha('retired') },
      { ...f.journal, sources: [{ ...f.journal.sources[0], queuePath: f.input.insrcHome + '/../outside' }] },
      { ...f.journal, sources: [{ ...f.journal.sources[0], workspaceRoot: f.root }] },
      { ...f.journal, sources: [{ ...f.journal.sources[0], globalStorageRoot: f.root }] },
      { ...f.journal, sources: [{ ...f.journal.sources[0], queuePath: join(f.root, 'forged.sqlite') }] },
      { ...f.journal, manifest: { chunks: [], items: 1, bytes: 0 } },
    ]) assert.throws(() => parseQaMigrationJournal(JSON.stringify(bad), f.scope), QaGenerationRefused);
    assert.throws(() => parseQaMigrationJournal(raw.slice(0, -1), f.scope), QaGenerationRefused);
    assert.throws(() => parseQaMigrationJournal(' '.repeat(QA_MIGRATION_LIMITS.metadataBytes + 1), f.scope), QaGenerationRefused);
    assert.throws(() => parseQaMigrationJournal(raw.replace('"version":1', '"version":2,"version":1'), f.scope), QaGenerationRefused);
    for (const stage of [['discovered'], ['published'], {}, 0, null, true, 'unknown']) {
      assert.throws(() => parseQaMigrationJournal(JSON.stringify({ ...f.journal, stage }), f.scope), QaGenerationRefused);
    }
    for (const state of [['unknown'], ['absent'], {}, 0, null, true, 'departed']) {
      const source = { ...f.journal.sources[0], writers: [{ pid: 123, startedAt: null, state }] };
      assert.throws(() => parseQaMigrationJournal(JSON.stringify({ ...f.journal, sources: [source] }), f.scope), QaGenerationRefused);
    }
    assert.throws(() => parseQaGenerationPointer(JSON.stringify({ ...JSON.parse(f.pointer(f.journal)), root: '/forged' }), f.scope), QaGenerationRefused);
    assert.throws(() => parseQaMigrationJournal(raw, f.scope, [{ ...f.scope }]), QaGenerationRefused);
    const foreignRoot = join(f.root, 'foreign'); mkdirSync(foreignRoot);
    const foreign = captureQaGenerationScope({ ...f.input, workspaceRoot: foreignRoot });
    const identity = readQaGenerationScope(foreign);
    const foreignJournal = JSON.stringify({ ...f.journal, sources: [{ ...f.journal.sources[0], repoKey: identity.repoKey, workspaceRoot: foreignRoot, queuePath: join(f.input.insrcHome, 'chat-queue', identity.repoKey + '.sqlite') }] });
    assert.throws(() => parseQaMigrationJournal(foreignJournal, f.scope), QaGenerationRefused);
    assert.equal(parseQaMigrationJournal(foreignJournal, f.scope, [foreign]).sources[0]?.repoKey, identity.repoKey, 'foreign metadata needs its own actual native scope, not roots claimed by JSON');
    const item = { key: 'ordinary/draft', source: 'snapshot/draft.json', destination: 'chat-sessions/draft.json', sha256: sha('draft'), bytes: 5, disposition: 'held' };
    const contents = JSON.stringify({ version: 1, items: [item] }), m = chunk(contents);
    assert.deepEqual(await consume(m, async () => contents), [item]);
    for (const disposition of [['held'], ['read-only'], {}, 0, null, true, 'delivered']) {
      const bad = JSON.stringify({ version: 1, items: [{ ...item, disposition }] });
      await assert.rejects(consume(chunk(bad), async () => bad), QaGenerationRefused);
    }
    await assert.rejects(consume(m, async () => contents.slice(0, -1)), QaGenerationRefused);
    await assert.rejects(consume({ ...m, items: 2 }, async () => contents), QaGenerationRefused);
    const badCount = chunk(contents, 2); await assert.rejects(consume(badCount, async () => contents), QaGenerationRefused);
    for (const destination of ['/absolute', '../escape', 'ok/../escape', 'back\\slash', 'empty//part']) {
      const bad = JSON.stringify({ version: 1, items: [{ ...item, destination }] });
      await assert.rejects(consume(chunk(bad), async () => bad), QaGenerationRefused);
    }
    const badSize = { chunks: [{ ...m.chunks[0]!, bytes: QA_MIGRATION_LIMITS.chunkBytes + 1 }], items: 1, bytes: QA_MIGRATION_LIMITS.chunkBytes + 1 };
    await assert.rejects(consume(badSize, async () => { throw Error('must refuse before reading'); }), QaGenerationRefused);
    await assert.rejects(consume({ chunks: [m.chunks[0]!, m.chunks[0]!], items: 2, bytes: m.bytes * 2 }, async () => contents), QaGenerationRefused);
    await assert.rejects(consume({ chunks: Array(QA_MIGRATION_LIMITS.chunks + 1).fill(m.chunks[0]), items: 0, bytes: 0 }, async () => { throw Error('must refuse before reading'); }), QaGenerationRefused);
    const missingTail = JSON.stringify({ version: 1, items: [{ ...item, key: 'second' }] });
    const second = chunk(missingTail);
    const streamed = { chunks: [...m.chunks, ...second.chunks], items: 2, bytes: m.bytes + second.bytes };
    await assert.rejects(consume(streamed, async c => { if (c.name === m.chunks[0]?.name) return contents; throw Error('missing tail'); }), /missing tail/);
  } finally { f.done(); }
});

test('native generation layout isolates profiles and refuses retired-source fallback', () => {
  const f = fixture();
  try {
    const otherProfile = join(f.root, 'other-profile'); mkdirSync(otherProfile);
    const peer = captureQaGenerationScope({ ...f.input, globalStorageRoot: otherProfile });
    const a = qaGenerationPaths(f.scope, f.journal.destination.generationId), b = qaGenerationPaths(peer, f.journal.destination.generationId);
    assert.equal(a.queuePath, b.queuePath, 'capacity is shared per repository generation');
    assert.equal(a.workspaceSessions, b.workspaceSessions);
    assert.notEqual(a.profileSessions, b.profileSessions);
    assert.equal(a.chatHome, join(f.input.insrcHome, 'chat-generations', f.journal.destination.repoKey, f.journal.destination.generationId));
    assert.equal(a.attachmentRoot, join(a.chatHome, 'chat-attachments'));
    assert.equal(a.activePointer, join(f.input.insrcHome, 'chat-queue', f.journal.destination.repoKey + '.active.json'));
    execFileSync('git', ['init', '-q', f.input.workspaceRoot], { stdio: 'ignore' });
    const childWorkspace = join(f.input.workspaceRoot, 'child'); mkdirSync(childWorkspace);
    const child = captureQaGenerationScope({ ...f.input, workspaceRoot: childWorkspace });
    const c = qaGenerationPaths(child, f.journal.destination.generationId);
    assert.equal(c.queuePath, a.queuePath, 'native Git top-level identity shares capacity across workspace subdirectories');
    assert.notEqual(c.workspaceSessions, a.workspaceSessions);
    assert.notEqual(c.profileSessions, a.profileSessions);
    assert.deepEqual(selectQaGenerationMetadata(f.scope, { pointer: undefined, journal: undefined, sourceState: 'unretired' }), { kind: 'legacy' });
    for (const sourceState of ['retired', 'unknown'] as const) assert.deepEqual(selectQaGenerationMetadata(f.scope, { pointer: undefined, journal: undefined, sourceState }), { kind: 'resume' });
    assert.deepEqual(selectQaGenerationMetadata(f.scope, { pointer: '{corrupt', journal: undefined, sourceState: 'unretired' }), { kind: 'resume' });
    const published: QaMigrationJournal = { ...f.journal, stage: 'published', stageReceipt: sha('stage'), retirementReceipt: sha('retirement'), publicationReceipt: sha('publication') };
    const input = { pointer: f.pointer(published), journal: JSON.stringify(published), sourceState: 'retired' as const };
    assert.equal(selectQaGenerationMetadata(f.scope, input).kind, 'candidate', 'metadata candidate is not execution authority');
    assert.equal(selectQaGenerationMetadata(f.scope, { ...input, journal: JSON.stringify({ ...published, migrationId: randomUUID() }) }).kind, 'resume');
    const otherMigration = { ...published, migrationId: randomUUID() };
    assert.equal(selectQaGenerationMetadata(f.scope, { ...input, pointer: f.pointer(otherMigration), journal: JSON.stringify(otherMigration) }).kind, 'resume', 'matching content hash cannot hide migration ID mismatch');
    const otherGeneration = { ...published, destination: { ...published.destination, generationId: randomUUID() } };
    assert.equal(selectQaGenerationMetadata(f.scope, { ...input, pointer: f.pointer(otherGeneration), journal: JSON.stringify(otherGeneration) }).kind, 'resume', 'matching content hash cannot hide generation ID mismatch');
    assert.equal(selectQaGenerationMetadata(f.scope, { ...input, sourceState: 'unknown' }).kind, 'resume');
    assert.equal(selectQaGenerationMetadata(f.scope, { ...input, pointer: f.pointer(f.journal), journal: JSON.stringify(f.journal) }).kind, 'resume');
    assert.throws(() => qaGenerationPaths({ kind: 'native-chat-generation-scope' } as QaGenerationScope, f.journal.destination.generationId), QaGenerationRefused);
    // A replaced native root and a symlink introduced into a future generation
    // are both refused even when their serialized strings look unchanged.
    const generations = join(f.input.insrcHome, 'chat-generations'); symlinkSync(otherProfile, generations);
    assert.throws(() => qaGenerationPaths(f.scope, f.journal.destination.generationId), QaGenerationRefused);
    rmSync(generations);
    symlinkSync(join(f.root, 'missing-target'), generations);
    assert.throws(() => qaGenerationPaths(f.scope, f.journal.destination.generationId), QaGenerationRefused, 'dangling symlink is not a missing future directory');
    rmSync(generations);
    const queueRoot = join(f.input.insrcHome, 'chat-queue'); symlinkSync(join(f.root, 'missing-queue-root'), queueRoot);
    assert.throws(() => parseQaMigrationJournal(JSON.stringify(f.journal), f.scope), QaGenerationRefused, 'source queue ancestor is also checked with lstat');
    rmSync(queueRoot);
    renameSync(f.input.globalStorageRoot, f.input.globalStorageRoot + '-old'); mkdirSync(f.input.globalStorageRoot);
    assert.throws(() => qaGenerationPaths(f.scope, f.journal.destination.generationId), QaGenerationRefused);
  } finally { f.done(); }
});
