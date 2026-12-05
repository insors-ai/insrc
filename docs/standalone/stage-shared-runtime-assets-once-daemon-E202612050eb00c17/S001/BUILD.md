<!-- insrc:artifact BUILD-0eb00c171c3ce21f-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-05T10:51:51.906Z  ·  **Updated:** 2026-12-05T10:58:09.460Z

**Commit:** 48e8b8b71

## Scope

Make the shared runtime asset copier the single source of its required assets for Darwin and Linux candidate staging and for the affected Linux fixture. Preserve staged asset bytes, strict non-overwrite behavior, runtime policy checks, missing-entrypoint rejection and escaping-link rejection. Keep existing Darwin, Linux, development and runtime packaging coverage and verify it through the supported test coordinator. No release target or runtime policy enablement changes are included.

## Triage rationale

Approved small bugfix ISSUE-0eb00c171c3ce21f. Remove redundant runtime asset copies in the shared candidate stager and Linux fixture; retain the existing copier and safeguards.

## Summary

Commit 48e8b8b71 removes the redundant source-selection-env.sh copies from both production staging lists and the Linux fixture, and checks every staged shared asset byte-for-byte for both targets. Host coordinator run 3c543cd6-c85a-4385-bd39-8dc55f0a75c8 passes all six candidate cases plus two runtime packaging cases; two native opt-in runtime cases skip. Both development archive tests pass on the macOS 15.8.3 VM with Node 22.22.1 after their host Linux run hit macOS-only tar flags. Portable logs, exact source hashes and limitations are in docs/standalone/stage-shared-runtime-assets-once-daemon-E202612050eb00c17/S001/VALIDATION.md. No installed runtime or release target is enabled.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `.insrc/artifacts/ISSUE-0eb00c171c3ce21f.json` — **insrc-build** (2026-12-05T10:58:09.460Z)
- `.insrc/artifacts/ISSUE-0eb00c171c3ce21f.log.jsonl` — **insrc-build** (2026-12-05T10:58:09.460Z)
- `docs/standalone/stage-shared-runtime-assets-once-daemon-E202612050eb00c17/ISSUE.md` — **insrc-build** (2026-12-05T10:58:09.460Z)
- `scripts/__tests__/package-daemon-candidate.test.ts` — **insrc-build** (2026-12-05T10:58:09.460Z)
- `scripts/__tests__/package-linux-daemon-candidate.test.ts` — **insrc-build** (2026-12-05T10:58:09.460Z)
- `scripts/package-daemon-candidate.mjs` — **insrc-build** (2026-12-05T10:58:09.460Z)
