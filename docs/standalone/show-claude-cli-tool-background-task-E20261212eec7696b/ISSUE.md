<!-- insrc:artifact ISSUE-eec7696bfe221265 -->

# Show Claude CLI tool and background-task progress in the chat panel

## Reproduction

1. In the VS Code insrc chat, using the Claude CLI, ask for work that runs a long tool call, for example a Bash command that takes several minutes (a model download or a `curl` with a 580-second timeout), or one the agent starts as a background task.
2. Watch the chat while the tool runs.

Observed (2026-12-12, session mxk09858-urwkjt): the chat shows the tool-call row and then a generic "thinking" state for many minutes, with no elapsed time, no description of what is running and no sign of background tasks starting or finishing. This happens in the window that started the turn as well. The user concluded the session was stuck, although the CLI was reporting progress the whole time: its session output holds a `tool_progress` heartbeat about every 30 seconds (tool name, elapsed seconds, description, tool_use_id) and `system` `task_started` / `task_updated` / `task_notification` / `background_tasks_changed` events with descriptions.

Expected: while a tool runs, its row shows that it is still running, how long it has run and what it is doing; background tasks starting, updating and finishing are visible in the chat.

## Root cause

The Claude stream parser in `vscode-plugin/src/chat/cli-adapter.ts` discards this information before it reaches the panel. Every `system` envelope except `permission_denied` is mapped to one generic `{ kind: 'status', phase: 'thinking' }` (`vscode-plugin/src/chat/cli-adapter.ts:846` and `vscode-plugin/src/chat/cli-adapter.ts:883`), so the task subtype and description are lost. Envelopes the parser does not recognise, including `tool_progress`, reach the final fall-through commented "rate_limit_event and any other envelope: ignored noise" (`vscode-plugin/src/chat/cli-adapter.ts:982`, documented in the file header at `vscode-plugin/src/chat/cli-adapter.ts:26`) and produce no event. No code under `vscode-plugin/src/chat` handles `tool_progress`. The panel's push path can carry a progress label: `appendEvent` (`vscode-plugin/src/chat/chat-panel.ts:3658-3672`) turns a `status` event into turn progress through `setTurnProgress` (`vscode-plugin/src/chat/session-store.ts:207-215`) with a label from `markerFor` (`vscode-plugin/src/chat/markers.ts:46-112`). It never receives anything more specific than "thinking", because the adapter dropped it.

## Fix intent

Carry the Claude CLI's existing progress signals through the existing push path, so a long-running tool call or background task is visibly alive:
- A running tool call shows its elapsed time and the description from the CLI's `tool_progress` heartbeats, tied to the matching tool-call row.
- Background task start, update and completion (`system` task events) appear in the chat with their description, instead of collapsing to a generic "thinking".
The panel stays push only: nothing is read back from the session output file. Any change to the `TurnEvent` contract stays additive and is pinned by the protocol contract. Heartbeats must not flood the saved transcript with rows or cause a session save on every tick. Other providers' event mappings are unchanged. Out of scope: the daemon task-progress epic (EPIC-206db3426ffd4428 s5/s6/s7) and the orphaned-CLI / session-lock behaviour.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:846` — "if (type === 'system') {"
- **[[c2]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:883` — "return [{ kind: 'status', turnId, phase: 'thinking' }];"
- **[[c3]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:982` — "// rate_limit_event and any other envelope: ignored noise."
- **[[c4]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:26` — "{type:'rate_limit_event'|...}             — ignored noise"
- **[[c5]]** `code` `vscode-plugin/src/chat/chat-panel.ts:3658-3672` — "appendEvent(s: ChatSession, ev: TurnEvent, info = false): number | undefined"
- **[[c6]]** `code` `vscode-plugin/src/chat/session-store.ts:207-215` — "setTurnProgress(session: ChatSession, next: TurnProgress | undefined): boolean"
- **[[c7]]** `code` `vscode-plugin/src/chat/markers.ts:46-112` — "markerFor(event: TurnEvent): MarkerLine | null"
- **[[c8]]** `code` `vscode-plugin/src/chat/protocol-contract.ts:51` — "{ kind: 'status', turnId: 't', phase: 'thinking' },"
- **[[c9]]** `analyze-bundle` `insrc_analyze_step: claude parser tool_progress/system mapping and status -> setTurnProgress path (search.text e1, symbol.locate e2, usage.example e3, test.locate e4)`
- **[[c10]]** `stakeholder` `User report 2026-12-12: the session looked stuck in both the originating and the new window; the chat panel is push only and never pulls from the session file.`
