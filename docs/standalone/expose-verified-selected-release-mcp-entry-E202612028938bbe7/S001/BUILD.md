<!-- insrc:artifact BUILD-8938bbe78df5abc6-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-02T15:32:55.465Z  ·  **Updated:** 2026-12-02T15:41:01.535Z

**Commit:** 73305e142

## Scope

Expose the verified selected-release MCP entry in installer discovery

## Summary

Canonical installer discovery reports the selected release’s MCP entry when installed-control verification succeeds and the entry is in the receipt-bound inventory. The installed manager emits its existing inspection response, and VS Code checks the optional path against the exact selected release directory. The focused macOS host tests covered bundle and dev selection, an unlisted file, same-size modified bytes, the existing manager protocol and rejection of a different release’s path.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/installer/__tests__/canonical-installer-discovery.test.ts` — **insrc-build** (2026-12-02T15:41:01.535Z)
- `src/installer/contracts.ts` — **insrc-build** (2026-12-02T15:41:01.535Z)
- `src/installer/discovery-entry.ts` — **insrc-build** (2026-12-02T15:41:01.535Z)
- `src/installer/installed-control.ts` — **insrc-build** (2026-12-02T15:41:01.535Z)
- `src/installer/manager-observation.ts` — **insrc-build** (2026-12-02T15:41:01.535Z)
- `src/installer/schemas.ts` — **insrc-build** (2026-12-02T15:41:01.535Z)
- `vscode-plugin/src/__tests__/installer-control.test.ts` — **insrc-build** (2026-12-02T15:41:01.535Z)
- `vscode-plugin/src/installer-control.ts` — **insrc-build** (2026-12-02T15:41:01.535Z)
