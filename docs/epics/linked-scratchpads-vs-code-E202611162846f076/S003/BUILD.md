<!-- insrc:artifact BUILD-2846f076fd5f785f-s3 -->

# Build (plan-driven) — Story s3

**Standalone:** no  ·  **Created:** 2026-11-30T07:39:23.797Z  ·  **Updated:** 2026-11-30T07:48:07.842Z

**Commit:** 5a4bfdc32

## Summary

Epic impact: S001 native TextDocument, independent idle validation, live draft/recovery/lock/Save/Undo/Redo and explicit Send, plus S002 saved-only search/fencing/mutation fixes remain unchanged. s3/t2 adds only an immutable live PM text/code/owned-caption projection, yielding traversal, exact UTF16 target/caret mappings and current-Doc supersession. No Markdown parse/serialization, DOM traversal, host snapshot, file/daemon read or source write occurs in projection. Structural/hardbreak/atom boundaries are explicit; hidden URLs/paths/alt/formatting and opaque math output are excluded. Actual configured schema/parser unit tests prove marked inline adjacency, prose/tables/code/caption offsets, Unicode/surrogate boundaries, frozen complete1MiB ASCII/multibyte content, cancellation and explicit2MiB bound refusal. A standard EventTarget shim adapts the isolated Node test to the production parser's browser-worker context; the initial environment failure is retained. Ten coordinator tests passed with zero skips including t1 public editor and existing state/typecheck regressions. Evidence: S003/qualification/T02-LIVE-PROJECTION.json. This is not a scanner/client/UI or native/performance qualification claim; later approved tasks own them.

## Tasks validated

- ✓ `t1`
- ✗ `t2`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T01-CONTRACTS-AND-SEAMS.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `vscode-plugin/package-lock.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `vscode-plugin/package.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-seams-browser.ts` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `vscode-plugin/src/panels/__tests__/scratch-find-contracts.test.ts` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `vscode-plugin/src/panels/scratch-find.ts` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t1.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t10.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t11.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t2.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t3.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t4.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t5.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t6.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t7.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t8.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t9.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASKS-2846f076fd5f785f-s3.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `.insrc/artifacts/TASKS-2846f076fd5f785f-s3.log.jsonl` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T02-LIVE-PROJECTION.json` — **insrc-build** (2026-11-30T07:48:07.842Z)
- `vscode-plugin/src/panels/__tests__/scratch-find-projection.test.ts` — **insrc-build** (2026-11-30T07:48:07.842Z)
