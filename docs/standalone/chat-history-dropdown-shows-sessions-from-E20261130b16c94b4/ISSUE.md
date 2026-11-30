<!-- insrc:artifact ISSUE-b16c94b48deb035a -->

# Chat history dropdown shows sessions from other projects

## Reproduction

Open the insrc chat panel in project A, have a few chats (they appear in the history dropdown). Then open a VS Code window on project B and open the chat panel: the history dropdown still lists project A's sessions. Expected: only the current project's chats. Observed: all sessions from ~/.insrc/chat-sessions, because the store root is global and nothing tags a session with its project.

## Root cause

Chat sessions are kept in one global directory ~/.insrc/chat-sessions (extension.ts:675), shared by every VS Code window. ChatSession (session-store.ts:120) has no project field, and the history feed posts deps.store.list() filtered only by hasMessages (chat-panel.ts:768), so every window lists every project's sessions.

## Fix intent

Scope chat history to the current project by moving session storage into the project itself: new chat sessions are written only to `<workspace>/.insrc/chat-sessions` (excluded via the project's `.git/info/exclude`, so the repo working tree stays clean), while the history read merges the legacy global `~/.insrc/chat-sessions` (extension.ts:675) with the project-local dir, deduplicating by session id with the project-local copy winning. No schema change and no migration: existing global sessions stay readable as-is, nothing is tagged or rewritten. The chatKeep sweep keep-set keeps scanning the global dir unchanged.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/extension.ts:675-688`
- **[[c2]]** `code` `vscode-plugin/src/chat/session-store.ts:120-160`
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-panel.ts:768`
- **[[c4]]** `code` `vscode-plugin/src/chat/chat-panel.ts:224`
