<!-- insrc:artifact ISSUE-1f08642487739f72 -->

# Show migrated chat sessions in the VS Code history dropdown after the Q&A cutover

## Reproduction

1. Install the Q&A-cutover build of the VS Code plugin and let the offline maintenance migration publish a new chat generation (here generation abefad75, migration 86cb7f7e, 2026-12-23 10:43). 2. Restart VS Code and open the chat history dropdown. Observed: the dropdown is empty. Expected: the user's earlier chats are listed. State on disk: the generation's chat-sessions/global, workspaces and profiles folders hold 0 files; ~/.insrc/chat-sessions still holds 15 legacy sessions (30 files) as retained read-only source; the generation's queue database holds only 5 imported sessions (qa_import_sessions), 295 retained items (qa_import_items) and 6 queued rows.

## Root cause

After publication the plugin selects the generation's paths (extension.ts passes generationPaths.workspaceSessions, profileSessions and globalSessions to the file stores) and the history list is built only from store.list() over those roots (chat-panel.ts postHistory; createMergedChatSessionStore in session-store.ts). The migration does not copy legacy session transcripts into those roots: qa-legacy-snapshot.ts records ~/.insrc/chat-sessions as a read-only root and qa-generation-stage.ts records source files as qa_import_items with disposition 'read-only', and imported sessions as 'held' in qa_import_sessions. The only user-facing view of these is the migration panel (qa-migration-ui.ts), which offers copy/export of retained items and resume/skip of queued messages, not listing as chats. So migrated chats have no path into the history dropdown. Not yet established: why only 5 of 15 legacy sessions were imported, and whether leaving transcripts unmaterialized is intended or a gap in the cutover design.

## Fix intent

Make the chats that existed before the cutover appear in the history dropdown and open, without losing or rewriting retained source data and without starting another migration. The design stage decides whether that means materializing the retained legacy sessions into the generation's session roots in a forward-recovery step, or having the plugin read retained legacy roots as a read-only source, and also accounts for the 10 legacy sessions that were not imported. Retained sources, held queued messages and approvals must stay unchanged, and no queued message may be sent automatically.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/extension.ts:712` — "const generationPaths = chatGeneration ? readQaVerifiedGeneration(chatGeneration).paths : undefined;"
- **[[c2]]** `code` `vscode-plugin/src/chat/chat-panel.ts:1005` — "const postHistory = (): void => post({ type: 'history-list', chats: deps.store.list().filter((c) => deps.store.hasMessages(c.id)) });"
- **[[c3]]** `code` `vscode-plugin/src/chat/session-store.ts:797`
- **[[c4]]** `code` `vscode-plugin/src/chat/qa-legacy-snapshot.ts:101` — "addRoot(join(n.insrcHome, kind), kind, n.repoKey, 'read-only');"
- **[[c5]]** `code` `vscode-plugin/src/chat/qa-generation-stage.ts:87`
- **[[c6]]** `code` `vscode-plugin/src/chat/qa-migration-ui.ts:27`
- **[[c7]]** `step-output` `/home/subho/.insrc/chat-generations/e49cade17d555e50/abefad75-1f77-4e5f-8df6-676b6df83b2a/migration/source-snapshot.json` — "readOnlyRoots includes /home/subho/.insrc/chat-sessions; ambiguousSessions [] ; unresolvedSources []"
