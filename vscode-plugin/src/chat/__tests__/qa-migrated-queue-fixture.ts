/** Current native generation with imported holds; never an existing user home. */
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { lstatSync } from 'node:fs';
import { createQaCandidateDomain } from '../qa-candidate-domain.js';
import { qaNativeTemp } from './qa-native-temp.js';
import { qaOfflineFixture } from './qa-offline-fixture.js';
import { publishQaGeneration } from '../qa-generation-publication.js';
import { openQaPublishedGeneration, readQaVerifiedGeneration } from '../qa-generation-selection.js';
import type { QaVerifiedGeneration } from '../qa-generation-selection.js';
import { captureQaGenerationScope } from '../qa-generation-paths.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
function publishedQueue(dir: string, input: Parameters<typeof captureQaGenerationScope>[0], generation: QaVerifiedGeneration, database?: (db: SqliteDatabase) => SqliteDatabase) {
  const { paths } = readQaVerifiedGeneration(generation);
  const storageRegistration = createQaStorageRegistration({ ...input, generation });
  const deps = { path: paths.queuePath, generation, storageRegistration, mode: 'session-leases' as const,
    now: () => Date.now(), pluginVersion: 'native-rollout-browser-fixture', protectLegacyWriters: true,
    openDatabase(path: string) { const db = new DatabaseSync(path) as unknown as SqliteDatabase; return database ? database(db) : db; } };
  const legacy = createChatQueueStore({ ...deps, qa: {} });
  return { dir, generation, path: paths.queuePath, home: paths.chatHome, workspaceRoot: input.workspaceRoot,
    globalStorageRoot: input.globalStorageRoot, localRoot: paths.workspaceSessions, fallbackRoot: paths.profileSessions,
    deps, legacy, storageRegistration, upgrade: () => createChatQueueStore({ ...deps, qa: {} }),
    close() { legacy.close(); } };
}
export async function qaMigratedQueueFixture(database?: (db: SqliteDatabase) => SqliteDatabase) {
  const dir = qaNativeTemp('rollout-browser-'), domain = createQaCandidateDomain(dir), source = await qaOfflineFixture(domain, { retainEvidence: true });
  await publishQaGeneration(source.stage, source.snapshot, source.aliases);
  const generation = await openQaPublishedGeneration(source.scope), queue = publishedQueue(dir, source.input, generation, database);
  return { ...queue, domain, source, close() { queue.close(); source.close(); } };
}
/** Data names a publication to VERIFY, never a CreatedGeneration or candidate
 * authority. The parent publishes while offline, before starting actual Code. */
export interface QaReopenedFixture {
  readonly dir: string;
  readonly input: Parameters<typeof captureQaGenerationScope>[0];
  readonly generationId: string;
  readonly queueDev: number;
  readonly queueIno: number;
}
export async function reopenQaMigratedQueueFixture(expected: QaReopenedFixture) {
  const generation = await openQaPublishedGeneration(captureQaGenerationScope(expected.input));
  const current = readQaVerifiedGeneration(generation), native = lstatSync(current.paths.queuePath);
  assert.equal(current.generationId, expected.generationId); assert.equal(native.dev, expected.queueDev); assert.equal(native.ino, expected.queueIno);
  return publishedQueue(expected.dir, expected.input, generation);
}
