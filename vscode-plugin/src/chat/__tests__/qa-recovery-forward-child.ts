/** A real second native host. It can persist an explicit request but cannot
 * reconstruct the first host's process signaling capability from its receipt. */
import { DatabaseSync } from 'node:sqlite';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { observeProcess } from '../session-lock.js';
import { createQaRecoveryBridge } from '../qa-recovery-bridge.js';
import type { QaRecoverAction, QaSourceRecoverAction } from '../qa-recovery-protocol.js';
const input = JSON.parse(process.argv[2]!) as { home: string; workspaceRoot: string; globalStorageRoot: string; path: string; root: string; lockRoot: string; action: QaRecoverAction | QaSourceRecoverAction };
const registration = createQaStorageRegistration({ insrcHome: input.home, workspaceRoot: input.workspaceRoot, globalStorageRoot: input.globalStorageRoot });
const store = createChatQueueStore({ path: input.path, openDatabase: path => new DatabaseSync(path) as unknown as SqliteDatabase, now: () => Date.now(), pluginVersion: 'native-recovery-forward', mode: 'session-leases', protectLegacyWriters: true, storageRegistration: registration, qa: {} });
const actual = observeProcess(process.pid); if (actual.kind !== 'present') throw Error('native process identity missing');
const owner = { windowKey: 'B', pid: process.pid, pidStartedAt: actual.startedAt }; store.presence(owner);
const sessions = createFileChatSessionStore({ root: input.root, lockRoot: input.lockRoot, repoKey: input.action.target.repoKey });
if (input.action.type === 'qa-source-recover') {
  try { process.stdout.write(JSON.stringify(store.qaSourceRecovery!.request(input.action, owner)) + '\n'); } finally { store.close(); }
} else {
  const target = input.action.target, port = createQaRecoveryBridge({ store, capability: sessions.qa!, owner, changed() {} }).bindHost(() => target);
  try { process.stdout.write(JSON.stringify(await port.request(input.action)) + '\n'); }
  finally { port.dispose(); store.close(); }
}
