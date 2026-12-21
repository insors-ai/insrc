/** Genuine independent host for control-owner death/reclaim tests. */
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { createChatQueueStore } from '../chat-queue-store.js';
import type { SqliteDatabase } from '../chat-queue-store.js';
import { createQaStorageRegistration } from '../qa-storage-inventory.js';
import { createFileChatSessionStore } from '../session-file-store.js';
import { observeProcess } from '../session-lock.js';
import { observeQaOutcome } from '../qa-queue-outcomes.js';
import type { QaRecoverAction } from '../qa-recovery-protocol.js';
const data = JSON.parse(process.argv[2]!) as { home: string; workspaceRoot: string; globalStorageRoot: string; localRoot: string; action: QaRecoverAction };
const storageRegistration = createQaStorageRegistration({ insrcHome: data.home, workspaceRoot: data.workspaceRoot, globalStorageRoot: data.globalStorageRoot });
const queue = createChatQueueStore({ path: storageRegistration.queuePath, openDatabase: p => new DatabaseSync(p) as unknown as SqliteDatabase,
  now: () => 1000, mode: 'session-leases', pluginVersion: 'test', protectLegacyWriters: true, storageRegistration, qa: {} });
const ownerProcess = observeProcess(process.pid); if (ownerProcess.kind !== 'present') throw Error('native child identity unavailable');
const owner = { windowKey: 'child-owner', pid: process.pid, pidStartedAt: ownerProcess.startedAt }; queue.presence(owner);
const { viewGeneration: _view, ...identity } = data.action.target;
const store = createFileChatSessionStore({ root: data.localRoot, lockRoot: join(data.home, 'chat-file-locks'), repoKey: identity.repoKey });
const head = await observeQaOutcome(store.qa!, identity), inspected = await store.qa!.inspect!(identity);
if (inspected.kind !== 'supported') throw Error('canonical fixture unavailable');
const record = inspected.records.find(r => r.identity.requestHash === identity.requestHash)!;
const claim = queue.qaControls!.claim(data.action, { target: data.action.target, record }, head, owner);
if (claim.kind !== 'owned' && claim.kind !== 'forward') throw Error('control not admitted');
const token = claim.kind === 'owned' ? claim.token : claim.current!.token;
if (claim.kind === 'owned') queue.qaControls!.phase(token, 'checking');
process.stdout.write(JSON.stringify({ token, owner }) + '\n');
process.stdin.resume();
