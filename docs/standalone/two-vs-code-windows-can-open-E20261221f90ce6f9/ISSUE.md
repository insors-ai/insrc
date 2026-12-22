<!-- insrc:artifact ISSUE-f90ce6f9ae6ea9c2 -->

# Two VS Code windows can open and write the same chat

## Reproduction

1. Open a repository in two VS Code windows with the insrc chat.
2. In both windows, open the same chat from the history menu. Both show it.
3. Send a message in window A and wait for the answer. Then send a message in window B.

Expected: window B can view the chat that window A has open, but cannot send any message to it.
Observed (from the code; not reproduced by hand): both windows show the chat and each turn is accepted. The window that did not write last holds a copy without the other window's rows, and the two histories are reconciled on disk at save time. Its on-screen history is behind, and for a long chat read in segments its view of the history no longer matches the file, so it keeps more in memory than its limit.

## Root cause

The only lock on a chat is taken per turn. The turn lifecycle acquires the session's lease just before it starts a CLI process and the lease is released when that process exits. Nothing is held while a window merely has a chat open: showing a chat (from the history menu, on restoring a chat tab, or for a queued message) reads it from the shared store without asking whether another window holds it. So two windows can show one chat and run turns on it one after the other.

## Fix intent

Two levels of lock. A chat-level lock, held by one window for as long as it has the chat open, and the existing turn-level lock nested inside it: a turn may run only in the window that holds the chat.

- A window takes the chat lock when it opens a chat that no other window holds, and releases it when it switches to another chat or closes.
- A chat locked by one window can still be opened and viewed in another window, but the user cannot send any messages from there. That window says the chat is in use elsewhere and does not write to it.
- A lock left by a closed, crashed or reloaded window is replaced, using the owner checks the turn lock already has.
- Queued messages, observed (detached) turns and other background work respect the chat lock.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/turn-lifecycle.ts:370-397` — "async function acquireSessionLease(s: ChatSession, myGen: number, sink: TurnSink)"
- **[[c2]]** `code` `vscode-plugin/src/chat/session-lock.ts:413` — "export function createFileSessionLocks(deps: FileSessionLocksDeps): SessionLocks {"
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-panel.ts:4317-4330` — "const showSession = (candidate: ChatSession): void => {"
- **[[c4]]** `code` `vscode-plugin/src/chat/chat-panel.ts:3995-4006` — "case 'open-chat': {"
- **[[c5]]** `code` `vscode-plugin/src/chat/chat-panel.ts:4412` — "const s = runtimes.get(message.sessionId)?.session ?? deps.store.get(message.sessionId);"
- **[[c6]]** `code` `vscode-plugin/src/extension.ts:1126` — "sessionLocks: createFileSessionLocks({ fs: nodeFsp, lockDir: join(PATHS.insrc, 'chat-locks'), hostPid: process.pid"
- **[[c7]]** `stakeholder` `user, in chat 2026-12-21` — "when a chat is locked it should be viewable in another window but user shouldn't be able to send any messages"
