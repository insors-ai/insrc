<!-- insrc:artifact BUILD-97bc4f704d1d9b4f-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-23T04:32:05.724Z  ·  **Updated:** 2026-12-23T04:36:11.086Z

**Commit:** 7345b828f

## Scope

Stabilize Q&A cutover census against unrelated process churn while preserving complete writer and storage checks.

## Summary

Full fresh native census retained, with permit digest restricted to supported writer identities, recorded SQL/head/lock PIDs and CLI groups; unrelated process starts/exits no longer invalidate ownership. Refusal messages distinguish admission, inventory, writer/storage and lock/head drift. Targeted VS Code test-harness run fc3f5607-f42c-4f3c-9ec2-6ab93ec58c57 passed 11 tests (0 failures or skips), including unrelated-process start/exit during the actual schema4 backup, new IDE writers, recorded host PIDs and group changes. A disposable real native two-source publication under repeated unrelated process churn also passed with both original queue row sets preserved and only primary source retired. Both failed production attempts remain untouched. Code is committed in 7345b828f; corrected release requalification and actual production retry remain separate operational gates because the product inputs changed.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `.insrc/artifacts/ISSUE-97bc4f704d1d9b4f.json` — **insrc-build** (2026-12-23T04:36:11.086Z)
- `.insrc/artifacts/ISSUE-97bc4f704d1d9b4f.log.jsonl` — **insrc-build** (2026-12-23T04:36:11.086Z)
- `docs/standalone/stabilize-q-cutover-census-against-unrelated-E2026122397bc4f70/ISSUE.md` — **insrc-build** (2026-12-23T04:36:11.086Z)
- `vscode-plugin/src/chat/__tests__/qa-queue-schema.test.ts` — **insrc-build** (2026-12-23T04:36:11.086Z)
- `vscode-plugin/src/chat/qa-cutover-census.ts` — **insrc-build** (2026-12-23T04:36:11.086Z)
- `vscode-plugin/src/chat/qa-queue-schema.ts` — **insrc-build** (2026-12-23T04:36:11.086Z)
