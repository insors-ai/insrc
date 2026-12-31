# Vibe tool-start sources (vibe 3.2.9, captured 2026-12-31)

Prompt in both runs: run `sleep 20 && echo done-sleeping` with the bash tool, then report the output.

## Headless stream (`vibe -p <prompt> --output streaming --auto-approve`)

Still silent while the tool runs. Lines by arrival time (seconds from launch):

| t | line id |
|---|---|
| 2.71 | message-… (user prompt) |
| 4.13 | reasoning-… |
| 24.22 | effect-… (the bash call, already completed) |
| 25.64 | reasoning-… |
| 25.65 | assistant-… |

No line arrives between 4.13 s and 24.22 s, so the headless stream cannot drive a running row. Same result as 3.2.3 (ISSUE-516707441b5dc636 evidence).

## ACP mode (`vibe-acp`, JSON-RPC over stdio)

Driven by a scripted client: `initialize` → `session/new` → `session/prompt`; each `session/request_permission` answered `allow_once`.

| t | message |
|---|---|
| 6.96 | `session/update` `tool_call` toolCallId `effect-c2e2531f-…`, title "bash: sleep 20 && echo done-sleeping", kind `execute`, status **`in_progress`**, rawInput |
| 6.98 | `session/request_permission` for that toolCallId (client must answer; options allow_once / …) |
| 27.07 | `tool_call_update` status `in_progress`, content "done-sleeping\n" |
| 27.08 | `tool_call_update` status **`completed`**, rawOutput {stdout, stderr, …} |
| 28.16 | `session/prompt` result `stopReason: end_turn` |

Findings:
- ACP announces the tool call ~20 s before it completes, with the same `effect-<uuid>` id the headless journal uses.
- ACP needs the client to answer permission requests; headless `--auto-approve` / `--approval-policy` has no direct equivalent on the command line, so the client must map the chat's approval mode to permission answers.
- `initialize` reports `loadSession: true` and session list/delete/fork capabilities.

## Session journal (`~/.vibe/logs/session/unified/<sessionId>/journal/*.jsonl`) during a headless run

Store format from `CURRENT`: `mistral.vibe.unified-session-store/v1`, `store_format_minor` 10 (internal, undocumented). A watcher polled the journal every 0.2 s during the same headless prompt:

| t | source | event |
|---|---|---|
| 1.86 | stdout | message-… (first line; carries `sessionId`) |
| 2.00 | journal | command_reserved; action_intent completion 716473f5 |
| 3.61 | journal | **action_intent tool 0b72c944** (bash call, before it runs) |
| 23.57 | stdout | effect-0b72c944-… (completed) |
| 23.69 | journal | action_result 0b72c944 |

Findings:
- The journal records the tool intent ~20 s before the stdout `effect`, keyed by the same id (`action_id` = the uuid in `effect-<uuid>`).
- The session id is known from the first stdout line, before any tool starts, so the journal directory can be located in time.
- The format is internal to Vibe and can change between versions; a reader must check `store_format`/minor and fall back to today's behaviour.

## Matching a journal intent to the stdout `effect` line

From a second headless run (`sleep 2 && echo ok`):

| field | stdout `effect` line | journal `action_intent` (kind tool) `payload.request` |
|---|---|---|
| call id (the decoder's `callId`) | `toolCallId`: `ujboNDU5m` | `call_id` |
| line / action id | `id`: `effect-<action_id>` | `action_id` |
| tool name | `detail.toolName`: `file_system.bash` | `call.name`: `file_system.bash` |
| command | `detail.input.command` | `call.arguments.command` (plus `timeout_seconds`) |
| turn | `turnId` on every stdout line | `turn_id` |

So a journal intent carries everything the decoder's `tool-call` event uses (tool, callId, command, MCP name, `insrc_present` documents), keyed by the same call id, and can be scoped to the current turn by `turn_id`.

## Raw ACP capture (first 300 chars per line)

```
   0.00 -> {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": 1, "clientCapabilities": {"fs": {"readTextFile": false, "writeTextFile": false}, "terminal": false}}}
   1.43 <- {"jsonrpc": "2.0", "id": 1, "result": {"protocolVersion": 1, "agentCapabilities": {"loadSession": true, "promptCapabilities": {"image": true, "audio": false, "embeddedContext": true}, "mcpCapabilities": {"http": true, "sse": false}, "sessionCapabilities": {"list": {}, "delete": {}, "fork"
   1.50 -> {"jsonrpc": "2.0", "id": 2, "method": "session/new", "params": {"cwd": "/tmp/claude-1000/s/730766918956/scratchpad/vibe-acp-cwd", "mcpServers": []}}
   5.12 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"used": 0, "size": 400000, "_meta": {"steps": 0, "promptTokens": 0, "completionTokens": 0, "cachedTokens": 0, "totalTokens": 0, "tokensPerSecond": 0.0, "lastTurnDurati
   5.12 <- {"jsonrpc": "2.0", "id": 2, "result": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "modes": {"currentModeId": "accept-edits", "availableModes": [{"id": "ask", "name": "Ask", "description": "Requires approval for tool executions"}, {"id": "accept-edits", "name": "Accept Edits", "d
   5.20 -> {"jsonrpc": "2.0", "id": 3, "method": "session/prompt", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "prompt": [{"type": "text", "text": "Run the shell command `sleep 20 && echo done-sleeping` using your bash tool, then tell me its output in one line."}]}}
   5.22 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"availableCommands": [{"name": "compact", "description": "Compact conversation history by summarizing. Optionally pass instructions to guide the summary", "input": {"h
   5.30 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"title": "Run the shell command `sleep 20 && echo done-sleeping` using your bash tool, then tell me its output in one line.", "updatedAt": "2026-12-31T04:52:17.008000+
   5.30 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"used": 0, "size": 400000, "_meta": {"steps": 1, "promptTokens": 0, "completionTokens": 0, "cachedTokens": 0, "totalTokens": 0, "tokensPerSecond": 0.0, "lastTurnDurati
   6.50 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": "The user wants me", "type": "text"}, "messageId": "reasoning-ab2f1b92-4db4-5982-b359-2350f0e9fcd8-0", "sessionUpdate": "agent_thought_chunk"}}}
   6.50 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"used": 0, "size": 400000, "_meta": {"steps": 1, "promptTokens": 0, "completionTokens": 0, "cachedTokens": 0, "totalTokens": 0, "tokensPerSecond": 0.0, "lastTurnDurati
   6.58 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": " to run a shell command `sleep 20 && echo done-sleeping` using the bash tool, then report output", "type": "text"}, "messageId": "reasoning-ab2f1b
   6.65 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": " in one line. Straightforward. Call", "type": "text"}, "messageId": "reasoning-ab2f1b92-4db4-5982-b359-2350f0e9fcd8-0", "sessionUpdate": "agent_th
   6.74 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": " bash with timeout > 20s, e", "type": "text"}, "messageId": "reasoning-ab2f1b92-4db4-5982-b359-2350f0e9fcd8-0", "sessionUpdate": "agent_thought_ch
   6.83 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": ".g. 60.", "type": "text"}, "messageId": "reasoning-ab2f1b92-4db4-5982-b359-2350f0e9fcd8-0", "sessionUpdate": "agent_thought_chunk"}}}
   6.96 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"toolCallId": "effect-c2e2531f-870f-52be-ad72-a398dbbbca1b", "title": "bash: sleep 20 && echo done-sleeping", "kind": "execute", "status": "in_progress", "rawInput": {
   6.96 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"used": 16670, "size": 400000, "_meta": {"steps": 1, "promptTokens": 16593, "completionTokens": 77, "cachedTokens": 0, "totalTokens": 16670, "tokensPerSecond": 0.0, "l
   6.98 <- {"jsonrpc": "2.0", "id": 0, "method": "session/request_permission", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "toolCall": {"toolCallId": "effect-c2e2531f-870f-52be-ad72-a398dbbbca1b"}, "options": [{"optionId": "allow_once", "name": "Allow once", "kind": "allow_once"}
   6.98 -> {"jsonrpc": "2.0", "id": 0, "result": {"outcome": {"outcome": "selected", "optionId": "allow_once"}}}
  27.07 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"toolCallId": "effect-c2e2531f-870f-52be-ad72-a398dbbbca1b", "kind": "execute", "status": "in_progress", "content": [{"content": {"text": "done-sleeping\n", "type": "t
  27.08 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"toolCallId": "effect-c2e2531f-870f-52be-ad72-a398dbbbca1b", "kind": "execute", "status": "completed", "rawOutput": {"stdout": "done-sleeping\n", "stderr": "", "output
  27.90 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": "Output", "type": "text"}, "messageId": "reasoning-012ecb0a-aba2-5c43-a012-0dd7222c0eb8-0", "sessionUpdate": "agent_thought_chunk"}}}
  27.90 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"used": 16670, "size": 400000, "_meta": {"steps": 1, "promptTokens": 16593, "completionTokens": 77, "cachedTokens": 0, "totalTokens": 16670, "tokensPerSecond": 0.0, "l
  27.92 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": ": done", "type": "text"}, "messageId": "reasoning-012ecb0a-aba2-5c43-a012-0dd7222c0eb8-0", "sessionUpdate": "agent_thought_chunk"}}}
  27.99 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": "-sleeping,", "type": "text"}, "messageId": "reasoning-012ecb0a-aba2-5c43-a012-0dd7222c0eb8-0", "sessionUpdate": "agent_thought_chunk"}}}
  28.07 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": " return code 0. One line.", "type": "text"}, "messageId": "reasoning-012ecb0a-aba2-5c43-a012-0dd7222c0eb8-0", "sessionUpdate": "agent_thought_chun
  28.07 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": "Output: `done-sleeping", "type": "text"}, "messageId": "assistant-012ecb0a-aba2-5c43-a012-0dd7222c0eb8", "sessionUpdate": "agent_message_chunk"}}}
  28.07 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"used": 16670, "size": 400000, "_meta": {"steps": 2, "promptTokens": 16593, "completionTokens": 77, "cachedTokens": 0, "totalTokens": 16670, "tokensPerSecond": 0.0, "l
  28.14 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"content": {"text": "` (exit code 0, no stderr).", "type": "text"}, "messageId": "assistant-012ecb0a-aba2-5c43-a012-0dd7222c0eb8", "sessionUpdate": "agent_message_chun
  28.15 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"used": 16748, "size": 400000, "_meta": {"steps": 2, "promptTokens": 33306, "completionTokens": 112, "cachedTokens": 16384, "totalTokens": 33418, "tokensPerSecond": 0.
  28.15 <- {"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "703f374d-e526-05cb-0af0-0eb7a5159d07", "update": {"used": 16748, "size": 400000, "_meta": {"steps": 2, "promptTokens": 33306, "completionTokens": 112, "cachedTokens": 16384, "totalTokens": 33418, "tokensPerSecond": 0.
  28.16 <- {"jsonrpc": "2.0", "id": 3, "result": {"stopReason": "end_turn", "usage": {"totalTokens": 33418, "inputTokens": 33306, "outputTokens": 112, "cachedReadTokens": 16384}}}
  28.60 err "Sentry is attempting to send 2 pending events"
  28.60 err "Waiting up to 2 seconds"
  28.60 err "Press Ctrl-C to quit"
```
