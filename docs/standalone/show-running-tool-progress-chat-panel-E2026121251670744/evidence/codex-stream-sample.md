# Codex exec --json sample (session mx9xzsge-yx9jqr)

Excerpt read 2026-12-12 for ISSUE-516707441b5dc636: a `command_execution` item's `item.started` (dropped by the adapter today) and its `item.completed`. Command text and output redacted; structure preserved.

```
{"type": "item.started", "item": {"id": "item_1", "type": "command_execution", "command": "<command redacted>", "aggregated_output": "", "exit_code": null, "status": "in_progress"}}
{"type": "item.completed", "item": {"id": "item_1", "type": "command_execution", "command": "<command redacted>", "aggregated_output": "<output redacted>", "exit_code": 0, "status": "completed"}}
{"type": "item.started", "item": {"id": "item_2", "type": "command_execution", "command": "<command redacted>", "aggregated_output": "", "exit_code": null, "status": "in_progress"}}
{"type": "item.completed", "item": {"id": "item_2", "type": "command_execution", "command": "<command redacted>", "aggregated_output": "<output redacted>", "exit_code": 0, "status": "completed"}}
```
