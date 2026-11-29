<!-- insrc:artifact BUILD-639cd2159a87aedb-s4 -->

# Build (plan-driven) — Story s4

**Standalone:** no  ·  **Created:** 2026-11-28T15:59:16.637Z  ·  **Updated:** 2026-11-28T19:23:23.929Z

**Commit:** 80a321ad9

## Summary

Three real-filesystem integration tests: registerOne's vibe branch holding its lock across precheck+add against a real temp config.toml; a real-file race where the plugin's upsertServer is refused while the lock is held and succeeds with no lost update on retry; and createTomlMcpConfigWriter's default production VibeConfigFs creating a fresh parent directory for a real temp file. The residual check-to-rename window and content-only comparison guarantee were already documented alongside sc4 (LLD 9.1 + the commit() doc comment in vibe-config-access.ts) — confirmed, no new doc needed.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`
- ✓ `t6`
- ✗ `t7`
- ✓ `t8`
- ✓ `t9`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/daemon/__tests__/mcp-register.test.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `src/daemon/mcp-register.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `src/shared/__tests__/vibe-config-access.test.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `src/shared/vibe-config-access.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `vscode-plugin/src/hosts/__tests__/adapter.test.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `vscode-plugin/src/hosts/__tests__/commands.test.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `vscode-plugin/src/hosts/__tests__/fakes.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `vscode-plugin/src/hosts/__tests__/writers.test.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `vscode-plugin/src/hosts/adapter.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `vscode-plugin/src/hosts/toml-mcp-writer.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `src/shared/__tests__/toml-inline-list.test.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `src/shared/toml-inline-list.ts` — **insrc-build** (2026-11-28T19:23:23.929Z)
- `src/daemon/db/__tests__/fixtures/session-source-inventory.json` — **insrc-build** (2026-11-28T19:23:23.929Z)
