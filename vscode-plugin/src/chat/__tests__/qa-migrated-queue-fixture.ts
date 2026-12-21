/** Current native generation with imported holds; never an existing user home. */
import { DatabaseSync } from 'node:sqlite';
import { createQaCandidateDomain } from '../qa-candidate-domain.js';
import { qaNativeTemp } from './qa-native-temp.js';
import { qaOfflineFixture } from './qa-offline-fixture.js';
import { publishQaGeneration } from '../qa-generation-publication.js';
import { openQaPublishedGeneration, readQaVerifiedGeneration } from '../qa-generation-selection.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
export async function qaMigratedQueueFixture(database?: (db: SqliteDatabase) => SqliteDatabase) {
  const dir = qaNativeTemp('rollout-browser-'), domain = createQaCandidateDomain(dir), source = await qaOfflineFixture(domain, { retainEvidence: true });
  await publishQaGeneration(source.stage, source.snapshot, source.aliases);
  const generation = await openQaPublishedGeneration(source.scope), { paths } = readQaVerifiedGeneration(generation);
  const storageRegistration = createQaStorageRegistration({ ...source.input, generation });
  const deps = { path: paths.queuePath, generation, storageRegistration, mode: 'session-leases' as const,
    now: () => Date.now(), pluginVersion: 'native-rollout-browser-fixture', protectLegacyWriters: true,
    openDatabase(path: string) { const db = new DatabaseSync(path) as unknown as SqliteDatabase; return database ? database(db) : db; } };
  const legacy = createChatQueueStore({ ...deps, qa: {} });
  return { dir, domain, generation, source, path: paths.queuePath, home: paths.chatHome, workspaceRoot: source.input.workspaceRoot,
    globalStorageRoot: source.input.globalStorageRoot, localRoot: paths.workspaceSessions, fallbackRoot: paths.profileSessions,
    deps, legacy, storageRegistration, upgrade: () => createChatQueueStore({ ...deps, qa: {} }),
    close() { legacy.close(); source.close(); } };
}
