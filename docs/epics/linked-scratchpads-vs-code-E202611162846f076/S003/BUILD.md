<!-- insrc:artifact BUILD-2846f076fd5f785f-s3 -->

# Build (plan-driven) — Story s3

**Standalone:** no  ·  **Created:** 2026-11-30T07:39:23.797Z  ·  **Updated:** 2026-11-30T07:59:19.194Z

**Commit:** 55f1f3be8

## Summary

Epic impact: S001 native/source/draft/admission/recovery/lock/actions/Send and S002 saved-only search/fences remain unchanged. s3/t3 adds only the proposed fixed unprivileged literal scan/index/window engine and worker entrypoint. Escaped RegExp with fixed gu+i semantics preserves raw UTF16 offsets without NFKC/locale changes. Uint32 offset pages retain complete counts up to16MiB; full1MiB dense test has1048576matches, verifies every page boundary and final target, wrapping, exact tail windows and separate non-detaching bounded reply buffers. Worker session/epoch/doc/query/request binding rejects stale/cross-pane messages, replaces old index and releases it on failure; windows use binary page lookup with no source text/rescan. Fourteen coordinator tests passed with zero skips including t1/t2 public editor/projection/state/typecheck regressions. Evidence: S003/qualification/T03-LITERAL-INDEX.json. This is unit and pinned-source evidence, not browser worker bootstrap, interactive Find or native/performance qualification; later approved tasks4/7/9/10 own them. No native/file/network/provider import or disabled review endpoint.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✗ `t3`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T01-CONTRACTS-AND-SEAMS.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `vscode-plugin/package-lock.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `vscode-plugin/package.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-seams-browser.ts` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `vscode-plugin/src/panels/__tests__/scratch-find-contracts.test.ts` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `vscode-plugin/src/panels/scratch-find.ts` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t1.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t10.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t11.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t2.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t3.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t4.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t5.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t6.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t7.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t8.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASK-2846f076fd5f785f-s3-t9.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASKS-2846f076fd5f785f-s3.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `.insrc/artifacts/TASKS-2846f076fd5f785f-s3.log.jsonl` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T02-LIVE-PROJECTION.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `vscode-plugin/src/panels/__tests__/scratch-find-projection.test.ts` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T03-LITERAL-INDEX.json` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `vscode-plugin/src/panels/__tests__/scratch-find-worker.test.ts` — **insrc-build** (2026-11-30T07:59:19.194Z)
- `vscode-plugin/src/panels/scratch-find-worker.ts` — **insrc-build** (2026-11-30T07:59:19.194Z)
