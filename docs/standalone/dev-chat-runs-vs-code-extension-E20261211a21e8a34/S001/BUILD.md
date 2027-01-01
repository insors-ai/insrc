<!-- insrc:artifact BUILD-a21e8a34a23a2fbc-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-11T15:39:18.101Z  ·  **Updated:** 2027-01-01T18:26:45.434Z

**Commit:** 81c4dde73

## Summary

t11's own work is the heap test (vscode-plugin/src/chat/__tests__/heap-bounded.test.ts, over 300 MB and 900 MB histories) and the smoke check recorded in SMOKE.md (run by the user on 2027-01-01, reported, not run by the gate, no log). The production changes in 0f344da42 and b3843f89d are not part of t11: they fix what the smoke check found and are now tracked as their own approved defect, ISSUE-f27c5bf466e2668d (Story f27c5bf466e2668d/s1), which was written after those commits were already made under the s1/t11 label; the history was not rewritten. Commit fc2d6e5b3 (toggle helper and its test) belongs to that defect and is labelled with it.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`
- ✓ `t8`
- ✓ `t9`
- ✓ `t10`
- ✗ `t11`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/session-index.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/session-index.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/transcript-window.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/transcript-fixtures.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/qa-session-routing.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/turn-lifecycle.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/fake-session-fs.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/session-file-store.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/session-row-reader.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/session-file-store.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/session-row-reader.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/qa-session-rows.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/qa-session-store.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/session-row-backup.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/session-checkpoint.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/qa-session-chunked.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/session-merge.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/session-merge.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/session-segmented-store.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/transcript-segments.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/segmented-log.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/transcript-segments.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/webview-channel.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/session-lock.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/render-registry.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/save-blocked-panel.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/save-gate.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/row-expand.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/row-expand.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `AGENTS.md` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `CLAUDE.md` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `src/mcp/__tests__/present-dispatch.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `src/mcp/__tests__/present-steering.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `src/mcp/server.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `src/prompts/steering-block.md` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `src/workflow/__tests__/pending.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `src/workflow/pending.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/render-registry.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/row-preview.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/qa-retained-history.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/row-preview.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/diff-sections.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/git-baseline.integration.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/diff-sections.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/git-baseline.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/git-baseline.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/real-git.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/blob-diff.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `vscode-plugin/src/chat/__tests__/heap-bounded.test.ts` — **insrc-build** (2027-01-01T18:26:45.434Z)
- `docs/standalone/dev-chat-runs-vs-code-extension-E20261211a21e8a34/S001/SMOKE.md` — **insrc-build** (2027-01-01T18:26:45.434Z)
