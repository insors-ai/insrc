<!-- insrc:artifact BUILD-276a059d4e2e93fa-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-07T06:56:46.657Z  ·  **Updated:** 2026-12-08T05:11:18.092Z

**Commit:** 826f4d0af

## Summary

Tools and their approvals now work on the daemon's worker threads. Every tool-running thread registers the tools, tracker rules and database drivers, and the daemon keeps one approval exchange on its main thread, which workers ask over their hub channel. A built daemon answers a read tool and prompts a second client for a destructive one. A session worker takes about 840 ms to start (445 ms before). The full sweep is not green (122 of 1527 files did not pass); none of those failures is added by this fix. Code review follow-ups (commits 534667113 and 826f4d0af): a closed channel now cancels its pending approvals at once, a cancel that arrives after its request finished is no longer kept, per-tool registration is logged at debug, and the conversion queue's inventory note is corrected; the thread tests and typecheck were re-run, the sweep and the built-daemon check were not. Left open: the converted-file cache cleanup can delete a copy another worker is using (filed as ISSUE-2b7b6839e62fed75), and the design's sequence drawing shows cancel after success although it happens only when a call is abandoned. The installed daemon and the terminal UI prompt are unchecked until the daemon update.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/daemon/index.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/__tests__/fixtures/module-state-inventory.json` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/__tests__/helpers/tool-daemon.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/__tests__/worker-tools.test.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/session-worker.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/tools/hooks.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/tools/register-daemon-tools.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/time-worker-start.mjs` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/worker-start-time.md` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/__tests__/approval-hub.test.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/approval-hub.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/approval.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/__tests__/router-session.test.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/__tests__/worker-approvals.test.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/main-services.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/worker-entry.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/workers.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t3-threads-off-tests.md` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t3-run-tests.sh` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t3-threads-off-after.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t3-threads-off-before.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t3-threads-off-rerun.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/list-inventory-findings.mjs` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t4-inventory-after.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t4-inventory-before.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t4-inventory.md` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/__tests__/fixtures/module-state-inventory-known-findings.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/threads/__tests__/module-state-inventory-tools.test.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/smoke-daemon.mjs` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-direct-reruns.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-end-to-end.md` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-smoke.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-sweep-after.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-sweep-before.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-sweep-rerun.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `src/daemon/tools/registry.ts` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/list-baseline-log.py` — **insrc-build** (2026-12-08T05:11:18.092Z)
- `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t1-baseline-log.txt` — **insrc-build** (2026-12-08T05:11:18.092Z)
