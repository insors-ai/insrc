<!-- insrc:artifact BUILD-e2b0c8b9b30b6a93-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-04T15:13:45.989Z  ·  **Updated:** 2026-12-04T15:43:12.079Z

**Commit:** f13e13523

## Summary

Story s1 built in seven tasks: a new module, src/workflow/language-coverage/, with the shared types of the four contracts this Story owns; a check that names every missing and inconsistent part of a language description; a registry that stores a deep-frozen copy with bound hooks, the empty shipped list and its factory; version ordering for semver, Go module and custom schemes; the version-1 catalogue of ecosystem marker files; a tooling-session provider that refuses everything; and draft Gradle and Go units kept as tests. Outside the module only src/types/semver.d.ts changed (one added declaration). Nothing outside the module imports it, so no existing behaviour changes.

Task t7 itself added draft-units.test.ts. The Gradle draft uses the 'custom' version scheme, because Maven ordering is not provided yet. The descriptor shape did not need to change.

Gate findings fixed during the build: t2, a hook key set to undefined was accepted (cac53bb36); a second t2 finding, that an id ending in a newline was accepted, was not so in JavaScript and got test cases instead (ad657a27a). t3, a thrown error with a throwing message could escape register, and an unreadable unit lost its readable id (4e7b49fa3).

Checks after the last task: npm run build succeeded (its first run stopped on harness-build-drift from concurrent work in the same checkout, the second passed). All 35 tests of the module pass and tsc --noEmit is clean. Workflow test sweep (run directly with tsx): 2733 tests, 2720 passed, 7 failed, 6 skipped; the six failing files fail with the same pass and fail counts on b8218c180, the commit before this Story, and the seventh failure is a 500 ms timing test that passes on its own. MCP and shared tests through the coordinator: all 30 MCP files passed and 74 of 100 files passed overall; the 26 failing files are all under src/shared (JetBrains Gradle runs, stale source-fingerprint evidence, native broker and source-actor tests, lock-manager worker imports), none names the module, and they were not compared against a baseline; that run also ended with harness-build-drift because output changed while it read. A coordinated run of the module's tests alone was tried three times and stopped each time on build-input drift while another session was editing the checkout. Not run: the VS Code and JetBrains plugin suites, and the other backend test folders (daemon, analyze, cli, db, indexer and the rest), none of which imports the module. No automated code review ran, as it is unavailable.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/language-coverage/__tests__/types.test.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__type-tests__/coverage.typecheck.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__type-tests__/graph-and-markers.typecheck.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__type-tests__/unit.typecheck.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/coverage.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/graph.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/markers.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/unit.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__tests__/fixtures.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/descriptor-check.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__tests__/registry-factory.test.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__tests__/registry.test.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/registry.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/types/semver.d.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__tests__/version-comparers.test.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/version-comparers.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__tests__/marker-catalogue.test.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/marker-catalogue.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__tests__/tooling-provider.test.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/tooling-provider.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
- `src/workflow/language-coverage/__tests__/draft-units.test.ts` — **insrc-build** (2026-12-04T15:43:12.079Z)
