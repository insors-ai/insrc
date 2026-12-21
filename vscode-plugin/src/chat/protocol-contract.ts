import type { ActiveChatEntry, DocsDocumentTab, HostToWebview, WebviewToHost } from './protocol.js';
import type { TurnEvent } from './stream-events.js';

/**
 * E202611031bd72813:S001 — compile-time protocol contract for the shapes this Story added or
 * pinned. This file is PRODUCTION source (vscode-plugin/tsconfig.json includes src/ but excludes
 * tests), so `npx tsc --noEmit` typechecks it for real: the assignments below fail compilation if
 * a field is added, removed, renamed or made required, and the @ts-expect-error lines fail if a
 * forbidden field ever becomes allowed. protocol.test.ts / stream-events.test.ts assert the
 * runtime kind arrays cover these kinds, so the compile-time proof and the runtime wire list
 * cannot drift apart silently.
 */

/** The message kinds this contract pins (asserted against the runtime type arrays in tests). */
export const PROTOCOL_CONTRACT_KINDS = ['active-list', 'open-chat', 'docs-content', 'docs-decision-result', 'open-doc', 'docs-decision', 'open-companion', 'selection-decision'] as const;

const entry: ActiveChatEntry = { id: 'a', title: 't', provider: 'claude', status: 'waiting-input', lastActivityAt: 1 };
// @ts-expect-error — an ActiveChatEntry carries EXACTLY id/title/provider/status/lastActivityAt; an extra field must not compile
export const contractEntryExtra: ActiveChatEntry = { id: 'a', title: 't', provider: 'claude', status: 'done', lastActivityAt: 1, updatedAt: 1 };

export const contractActiveList: HostToWebview = { type: 'active-list', chats: [entry] };
export const contractOpenChat: WebviewToHost = { type: 'open-chat', chatId: 'a' };
export const contractDocsContent: HostToWebview = { type: 'docs-content', artifactId: 'a', markdown: '# x', openQuestions: [], blocked: false };
export const contractDocsTab: DocsDocumentTab = { title: 'LLD.md', type: 'markdown', relPath: 'docs/LLD.md' };
// @ts-expect-error — DocsDocumentTab must NOT carry presentKey (panel-level state, not a message field)
export const contractDocsTabWithKey = { title: 'x', type: 'markdown', presentKey: 'p' } satisfies DocsDocumentTab;

// The LLD-pinned docs-review webview->host contracts.
export const contractOpenDoc: WebviewToHost = { type: 'open-doc', artifactId: 'a' };
export const contractDocsDecision: WebviewToHost = { type: 'docs-decision', artifactId: 'a', decision: 'approve', comments: [] };
export const contractOpenCompanion: WebviewToHost = { type: 'open-companion', artifactId: 'a', relPath: 'docs/x.html' };
export const contractSelectionDecision: WebviewToHost = { type: 'selection-decision', requestId: 'sel-1', selected: ['a', 'b'] };

// sc3 contracts are checked by the extension compiler, not only tsx's test loader.
const qaTarget = { repoKey: 'repo', sessionId: 's', originTurnId: 't', requestId: 'r', requestHash: 'a'.repeat(64), viewGeneration: 1 };
export const contractQaDraft = { type: 'qa-draft', target: qaTarget, expectedRevision: 1, editId: 'e', questionId: 'q', answer: { questionId: 'q', value: { type: 'boolean', value: false } }, activeQuestionId: 'q' } satisfies WebviewToHost;
export const contractQaResolve = { type: 'qa-resolve', target: qaTarget, expectedRevision: 1, resolutionId: 'resolve', outcome: { kind: 'cancelled' } } satisfies WebviewToHost;
export const contractQaAck = { type: 'qa-ack', target: qaTarget, editId: 'e', savedRevision: 2 } satisfies HostToWebview;
export const contractQaRecovery = { type: 'qa-recover', target: qaTarget, expectedRevision: 1, recoveryId: 'check', action: 'check-status' } satisfies WebviewToHost;
export const contractQaRecoveryState = { type: 'qa-recovery-state', target: qaTarget, expectedRevision: 1, recovery: { status: 'available', actions: ['recover-new-chat'], message: 'Saved text is retained.' } } satisfies HostToWebview;
const qaSourceTarget = { repoKey: 'repo', sessionId: 's', viewGeneration: 1 };
export const contractQaTransfer = { type: 'qa-transfer', target: qaSourceTarget, recoveryId: 'move', selected: [] } satisfies WebviewToHost;
export const contractQaSourceRecovery = { type: 'qa-source-recover', target: qaSourceTarget, sourceEpoch: 'producer', recoveryId: 'stop', action: 'stop-and-recover' } satisfies WebviewToHost;
// @ts-expect-error — recovery never carries a tool grant.
export const contractQaRecoveryGrant = { ...contractQaRecovery, allowedTools: ['Bash'] } satisfies WebviewToHost;
// @ts-expect-error — transfer selection cannot supply native handles or process ids.
export const contractQaTransferNative = { ...contractQaTransfer, nativeSessionId: 'forged' } satisfies WebviewToHost;
// @ts-expect-error — source controls do not manufacture a canonical resolution.
export const contractQaSourceDecision = { ...contractQaSourceRecovery, resolutionId: 'forged' } satisfies WebviewToHost;
// @ts-expect-error — Q&A never carries a permission grant.
export const contractQaGrant = { ...contractQaResolve, grant: true } satisfies WebviewToHost;
// @ts-expect-error — the targeted action requires the view generation.
export const contractQaWithoutView = { ...contractQaDraft, target: { repoKey: 'repo', sessionId: 's', originTurnId: 't', requestId: 'r', requestHash: 'a'.repeat(64) } } satisfies WebviewToHost;

/** One representative TurnEvent per kind of the union — each assignment is compile-time proof of that kind's shape. */
export const contractTurnEvents: readonly TurnEvent[] = [
  { kind: 'qa-request-candidate', turnId: 't', requestId: 'r', canonical: '{}', request: { version: 1, id: 'r', title: 'Question', questions: [{ id: 'q', type: 'text', title: 'Details', prompt: '', required: false }] } },
  { kind: 'qa-diagnostic', turnId: 't', code: 'invalid-request', message: 'Invalid Q&A request.' },
  { kind: 'assistant-delta', turnId: 't', text: 'x' },
  { kind: 'tool-call', turnId: 't', callId: 'c', tool: 'Bash', command: 'ls' },
  { kind: 'file-edit', turnId: 't', path: 'p', diff: { path: 'p', hunks: [] } },
  { kind: 'status', turnId: 't', phase: 'thinking' },
  { kind: 'done', turnId: 't', ok: true, sessionId: 's' },
  { kind: 'error', turnId: 't', message: 'm' },
  { kind: 'tool-result', turnId: 't', callId: 'c', output: 'x' },
  { kind: 'approval-request', turnId: 't', requestId: 'r', title: 't', detail: 'd', toolName: 'Bash', resolution: 'in-turn' },
  { kind: 'permission-outcome', turnId: 't', toolName: 'Bash', decision: 'approved' },
  { kind: 'selection-request', turnId: 't', requestId: 'r', prompt: 'p', options: [{ id: 'o', label: 'l' }] },
  { kind: 'selection-outcome', turnId: 't', chosen: ['o'] },
  { kind: 'tool-progress', turnId: 't', callId: 'c', state: 'running', elapsedMs: 30_000, description: 'd', background: true },
];

const recoveryTextTarget = { repoKey: 'repo', sessionId: 'chat', viewGeneration: 1 };
export const contractRecoveryText: WebviewToHost = { type: 'qa-preserve-text', target: recoveryTextTarget, operationId: 'copy', kind: 'copy', text: 'retained user text' };
export const contractRecoveryTextResult: HostToWebview = { type: 'qa-preserve-text-state', target: recoveryTextTarget, operationId: 'copy', status: 'cancelled', message: 'Local copy retained.' };
export const contractTransferQuery: WebviewToHost = { type: 'qa-transfer-query', target: recoveryTextTarget, recoveryId: 'transfer' };
// @ts-expect-error — a text preservation action never chooses a filesystem path
export const contractRecoveryTextPath: WebviewToHost = { type: 'qa-preserve-text', target: recoveryTextTarget, operationId: 'copy', kind: 'export', text: 'x', path: '/arbitrary' };
// @ts-expect-error — a recovery query has no native process or permission authority
export const contractTransferQueryGrant: WebviewToHost = { type: 'qa-transfer-query', target: recoveryTextTarget, grant: true };
