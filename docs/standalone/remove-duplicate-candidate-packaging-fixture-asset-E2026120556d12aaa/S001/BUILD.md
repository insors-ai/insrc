<!-- insrc:artifact BUILD-56d12aaaf9957c6e-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-05T10:33:25.693Z  ·  **Updated:** 2026-12-05T10:57:11.605Z

**Commit:** 2202ec7cf

## Scope

Have the fixture obtain this required runtime asset once through the existing real asset copier, while preserving strict production non-overwrite behavior. Keep the relocation and external-link rejection assertions and rerun the existing candidate packaging suite.

## Triage rationale

Small bugfix approved in ISSUE-56d12aaaf9957c6e; one duplicate dummy asset entry in scripts/__tests__/package-daemon-candidate.test.ts, no production behavior changes.

## Summary

Removed the duplicate source-selection-env.sh dummy fixture in commit 2202ec7cf. After the separately approved production staging correction in 48e8b8b71, all three candidate packaging tests pass, including relocation and escaping-link rejection. Evidence: docs/standalone/stage-shared-runtime-assets-once-daemon-E202612050eb00c17/S001/VALIDATION.md. The broader development archive tests pass on native macOS; their Linux tar limitation and two unrelated native opt-in runtime skips are recorded.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `.insrc/artifacts/ISSUE-56d12aaaf9957c6e.json` — **insrc-build** (2026-12-05T10:57:11.605Z)
- `.insrc/artifacts/ISSUE-56d12aaaf9957c6e.log.jsonl` — **insrc-build** (2026-12-05T10:57:11.605Z)
- `docs/standalone/remove-duplicate-candidate-packaging-fixture-asset-E2026120556d12aaa/ISSUE.md` — **insrc-build** (2026-12-05T10:57:11.605Z)
- `scripts/__tests__/package-daemon-candidate.test.ts` — **insrc-build** (2026-12-05T10:57:11.605Z)
