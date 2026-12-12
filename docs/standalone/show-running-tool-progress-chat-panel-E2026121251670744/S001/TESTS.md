<!-- insrc:artifact TESTS-516707441b5dc636-s1 -->

# Tests: 516707441b5dc636 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 26 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-12T10:39:16.571Z on commit `d8d081c71`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: TURN_EVENT_KINDS includes tool-progress alongside every prior kind and contractTurnEvents pins one example per kind**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636: 'tool-progress' is in TURN_EVENT_KINDS alongside every prior kind and the contract pins one example per kind | `vscode-plugin/src/chat/__tests__/stream-events.test.ts` |
| pass | every existing TurnEvent kind still constructs with its original shape (no shape drift, k2) | `vscode-plugin/src/chat/__tests__/stream-events.test.ts` |

**unit: markerFor returns null for tool-progress in the host mapper and the webview mirror**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636: markerFor returns null for tool-progress in the host mapper and the webview mirror | `vscode-plugin/src/chat/__tests__/markers.test.ts` |
| pass | ISSUE-516707441b5dc636: a tool-progress event is live-only — rowForEvent writes no transcript row for it | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` | 0 | 320 | 12.2 s |  |
| `vscode-plugin/src/chat/__tests__/markers.test.ts` | 0 | 14 | 0.6 s |  |
| `vscode-plugin/src/chat/__tests__/stream-events.test.ts` | 0 | 8 | 0.6 s |  |

## t2

Run at 2026-12-12T10:42:58.789Z on commit `287f0731e`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: decoder checkpoint snapshot carries startedCalls and taskCalls and a decoder restored from it holds them**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t2: the decoder checkpoint snapshot carries startedCalls and taskCalls and a decoder restored from it holds them | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |

**integration: detached observer checkpoint carries startedCalls and taskCalls across a resumed pass like toolCommands**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t2: the detached observer checkpoint carries startedCalls and taskCalls across a resumed pass like toolCommands | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |
| pass | E202611031bd72813:S001 t5: a budget boundary between tool_use and tool_result keeps the command/edit-path correlation — the checkpoint carries toolCommands/editPaths and the resumed pass restores them into the decoder | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` | 0 | 321 | 12.4 s |  |
| `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` | 0 | 1 | 0.8 s |  |

## t3

Run at 2026-12-12T10:45:41.880Z on commit `4cd33c34e`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: claude tool_progress maps to tool-progress keyed by parent_tool_use_id with elapsedMs and description**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t3: claude tool_progress maps to tool-progress keyed by parent_tool_use_id with elapsedMs and description | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |

**unit: claude task_started / task_updated / task_notification map to background and terminal tool-progress**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t3: claude task_started / task_updated / task_notification map to background and terminal tool-progress | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |

**unit: claude permission_denied and other system subtypes are unchanged and id-less lines emit nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t3: claude permission_denied and other system subtypes are unchanged and id-less lines emit nothing | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` | 0 | 4 | 0.8 s |  |

## t4

Run at 2026-12-12T12:52:04.936Z on commit `29dc6f290`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: codex item.started draws the tool-call and the matching item.completed yields only the result**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t4: codex item.started draws the tool-call and the matching item.completed yields only the result | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |

**unit: codex item.completed without a start, file_change and mcp present declaration keep their mapping**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t4: codex item.completed without a start, file_change and mcp present declaration keep their mapping | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |
| pass | the pinned real Codex capture maps to exactly one tool-call event with present set to the declared documents, though the CLI reports the mcp_tool_call on both its started and completed items | `vscode-plugin/src/chat/__tests__/cli-adapter.test.ts` |

**unit: codex decoder restored with startedCalls emits no duplicate row**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t4: codex decoder restored with startedCalls emits no duplicate row | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |

**unit: vibe completed effect still maps to tool-call plus tool-result**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t4: vibe completed effect still maps to tool-call plus tool-result | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` | 0 | 8 | 0.8 s |  |
| `vscode-plugin/src/chat/__tests__/cli-adapter.test.ts` | 0 | 121 | 2.1 s |  |

## t5

Run at 2026-12-12T12:54:47.361Z on commit `7ad10c710`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: chat-panel tool-progress adds no transcript row and same-description heartbeats save once**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t5: chat-panel tool-progress adds no transcript row and same-description heartbeats save once | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**integration: chat-panel new tool description updates the turn progress label**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t5: chat-panel new tool description updates the turn progress label | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` | 0 | 323 | 12.4 s |  |

## t6

Run at 2026-12-12T13:07:23.846Z on commit `23c52bfc3`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: live tool row shows a running chip whose elapsed time advances each second**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t6: live tool row shows a running chip whose elapsed time advances each second | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | ISSUE-516707441b5dc636 t6: an informational notice during a turn does not end a live running row | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**integration: paired result replaces the running chip with the final duration and stops ticking**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t6: paired result replaces the running chip with the final duration and stops ticking | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | ISSUE-516707441b5dc636 t6: the running ticker is cleared when no live row runs, a row evicted past the 32-row bound is ended, and a session restore ends every run | `vscode-plugin/src/chat/__tests__/render-registry.test.ts` |
| pass | ISSUE-516707441b5dc636 t6: rendering an older page (its user and done rows) does not end a live running row, which still shows its final duration when its result pairs | `vscode-plugin/src/chat/__tests__/render-registry.test.ts` |

**integration: turn end stops a still-running row and replayed rows never show a chip**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t6: turn end stops a still-running row and replayed rows never show a chip | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | ISSUE-516707441b5dc636 t6: the running ticker is cleared when no live row runs, a row evicted past the 32-row bound is ended, and a session restore ends every run | `vscode-plugin/src/chat/__tests__/render-registry.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` | 0 | 65 | 1.3 s |  |
| `vscode-plugin/src/chat/__tests__/render-registry.test.ts` | 0 | 91 | 0.6 s |  |

## t7

Run at 2026-12-12T13:10:36.778Z on commit `24640761e`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: tool-progress corrects a row's elapsed time and shows the description; unknown callId draws nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t7: tool-progress corrects a row's elapsed time and shows the description; unknown callId draws nothing | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**integration: background task chip on a paired row ticks until completed progress and stops at turn end**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ISSUE-516707441b5dc636 t7: background task chip on a paired row ticks until completed progress and stops at turn end | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` | 0 | 67 | 1.3 s |  |

## t8

Run at 2026-12-12T13:20:07.436Z on commit `955f45ad7`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: installed extension shows running rows for Claude and Codex and the unchanged turn bar for Vibe**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/show-running-tool-progress-chat-panel-E2026121251670744/evidence/installed-extension-smoke.md (commit 955f45ad7); user observation in chat 2026-12-12: "claude and codex rows tick, vibe unchanged"
