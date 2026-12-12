# Vibe streaming capture (vibe 3.2.3, `vibe -p --output streaming`)

Captured 2026-12-12 for ISSUE-516707441b5dc636. Prompt: run `sleep 75; echo done` with the bash tool. Tools limited to bash; auto-approve; caps 4 turns / $0.25 / 240 s.

Each row: local wall-clock time the line arrived on stdout, then the line (long strings trimmed).

Finding: no line arrives while the tool runs. The `effect` row is streamed once, already `completed`, when the command ends (15:38:23); its `createdAt` (start) and `updatedAt` (end) are 75 s apart. Vibe gives no start or progress signal on the stream.

```
15:37:05.399	{"type": "message", "createdAt": 1797070025357, "updatedAt": 1797070025357}
15:37:08.113	{"type": "reasoning", "createdAt": 1797070028103, "updatedAt": 1797070028103}
15:38:23.209	{"type": "effect", "createdAt": 1797070028103, "updatedAt": 1797070103192, "toolCallId": "bGIgTygkK", "title": "file_system.bash", "state": {"status": "completed", "durationMs": 0.0}, "detail": {"toolName": "file_system.bash", "input": {"command": "sleep 75; echo done"}}}
15:38:24.176	{"type": "reasoning", "createdAt": 1797070104161, "updatedAt": 1797070104161}
15:38:24.179	{"type": "message", "createdAt": 1797070104161, "updatedAt": 1797070104161}
```
