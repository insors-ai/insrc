<!-- insrc:artifact BUILD-1f08642487739f72-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-23T11:02:19.685Z  ·  **Updated:** 2026-12-30T16:40:26.247Z

**Commit:** 5ea0c0d9e

## Summary

The 17 retained chats list in the history dropdown and open as read-only transcripts, read from the generation's verified custody copies; nothing is written. This build follows LLD revision 6, approved 2026-12-30: a custody copy that fails verification or changes afterwards leaves its chat out; a chat held by several roots belongs to the first-listed one; a head that cannot be read or records another chat id opens nothing, is not listed, reports no messages and is named in one warning while the history loads; a long chat is read by segment, including from its previous rows copy; a badly formed row shows as a marker; the newest four opened chats are kept, empty ones included. The store offers no head list or history file, and its row log is the log of the chat as shown. An opened chat cannot be changed in memory: its transcript and rows refuse changes, and each open gets its own copy of the chat's other fields. Every Q&A read of a retained chat also goes through the checked wrapper. One change is in code every chat uses: the transcript index and its attachment lookup no longer throw on a badly formed line or entry, and are unchanged for well-formed rows. The largest chat (74,469 rows) opens in 1.0 to 1.1 s through the panel host, within revision 6's limit of under 2 seconds; older builds measure the same today (SMOKE.md). Limitations: the file store beneath keeps its own unbounded cache of opened chats, and how a chat that is not retained displays a badly formed line is not changed or checked. Evidence: typecheck clean; 163 tests in the six related files pass; on the real generation at 6a85c35d8, 17 chats listed, opened, shown through the panel host and read by the handover reader, 249,516 rows, 0 warnings, 340 files identical (SMOKE.md). The window checks were made by the user on earlier builds and have not been repeated on this one, and chat-panel.ts has since been changed by Story 2737080fb55fb7d5/s1 ('Start new chat from a locked chat'). Known caveat: when last run, the broad chat test run in this sandbox had unshare/uid_map failures and 9 others, of which 8 failed the same way on the code before this Story and 1 passed when run from the repo root.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` — **insrc-build** (2026-12-30T16:40:26.247Z)
- `vscode-plugin/src/chat/__tests__/qa-retained-fixture.ts` — **insrc-build** (2026-12-30T16:40:26.247Z)
- `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` — **insrc-build** (2026-12-30T16:40:26.247Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-12-30T16:40:26.247Z)
- `vscode-plugin/src/chat/qa-custody-ledger.ts` — **insrc-build** (2026-12-30T16:40:26.247Z)
- `vscode-plugin/src/chat/qa-generation-stage.ts` — **insrc-build** (2026-12-30T16:40:26.247Z)
- `vscode-plugin/src/chat/qa-retained-history.ts` — **insrc-build** (2026-12-30T16:40:26.247Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-30T16:40:26.247Z)
- `docs/standalone/show-migrated-chat-sessions-vs-code-E202612231f086424/S001/SMOKE.md` — **insrc-build** (2026-12-30T16:40:26.247Z)
- `vscode-plugin/src/chat/session-index.ts` — **insrc-build** (2026-12-30T16:40:26.247Z)
- `vscode-plugin/src/chat/__tests__/session-index.test.ts` — **insrc-build** (2026-12-30T16:40:26.247Z)
