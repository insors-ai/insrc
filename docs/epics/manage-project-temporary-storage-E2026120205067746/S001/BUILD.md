<!-- insrc:artifact BUILD-05067746c91deddd-s1 -->

# Build (plan-driven) — Story s1

**Standalone:** no  ·  **Created:** 2026-12-02T09:23:04.309Z  ·  **Updated:** 2026-12-02T11:46:45.578Z

**Commit:** 7a02562b6

## Summary

Story 1 supplies one durable managed temp authority across daemon, MCP and local clients. It verifies checkout identity, lease ownership and Linux supervised launches, preserves evidence holds and serializes cleanup observations and recoverable claims. Consumer qualification exercised real independent processes with tmpfs payload and ext4 authority state, actual restart and scope replacement, and injected exhaustion and mount records. Qualification conditions and blocked outcomes are recorded in docs/epics/manage-project-temporary-storage-E2026120205067746/S001/QUALIFICATION.md.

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

- `src/shared/__tests__/managed-temp-authority.test.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/shared/managed-temp-authority.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/daemon/managed-temp-resolve.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/mcp/__tests__/forward-step.test.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/mcp/__tests__/helpers/mcp-e2e.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/mcp/__tests__/schema-registry.test.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/mcp/daemon-stream.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/prompts/steering-block.md` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/shared/__tests__/managed-temp-ownership.test.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/shared/managed-temp-ownership.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/native/source-actor/main.c` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/shared/__tests__/fixtures/managed-temp-launch.fixture.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/shared/__tests__/managed-temp-launch.test.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/shared/managed-temp-launch.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/shared/process-group.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/daemon/managed-temp-peer.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/daemon/managed-temp-rpc.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/daemon/request-context.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/daemon/server.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/daemon/threads/channel.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/mcp/__tests__/managed-temp-ipc.test.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/shared/managed-temp-ipc.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `docs/epics/manage-project-temporary-storage-E2026120205067746/S001/QUALIFICATION.md` — **insrc-build** (2026-12-02T11:46:45.578Z)
- `src/shared/__tests__/managed-temp-qualification.test.ts` — **insrc-build** (2026-12-02T11:46:45.578Z)
