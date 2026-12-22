<!-- insrc:artifact PLAN-40446ed6c53a56e3-s1 -->

# Plan: STORY-40446ed6c53a56e3-s1

## Summary

**Epic:** `reclaim-disposable-installer-qualification-files-after`
**LLD run:** `wf-1797959940103-q7c6j8`
**LLD effective hash:** `9b90ce77b4bd...`

Replace staging-based deletion with resumable cleanup through the verified workspace and directory handles. Preserve the worker log receipt checks and the original phase audit records. Qualify the updated cleanup against a fresh sealed candidate on each guest, one at a time.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Retire verified workspaces without moving files | M | — | — | unit: scripts/__tests__/installer-qualification-cycle.test.ts: interrupted retirement resumes in place and preserves modified remaining files and unresolved legacy staging; integration: scripts/__tests__/installer-qualification-cycle.test.ts: completed native phases retire read-only generated files before the next phase and preserve evidence; integration: scripts/__tests__/installer-qualification-cycle.test.ts: retirement reclaims rotated Ollama logs only when they match the closed worker receipt; integration: scripts/__tests__/installer-qualification-cycle.test.ts: native retirement preserves a workspace with unconfirmed owners, changed evidence or a replaced directory; integration: src/installer/__tests__/ollama-production-worker.test.ts: production-worker-dispatch-argv-path-and-sanitized-environment-with-seeded-sentinels | [[c1]] [[c2]] [[c3]] |
| 2 | **`t2`** Verify native cleanup from a fresh sealed candidate | M | — | `t1` | live: macOS UTM sealed-candidate native phase and post-close workspace retirement; live: Linux OrbStack sealed-candidate native phase and post-close workspace retirement; integration: scripts/__tests__/installer-qualification-cycle.test.ts: an older exact guest phase cannot advance with unverified files in its workspace | [[c1]] [[c3]] [[c4]] |

### 2.1 TASK-40446ed6c53a56e3-s1-t1 — Retire verified workspaces without moving files

Build descriptor-relative deletion and retry around the original workspace and inventory. Use the existing worker receipt for late log identities, retain prior outcomes, and preserve any unresolved staging created by an older runner.

**Acceptance checks:**
- A closed phase deletes only entries from its bound inventory and verified late Ollama records without moving single-link files into staging.
- Retry after interrupted deletion verifies every remaining entry, preserves a modified file and returns the original phase outcome.
- An unresolved legacy staged file remains intact even if staging directory timestamps change.
- The existing Ollama child exit and receipt behavior continues to accept the actual rotated logs and reject a replacement.
- A replaced workspace, a moved nested directory, a mount or an overlap with borrowed inputs blocks cleanup before the affected files are removed.

### 2.2 TASK-40446ed6c53a56e3-s1-t2 — Verify native cleanup from a fresh sealed candidate

Use existing candidate staging and guest runners to verify the live phase boundary with the exact updated source. Verify old retained outcomes separately. Run macOS UTM and Linux OrbStack serially on the shared USB disk, covering one supported native scenario per guest and preserving evidence for the full release gate.

**Acceptance checks:**
- Preflight and runner use the source and runtime that match the newly sealed candidate. Old outcomes can still replay with the original evidence.
- Each guest positively closes its selected phase, retires the disposable workspace and retains the outcome and owner evidence.
- The configured reserve is unchanged, and macOS and Linux do not run together on the shared USB disk.
- Record exact candidate identity and before/after available space per guest. A preflight result or unavailable guest remains pending as live evidence. The full S8 matrix is a separate release-gate run.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| scripts/__tests__/installer-qualification-cycle.test.ts: Verify receipt-bound rotation, reject replacements and preserve legacy unverified logs. | `t1` |
| src/installer/__tests__/ollama-production-worker.test.ts: Verify real worker rotation, existing two-log layout, and exit-before-receipt ordering. | `t1` |
| scripts/__tests__/installer-qualification-cycle.test.ts: Resume from a partially emptied workspace, preserve a changed remaining entry and refuse an unresolved legacy stage. | `t1` |
| Run native phases serially on macOS UTM and Linux OrbStack with the shared USB disk. Record preserved evidence, reclaimed phase files, and the original reserve before advancing. | `t2` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s1 Contract details and frozen candidate admission`
- **[[c2]]** `prior-artifact` `LLD s1 Data model changes for disposable phase inventory and log ownership`
- **[[c3]]** `prior-artifact` `LLD s1 Error paths and test strategy`
- **[[c4]]** `prior-artifact` `LLD s1 Migration and serial native qualification`
