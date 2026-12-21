/** Shared native schema3/4 fixture. No fabricated census or SQL capability proof. */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { createQaColdStartAuthority } from '../qa-cutover-census.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { projectChatSessionsRoot } from '../project-local-store.js';
import { qaNativeTemp } from './qa-native-temp.js';
const open = (path: string): SqliteDatabase => new DatabaseSync(path) as unknown as SqliteDatabase;
export function qaQueueFixture(tracked = true, database?: (db: SqliteDatabase) => SqliteDatabase) {
  const dir = qaNativeTemp('queue-v4-'), home = join(dir, 'home'), workspaceRoot = join(dir, 'workspace'), globalStorageRoot = join(dir, 'code', 'User', 'globalStorage', 'insors.insrc-vscode');
  mkdirSync(workspaceRoot, { recursive: true });
  const storageRegistration = createQaStorageRegistration({ insrcHome: home, workspaceRoot, globalStorageRoot }), path = storageRegistration.queuePath;
  const localRoot = projectChatSessionsRoot(workspaceRoot), fallbackRoot = join(globalStorageRoot, 'chat-sessions', createHash('sha256').update(workspaceRoot).digest('hex').slice(0, 16));
  const deps = { path, openDatabase: (path: string) => { const db = open(path); return database ? database(db) : db; }, now: () => 1000, pluginVersion: 'test', mode: 'session-leases' as const, protectLegacyWriters: true, storageRegistration: tracked ? storageRegistration : undefined };
  const legacy = createChatQueueStore(deps);
  const authority = createQaColdStartAuthority({ queuePath: path });
  return { dir, path, deps, legacy, home, workspaceRoot, globalStorageRoot, localRoot, fallbackRoot, storageRegistration, authority, upgrade: () => createChatQueueStore({ ...deps, qa: { authority } }),
    close: () => { legacy.close(); rmSync(dir, { recursive: true, force: true }); } };
}
