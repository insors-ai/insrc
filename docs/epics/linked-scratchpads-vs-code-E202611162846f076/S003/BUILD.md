<!-- insrc:artifact BUILD-2846f076fd5f785f-s3 -->

# Build (plan-driven) — Story s3

**Standalone:** no  ·  **Created:** 2026-11-30T07:39:23.797Z  ·  **Updated:** 2026-11-30T07:39:23.797Z

**Commit:** 076248820

## Summary

Epic impact: S001 completed native Milkdown/TextDocument ownership,1MiB/2MiB bounds, independent idle validation, lock/recovery/Save/Undo/Redo and explicit Send remain unchanged; S002 completed saved-only list/index, generation fence and cross-story fixes are untouched. s3/t1 adds only pane-private Find message/state/identity contracts and approved limits, directly declares existing exact CM versions6.13.1/6.7.6/6.44.2 without upgrading them, and qualifies public seams through actual pinned production editor code. Seven coordinator tests passed with zero skips, including actual PM/CM view-only metadata/StateField/fold/unfold in locked/editable modes, strict unchanged document references/selections/Markdown and zero docChanged, actual owned-caption CSS Highlight/precise overlay, dependency dedupe, existing production no-write/locked-Send bootstrap and both TS configs. The first probe's stale inner readonly state on unlock is retained; a fresh view-only node decoration generation invokes the supported public node-view update and synchronizes it without source/selection changes. That refresh requirement is recorded for later Find presentation. No scanner/projection/client/Find UI or native/daemon/source/recovery protocol implementation is claimed; those are later approved tasks. Evidence: S003/qualification/T01-CONTRACTS-AND-SEAMS.json. Native/full-bound Find/performance qualification remains pending later tasks; no disabled review endpoints or new public authority.

## Tasks validated

- ✓ `t1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T01-CONTRACTS-AND-SEAMS.json` — **insrc-build** (2026-11-30T07:39:23.797Z)
- `vscode-plugin/package-lock.json` — **insrc-build** (2026-11-30T07:39:23.797Z)
- `vscode-plugin/package.json` — **insrc-build** (2026-11-30T07:39:23.797Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-seams-browser.ts` — **insrc-build** (2026-11-30T07:39:23.797Z)
- `vscode-plugin/src/panels/__tests__/scratch-find-contracts.test.ts` — **insrc-build** (2026-11-30T07:39:23.797Z)
- `vscode-plugin/src/panels/scratch-find.ts` — **insrc-build** (2026-11-30T07:39:23.797Z)
