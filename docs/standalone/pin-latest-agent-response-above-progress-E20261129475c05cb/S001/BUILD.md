<!-- insrc:artifact BUILD-475c05cb4d0b796a-s1 -->

# Build (standalone small) — Story s1

**Size class:** small  ·  **Standalone:** yes  ·  **Created:** 2026-11-29T12:49:28.767Z  ·  **Updated:** 2026-11-29T14:44:51.063Z

**Commit:** f108f135e

## Summary

Pin the latest agent response in the VS Code chat panel (commits 125d1a71c..f108f135e). All judge + code-review findings fixed within the LLD-confined surfaces (chat-panel/protocol/session-store + tests): pipe-backed (cursorless) turns get the real turnId persisted as session progress and published at the first live event from BOTH event paths — including background (deselected) sessions — so the pin authorizes them live, across mid-turn restores/reopens, and after done; session-restored applies pin+progress before the pager's final bottom anchoring; updatePinned skips re-rendering when identity+text are unchanged (selections survive status/tool/replay events); one stable wrapper per turnId identity; all toggles via the chevron click handler; keyboard Enter/Space; late deltas rejected; stamped info notices excluded everywhere. Tests: chat-shell 60/60, chat-panel 312/312, chat-theme 12/12; tsc clean; browser smoke 33/33.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/__tests__/chat-theme-before.json` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/__tests__/transcript-window.test.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/chat-panel.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/protocol.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/transcript-pager.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/transcript-window.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/cli-adapter.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
- `vscode-plugin/src/chat/turn-lifecycle.ts` — **insrc-build** (2026-11-29T14:44:51.063Z)
