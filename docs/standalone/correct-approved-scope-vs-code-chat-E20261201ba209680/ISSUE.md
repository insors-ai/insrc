<!-- insrc:artifact ISSUE-ba209680a7e3a826 -->

# Correct the approved scope for VS Code chat storage and replay recovery

## Reproduction

Validate story b16c94b48deb035a/s1 at commit 925b58370. The build gate passes its tests and typecheck, then rejects the candidate because the approved issue requires project-only writes, no persisted schema change, and a narrower implementation surface. The workspace-keyed fallback and replay persistence are required for the behavior exercised by the passing tests. [[c1]] [[c2]] [[c3]]

## Root cause

The original issue treated history isolation as a directory change. Its scope omitted the behavior required when Git cannot verify the workspace directory, the persisted state needed to reopen a replay after interruption, and the effects of project-local ownership on shared output and attachment cleanup. The full review documents the resulting data-loss and ownership issues. [[c1]] [[c3]] [[c4]] [[c5]] [[c6]]

## Fix intent

Update the tracked contract for ISSUE-b16c94b48deb035a. New sessions belong to the current workspace and prefer its Git-verified `.insrc/chat-sessions` directory. If verification fails, use private extension storage keyed to the canonical workspace. Keep legacy global sessions readable and write existing legacy sessions at their original store. Record fallback handoff and eviction durably. Allow backward-compatible optional replay checkpoint and cut metadata without a bulk rewrite. An interrupted replacement must leave the last committed transcript and cursor readable, and concurrent writers must preserve that guarantee. Scope includes the shared file store and the chat panel replay caller, alongside activation, Git checks and the merged store. The same revision must govern direct opens, history and active chats across root changes. Each list refresh should make a bounded number of promotion-log reads independent of the number of sessions. Keep shared output and attachments when ownership is uncertain and allow cleanup through guarded eviction. Verify workspace isolation, legacy compatibility, fallback and recovery, interruption and retry, newer turns in either root, shared asset retention and batched registry reads. Use commit `925b58370` and its existing test results as candidate evidence for the follow-up design and validation. [[c2]] [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] [[c8]]

## Citations

- **[[c1]]** `prior-artifact` `docs/standalone/chat-history-dropdown-shows-sessions-from-E20261130b16c94b4/ISSUE.md`
- **[[c2]]** `prior-artifact` `docs/standalone/chat-history-dropdown-shows-sessions-from-E20261130b16c94b4/S001/BUILD.md`
- **[[c3]]** `doc` `/tmp/.insrc/full-review-b16c94b48deb035a-s1.md`
- **[[c4]]** `code` `vscode-plugin/src/chat/session-file-store.ts`
- **[[c5]]** `code` `vscode-plugin/src/chat/session-store.ts`
- **[[c6]]** `code` `vscode-plugin/src/chat/project-local-store.ts`
- **[[c7]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c8]]** `prior-artifact` `docs/standalone/chat-history-dropdown-shows-sessions-from-E20261130b16c94b4/S001/TESTS.md`
