<!-- insrc:artifact BUILD-b6b370f4f118e5d7-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-14T13:55:25.076Z  ·  **Updated:** 2026-12-14T14:07:37.329Z

**Commit:** 0cb2cc7c3

## Summary

Retry after the judge stream disconnected. T2 commits ee49ca2fb and 0cb2cc7c3 use InstallerControl.inspect in both named tests, require canonical POSIX release paths and exact MCP strings in both modes, and reuse Java strict Gregorian parsing for direct timestamped dev directories. VS Code counterpart e4a2a1be6 revalidated through T1. Both focused suites passed in run e88dcd59-e0e6-4d86-88c7-a7d41e6b71ed, 5 VS Code and 7 JetBrains tests.

## Tasks validated

- ✓ `t1`
- ✓ `t2`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/__tests__/installer-control.test.ts` — **insrc-build** (2026-12-14T14:07:37.329Z)
- `vscode-plugin/src/installer-control.ts` — **insrc-build** (2026-12-14T14:07:37.329Z)
- `jetbrains-plugin/__tests__/installer-control.test.ts` — **insrc-build** (2026-12-14T14:07:37.329Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerProtocol.kt` — **insrc-build** (2026-12-14T14:07:37.329Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerControlTest.kt` — **insrc-build** (2026-12-14T14:07:37.329Z)
