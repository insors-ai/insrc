<!-- insrc:artifact BUILD-8564c5c383af5c83-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-01T12:02:06.882Z  ·  **Updated:** 2026-12-01T12:06:35.469Z

**Commit:** 669474892

## Scope

Report skipped package managers as unverified coverage in the security review

Reproduction: with one source file as the only review target, repositories with (1) a package manifest and lock file pinning lodash 4.17.11, (2) a manifest with no lock file, and (3) a Python project file pinning jinja2 2.10 each had the manager detected and recorded as unsupported, no audit run, empty unresolved and unavailable lists, and a report reading 'Confirmed affected dependencies: None confirmed.' and 'Unverified coverage: None.' Expected: the report lists each detected manager that was not audited as unverified coverage, with the reason.

Root cause: when the collector finds that the review targets do not cover a detected manager's dependency files, it records the manager only as unsupported in the per-manager mode list and moves on. It adds nothing to the unresolved dependencies or the unavailable sources. The security review report is built from the matches and those two lists and does not carry the per-manager mode list, so the skipped audit disappears from the report.

Fix intent: every detected package manager that is not audited appears in the report as unverified coverage, naming the manager, the directory and why it was skipped. A report may say there is no unverified coverage only when every detected manager was audited and returned a usable result.

## Summary

Every detected package manager that is not audited now appears in the report's unverified coverage with the manager, its repo-relative directory and the reason: targets that do not cover its dependency files (previously reported as "Unverified coverage: None"), a failed lockfile export, an audit that did not run, and unreadable audit output. Eight new tests cover these paths. The five for the uncovered path were confirmed to fail without the change. The typecheck is clean; live tests are skipped.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/security-review/__tests__/collect-dependency-advisories.test.ts` — **insrc-build** (2026-12-01T12:06:35.469Z)
- `src/workflow/security-review/collect-dependency-advisories.ts` — **insrc-build** (2026-12-01T12:06:35.469Z)
