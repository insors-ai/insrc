<!-- insrc:artifact BUILD-3e5a3ba316fc9a7a-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-29T04:51:01.759Z  ·  **Updated:** 2026-12-29T04:55:10.900Z

**Commit:** 93cf905d7

## Scope

List insrc_security_review_step in the step-phase inventory (accepting a single literal phase) and in the repo-call audit as a modifying call whose repository is its repoPath argument. Have the step host apply the existing repository gate to it, so a fresh call naming a missing, relative or unregistered repository is refused before the review runs. A resumed call (state + proceed only) passes through unchanged. repo-call-audit.test.ts and repo-call-table.test.ts pass; a test shows the refusal and the pass-through.

## Triage rationale

Small bugfix: a missing inventory/audit row plus a one-entry gate-table addition; reuses the existing repo gate.

## Summary

Listed insrc_security_review_step in the step-phase inventory (handling its single literal phase) and in the repo-call audit as modifying with repo param repoPath; the step host now gates a fresh call and passes a resumed one through. security-review-repo-gate.test.ts covers refusal (unregistered, relative, missing repoPath), pass-through, and the same inventory-equals-audit and table-row assertions the two audit suites make (it fails 2 of 3 with the audit row removed). docs/daemon.md gained the security-review-step.start row and, outside the issue's wording, the missing workflow.correct row that daemon-doc-repo-table.test.ts required. Run by me, not by the gate: repo-call-audit, repo-call-table, daemon-doc-repo-table, repo-call-gate and step-host all pass; typecheck clean. Not run: the full suite.

## Tasks validated

- ✗ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/daemon.md` — **insrc-build** (2026-12-29T04:55:10.900Z)
- `src/daemon/__tests__/helpers/call-inventory.ts` — **insrc-build** (2026-12-29T04:55:10.900Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-29T04:55:10.900Z)
- `src/daemon/steps/__tests__/security-review-repo-gate.test.ts` — **insrc-build** (2026-12-29T04:55:10.900Z)
- `src/daemon/steps/host.ts` — **insrc-build** (2026-12-29T04:55:10.900Z)
