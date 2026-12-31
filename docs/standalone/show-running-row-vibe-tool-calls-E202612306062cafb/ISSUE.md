<!-- insrc:artifact ISSUE-6062cafbcac5d979 -->

# Show a running row for Vibe tool calls in the chat panel

## Reproduction

1. In the VS Code chat panel, start a Mistral Vibe turn and ask it to run a long command with its bash tool (the capture used `sleep 75; echo done`).
2. Observe the panel while the command runs.

Observed: for the whole 75 seconds the panel shows only the turn bar and its timer. No tool row appears. When the command ends, a tool row appears and closes at once. A long Vibe tool call looks hung.

Expected: as for Claude and Codex since ISSUE-516707441b5dc636, a row for the tool call appears when it starts, shows '● running · m:ss' while it runs, and closes with '✓ took m:ss' (or its failure) when it ends.

## Root cause

Vibe's headless stream gives no signal while a tool runs. Captured on vibe 3.2.3 (`vibe -p --output streaming`), the `effect` line for a tool call is written once, when the tool ends, already in a terminal state (`state.status: completed`); its `createdAt` and `updatedAt` are the start and end times, 75 s apart, and no line arrives in between (docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/vibe-streaming-capture.md). Both decoders turn that single line into a tool-call immediately followed by its tool-result: the shared adapter in src/shared/vibe-adapter.ts:324-337 (parseJournalLine) and the VS Code chat adapter in vscode-plugin/src/chat/cli-adapter.ts:1372-1400. So the row is drawn and closed in the same moment, after the tool has finished. ISSUE-516707441b5dc636 added running rows for Claude (tool_progress and task lines) and Codex (item.started) only; Vibe was left out at the user's choice because its stream has no start event.

## Fix intent

While a Vibe tool call runs, the chat panel shows a live row for it that ticks like Claude and Codex rows, and closes with the call's result when it ends. Because the current headless stream carries no start signal, the fix chooses a source of tool-start information for Vibe chat turns (for example Vibe's ACP agent mode, which the installed `vibe-acp` provides, or a file Vibe updates while it runs); if no reliable source exists, the panel instead shows an indicator that is clearly labelled as inferred. Claude and Codex rows, the daemon's Vibe review and structured-output paths, and saved session replay keep behaving as they do now.

## Citations

- **[[c1]]** `doc` `docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/vibe-streaming-capture.md` — "Finding: no line arrives while the tool runs. The `effect` row is streamed once, already `completed`, when the command ends"
- **[[c2]]** `code` `src/shared/vibe-adapter.ts:324-337` — "} else if (type === 'effect') { ... events.push({ kind: 'tool-call', ... }); ... if (status === 'completed' || status === 'failed' ...) events.push({ kind: 'tool-result', ... })"
- **[[c3]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1372-1400` — "if (type === 'effect') { ... const out: TurnEvent[] = [{ kind: 'tool-call', ... }]; ... if (status === 'completed' || ...) { out.push({ kind: 'tool-result', ..."
- **[[c4]]** `prior-artifact` `docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/S001/BUILD.md` — "Limitation: Vibe streams nothing while a tool runs, so Vibe keeps only the turn bar and its timer; the user chose to leave Vibe aside."
- **[[c5]]** `code` `/home/subho/.local/bin/vibe-acp` — "usage: vibe-acp [-h] [-v] [--setup] Run Mistral Vibe in ACP mode"
