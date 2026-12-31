<!-- insrc:artifact BUILD-2b7b6839e62fed75-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-08T12:09:45.525Z  ·  **Updated:** 2026-12-08T14:26:27.991Z

**Commit:** 3a6085c47

## Summary

Converted-file cache cleanup can no longer delete a copy another session is reading: every read of a cached copy now holds a cross-thread lock, and cleanup deletes only when nothing holds it. A full sweep of 1,528 test files on commit 90fb57742 showed no new failures. Two older module-state inventory failures remain, recorded in ISSUE-54faf7734c753938; none names the converter cache or the file driver.

## Tasks validated

- ✓ `t1`
- ✓ `t2`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/daemon/db/__tests__/converter-cache-threads.test.ts` — **insrc-build** (2026-12-08T14:26:27.991Z)
- `src/daemon/db/__tests__/fixtures/cache-lock-worker.ts` — **insrc-build** (2026-12-08T14:26:27.991Z)
- `src/daemon/db/converter-cache.ts` — **insrc-build** (2026-12-08T14:26:27.991Z)
- `src/daemon/db/__tests__/fixtures/session-source-inventory.json` — **insrc-build** (2026-12-08T14:26:27.991Z)
- `src/daemon/db/drivers/duckdb-file.ts` — **insrc-build** (2026-12-08T14:26:27.991Z)
- `src/daemon/threads/__tests__/fixtures/module-state-inventory.json` — **insrc-build** (2026-12-08T14:26:27.991Z)
