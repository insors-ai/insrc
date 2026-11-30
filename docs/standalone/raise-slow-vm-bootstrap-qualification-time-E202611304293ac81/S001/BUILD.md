<!-- insrc:artifact BUILD-4293ac813c837915-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-11-30T19:33:44.094Z  ·  **Updated:** 2026-11-30T20:19:42.441Z

**Commit:** 53904a24a

## Scope

Raise the slow-vm coordinator file allowance from 40 to 80 minutes and native qualification per-command allowance from two to three hours. Preserve normal budgets, explicit short overrides, whole-run and cleanup bounds, and release enablement. Update existing policy and scope tests and validate the longer bootstrap budget in isolated UTM.

## Summary

Raised the trusted slow-VM coordinator file and per-bootstrap-case limit to 80 minutes and the native qualification child command ceiling to three hours. Normal profile values and explicit, whole-run work and drain bounds retain their previous values. All 13 host policy/scope/containment checks passed with owned-group closure. Isolated UTM ARM64 run 75e56c97-7b8c-4bb4-8b92-83d3600ea57f on e49e298ffdf23dd9cf29394e69333310d869c159 passed both real bootstrap cases in 39m28s and 41s respectively. The original runner closed and reconciled all ten command identities. Source, budgets, TAP and cleanup proof are in docs/standalone/raise-slow-vm-bootstrap-qualification-time-E202611304293ac81/S001/evidence/README.md and utm-bootstrap-audit.json. Full foundation T10 qualification is separate.

## Tasks validated

- ✗ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `.insrc/artifacts/ISSUE-4293ac813c837915.json` — **insrc-build** (2026-11-30T20:19:42.441Z)
- `.insrc/artifacts/ISSUE-4293ac813c837915.log.jsonl` — **insrc-build** (2026-11-30T20:19:42.441Z)
- `docs/standalone/raise-slow-vm-bootstrap-qualification-time-E202611304293ac81/ISSUE.md` — **insrc-build** (2026-11-30T20:19:42.441Z)
- `docs/testing.md` — **insrc-build** (2026-11-30T20:19:42.441Z)
- `src/installer/__tests__/qualification-scopes.test.ts` — **insrc-build** (2026-11-30T20:19:42.441Z)
- `src/installer/__tests__/qualification-time-budgets.test.ts` — **insrc-build** (2026-11-30T20:19:42.441Z)
- `src/installer/operation-time-budgets.mjs` — **insrc-build** (2026-11-30T20:19:42.441Z)
- `docs/standalone/raise-slow-vm-bootstrap-qualification-time-E202611304293ac81/S001/evidence/README.md` — **insrc-build** (2026-11-30T20:19:42.441Z)
- `docs/standalone/raise-slow-vm-bootstrap-qualification-time-E202611304293ac81/S001/evidence/host-timing-checks.tar.gz` — **insrc-build** (2026-11-30T20:19:42.441Z)
- `docs/standalone/raise-slow-vm-bootstrap-qualification-time-E202611304293ac81/S001/evidence/utm-bootstrap-audit.json` — **insrc-build** (2026-11-30T20:19:42.441Z)
- `docs/standalone/raise-slow-vm-bootstrap-qualification-time-E202611304293ac81/S001/evidence/utm-bootstrap.tar.gz` — **insrc-build** (2026-11-30T20:19:42.441Z)
