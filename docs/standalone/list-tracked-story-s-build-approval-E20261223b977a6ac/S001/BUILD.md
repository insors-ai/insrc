<!-- insrc:artifact BUILD-b977a6ac8c921cd5-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-23T06:40:01.254Z  ·  **Updated:** 2026-12-23T06:41:04.906Z

**Commit:** 0055f3e55

## Scope

List a tracked Story's BUILD for approval without a code-review record. listPendingArtifacts in src/workflow/pending.ts skips a non-standalone BUILD record unless its Story's CR record exists; automated code review has been removed, so no CR record is ever written. Fix intent: a tracked Story's BUILD record that awaits approval is listed as pending whether or not a code-review record exists; a BUILD that already has a code-review record is listed as before.

## Summary

listPendingArtifacts no longer requires a CR sibling for a tracked-epic BUILD: any pending BUILD is listed, and one with a CR record is listed as before. Two tests that asserted the old gate now assert the new rule. Consequence: a tracked Story's BUILD is listed from its first validated task, as a standalone one already was.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/__tests__/pending.test.ts` — **insrc-build** (2026-12-23T06:41:04.906Z)
- `src/workflow/pending.ts` — **insrc-build** (2026-12-23T06:41:04.906Z)
