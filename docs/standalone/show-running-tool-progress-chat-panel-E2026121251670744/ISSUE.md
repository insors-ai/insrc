<!-- insrc:artifact ISSUE-516707441b5dc636 -->

# Show running tool progress in the chat panel for every provider

## Reproduction

1. In the VS Code insrc chat, start a turn that runs a long tool call (for example a Bash command that takes several minutes), once with each provider: Claude CLI, Codex CLI and Vibe.
2. Watch the chat while the tool runs.

Observed:
- Claude (2026-12-12, session mxk09858-urwkjt, a 580-second `curl` and a 37 GB background model pull): the chat showed the tool-call row and then a generic "thinking" state for minutes, with no elapsed time, no description and no sign of background tasks starting or finishing, in the window that started the turn as well. The user concluded the session was stuck. Meanwhile the CLI's session output held a `tool_progress` heartbeat about every 30 seconds (tool name, elapsed seconds, description, tool_use_id) and `system` `task_started` / `task_updated` / `task_notification` / `background_tasks_changed` events.
- Codex: a running command shows no row at all until it finishes. A recent Codex session output (mx9xzsge-yx9jqr) holds 269 `item.started` lines, none of which reached the chat, and no periodic progress events.
- Vibe: not yet observed. Whether Vibe reports a tool when it starts, or any progress while it runs, has not been captured.

Expected, for every provider: a tool call shows a running row from the moment it starts, with an elapsed time that keeps advancing even when the provider sends no heartbeat, plus the provider's own description or progress where it sends one; background tasks starting, updating and finishing are visible.

## Root cause

Each provider's stream mapper in `vscode-plugin/src/chat/cli-adapter.ts` drops the signals that would show a tool is running:
- Claude: every `system` envelope except `permission_denied` becomes one generic `{ kind: 'status', phase: 'thinking' }` (`vscode-plugin/src/chat/cli-adapter.ts:846`, `vscode-plugin/src/chat/cli-adapter.ts:883`), losing the task subtype and description. Unrecognised envelopes, including `tool_progress`, reach the fall-through commented "ignored noise" (`vscode-plugin/src/chat/cli-adapter.ts:982`) and produce nothing.
- Codex: the mapper says it maps only the events it normalises and ignores the rest (`vscode-plugin/src/chat/cli-adapter.ts:1063`). Tool rows come only from `item.completed` (`vscode-plugin/src/chat/cli-adapter.ts:1070`, `vscode-plugin/src/chat/cli-adapter.ts:1106`). `item.started` appears only in a comment (`vscode-plugin/src/chat/cli-adapter.ts:1084`) and is never mapped, so a running command has no row until it ends.
- Vibe: an `effect` row becomes a tool-call (`vscode-plugin/src/chat/cli-adapter.ts:1252`) and a tool-result only on a terminal status (`vscode-plugin/src/chat/cli-adapter.ts:1273`); other row types are noise (`vscode-plugin/src/chat/cli-adapter.ts:1285`). Its start and progress behaviour is unverified.
The panel can display progress through its push path: `appendEvent` (`vscode-plugin/src/chat/chat-panel.ts:3658-3672`) turns a `status` event into turn progress via `setTurnProgress` (`vscode-plugin/src/chat/session-store.ts:207-215`) with a label from `markerFor` (`vscode-plugin/src/chat/markers.ts:46-112`). Nothing more specific than "thinking" ever reaches it, and the panel has no notion of a tool that is still running.

## Fix intent

Make a running tool call visibly alive in the chat, the same way for every provider, through the existing push path:
- A tool call shows a running row from the moment the provider reports it started (Claude `tool_use`, Codex `item.started`, and whatever Vibe reports, once captured), and that row is completed by the matching result.
- The running row shows an elapsed time that keeps advancing even when the provider sends no heartbeat.
- Where a provider sends progress (Claude `tool_progress` heartbeats and `system` background task events), its description and progress appear in the chat instead of a generic "thinking".
Constraints: the panel stays push only (nothing is read back from session output files); any `TurnEvent` contract change is additive and pinned by the protocol contract; progress ticks do not add transcript rows or trigger a session save on every tick; existing completed-row, result and approval behaviour is unchanged for every provider. Vibe's start and progress events are captured from a live run before its mapping is changed. Out of scope: the daemon task-progress epic (EPIC-206db3426ffd4428 s5/s6/s7) and the orphaned-CLI / session-lock behaviour. This record supersedes the Claude-only draft ISSUE-eec7696bfe221265.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:846` — "if (type === 'system') {"
- **[[c2]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:883` — "return [{ kind: 'status', turnId, phase: 'thinking' }];"
- **[[c3]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:982` — "// rate_limit_event and any other envelope: ignored noise."
- **[[c4]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1063` — "// codex exec --json emits item/thread events; map the ones we normalize, ignore the rest."
- **[[c5]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1070` — "if (type === 'item.completed' || type === 'agent_message') {"
- **[[c6]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1084` — "// and an `arguments` object, reported on item.started AND item.completed, even when the call"
- **[[c7]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1106` — "if (itemType === 'command_execution' || itemType === 'tool_call') {"
- **[[c8]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1252` — "if (type === 'effect') {"
- **[[c9]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1273` — "if (status === 'completed' || status === 'failed' || status === 'cancelled' || status === 'skipped') {"
- **[[c10]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:1285` — "if (type !== 'message') return []; // anything else: noise"
- **[[c11]]** `code` `vscode-plugin/src/chat/chat-panel.ts:3658-3672` — "appendEvent(s: ChatSession, ev: TurnEvent, info = false): number | undefined"
- **[[c12]]** `code` `vscode-plugin/src/chat/session-store.ts:207-215` — "setTurnProgress(session: ChatSession, next: TurnProgress | undefined): boolean"
- **[[c13]]** `code` `vscode-plugin/src/chat/markers.ts:46-112` — "markerFor(event: TurnEvent): MarkerLine | null"
- **[[c14]]** `code` `vscode-plugin/src/chat/protocol-contract.ts:51` — "{ kind: 'status', turnId: 't', phase: 'thinking' },"
- **[[c15]]** `analyze-bundle` `insrc_analyze_step pass 1: claude parser system/tool_progress mapping and status -> setTurnProgress path (search.text, symbol.locate, usage.example, test.locate)`
- **[[c16]]** `analyze-bundle` `insrc_analyze_step pass 2: codex item.started/item.completed handling and vibe effect branch in vscode-plugin/src/chat/cli-adapter.ts (search.text, complete)`
- **[[c17]]** `stakeholder` `User report 2026-12-12: the Claude session looked stuck in both the originating and the new window; the chat panel is push only; the fix must cover all providers.`
- **[[c18]]** `stakeholder` `Diagnosis observation 2026-12-12: event-type counts read from /home/subho/.insrc/chat-output/mxk09858-urwkjt.ndjson (claude tool_progress and system task events) and /home/subho/.insrc/chat-output/mx9xzsge-yx9jqr.ndjson (codex: 269 item.started, 390 item.completed, no progress events); no local vibe stream sample was found.`
