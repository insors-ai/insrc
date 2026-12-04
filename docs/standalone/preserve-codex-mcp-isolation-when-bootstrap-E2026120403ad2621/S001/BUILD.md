<!-- insrc:artifact BUILD-03ad2621402b6e23-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-04T09:47:00.064Z  ·  **Updated:** 2026-12-04T12:10:19.108Z

**Commit:** 4e4d00095

## Summary

Resolved both critical self-review findings within the existing Story: disabled HTTP plugin entries now include a fixed credential-free transport URL, and interactive native qualification owns its process group with bounded, observed disposal and cancellation. Final owned build and91 tests passed with zero skips, including plugin-backed HTTP parsing, four lifecycle regressions and actual restricted native calls/catalogs. Refreshed t1/t3 gates passed, original t2 remained unchanged, and cross-task self-review found no remaining implementation gaps. Current source/compiled identities and owner-aware activation instructions are recorded; cached-daemon activation awaits final human BUILD approval. Tracker binding/attachment follow-on failures remain separate.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/t1-validation-evidence.json` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `src/agent/providers/__tests__/cli-readonly-session.test.ts` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `src/agent/providers/cli-provider.ts` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `src/agent/providers/__tests__/cli-codex-mcp-discovery.test.ts` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `src/agent/providers/__tests__/cli-readonly-session.live.test.ts` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/t3-qualification-evidence.json` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `src/agent/providers/__tests__/cli-codex-mcp-isolation.live.test.ts` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/t3-hosted-app-fix-evidence.json` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/t3-runtime-canary-evidence.json` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/t4-self-review-rollout-readiness.json` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/review-fixes-evidence.json` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `src/agent/providers/__tests__/cli-codex-native-rpc.test.ts` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `src/agent/providers/__tests__/helpers/native-codex-rpc.ts` — **insrc-build** (2026-12-04T12:10:19.108Z)
- `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/review-fixes-final-evidence.json` — **insrc-build** (2026-12-04T12:10:19.108Z)
