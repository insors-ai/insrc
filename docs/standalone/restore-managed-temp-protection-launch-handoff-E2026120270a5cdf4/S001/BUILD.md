<!-- insrc:artifact BUILD-70a5cdf485d5d5d1-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-02T15:08:18.887Z  ·  **Updated:** 2026-12-02T15:52:22.976Z

**Commit:** 1176b5224

## Summary

Restore managed temp protection with strict registry migration, crash-discoverable claims, one-shot supervised launch and authenticated MCP handoff, intended-operation readiness, explicit parent provisioning, conservative reboot retention and isolated scope discovery. Coordinated Node 22 build and 55 focused cases passed. The qualification records exact Linux, storage, upgrade and downstream boundaries.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✓ `t7`
- ✓ `t8`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/shared/__tests__/managed-temp-ownership.test.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/shared/managed-temp-ownership.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/mcp/__tests__/managed-temp-ipc.test.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/native/source-actor/main.c` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/shared/__tests__/fixtures/managed-temp-launch.fixture.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/shared/__tests__/managed-temp-launch.test.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/shared/managed-temp-launch.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/shared/process-group.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/daemon/managed-temp-peer.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/daemon/managed-temp-rpc.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/mcp/__tests__/forward-step.test.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/mcp/__tests__/helpers/mcp-e2e.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/mcp/__tests__/schema-registry.test.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/mcp/daemon-stream.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/mcp/managed-temp-launch.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/prompts/steering-block.md` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/shared/managed-temp-ipc.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `docs/daemon.md` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/daemon/managed-temp-resolve.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/shared/__tests__/managed-temp-authority.test.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/shared/managed-temp-authority.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `src/shared/__tests__/managed-temp-qualification.test.ts` — **insrc-build** (2026-12-02T15:52:22.976Z)
- `docs/standalone/restore-managed-temp-protection-launch-handoff-E2026120270a5cdf4/S001/QUALIFICATION.md` — **insrc-build** (2026-12-02T15:52:22.976Z)
