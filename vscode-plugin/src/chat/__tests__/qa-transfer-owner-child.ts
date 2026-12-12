/** Owned native preparer fixture. No provider, fake census or file authority. */
import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { observeProcess } from '../session-lock.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { withQaTransferPreparation } from '../qa-transfer-preparation.js';
import type { AttachmentRef } from '../attachment-store.js';
import { sessionFileName } from '../session-output.js';
const input = JSON.parse(process.argv[2]!) as { home: string; workspaceRoot: string; globalStorageRoot: string; path: string; sourceSessionId?: string; recoveryId?: string; empty?: boolean };
const registration = createQaStorageRegistration({ insrcHome: input.home, workspaceRoot: input.workspaceRoot, globalStorageRoot: input.globalStorageRoot });
const store = createChatQueueStore({ path: input.path, openDatabase: path => new DatabaseSync(path) as unknown as SqliteDatabase, now: () => 1000, pluginVersion: 'native-owner-fixture', mode: 'session-leases', qa: {}, protectLegacyWriters: true, storageRegistration: registration });
const native = observeProcess(process.pid); if (native.kind !== 'present') throw Error('Native owner unavailable');
const owner = { windowKey: 'preparer', pid: process.pid, pidStartedAt: native.startedAt }; store.presence(owner);
const reserved = store.qaTransfers!.reserve({ sourceSessionId: input.sourceSessionId ?? 'source', recoveryId: input.recoveryId ?? 'preparer-death', selected: input.empty ? [] : store.qaTransfers!.select(input.sourceSessionId ?? 'source'), intent: { provider: 'codex', cwd: input.workspaceRoot, permissionMode: 'manual', runConfig: {} } }, owner);
if (reserved?.kind !== 'reserved') throw Error('Native reservation refused');
const sessions = createFileChatSessionStore({ root: reserved.paths.sessionRoot, lockRoot: reserved.paths.lockRoot, genId: () => reserved.destinationSessionId });
const session = sessions.create('codex'); session.mode = 'manual'; sessions.save(session);
const mapping: Record<string, AttachmentRef[]> = {};
for (const selected of reserved.selected) mapping[selected.key] = selected.attachments.map(ref => {
  const dir = join(reserved.paths.attachmentRoot, sessionFileName(reserved.destinationSessionId)); mkdirSync(dir, { recursive: true });
  const copied = { ...ref, path: join(dir, ref.id) }; copyFileSync(ref.path, copied.path); return copied;
});
withQaTransferPreparation(reserved, mapping, () => {}); // genuine fsync, deliberately no queue commit
process.stdout.write(JSON.stringify({ destinationSessionId: reserved.destinationSessionId }) + '\n');
setInterval(() => {}, 10000);
