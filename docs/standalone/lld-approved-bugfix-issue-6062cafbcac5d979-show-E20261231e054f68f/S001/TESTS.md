<!-- insrc:artifact TESTS-e054f68f3ee2741c-s1 -->

# Tests: e054f68f3ee2741c s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 25 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-31T05:11:27.109Z on commit `f0378aac0`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Vibe effect lines decode to the pinned events (bash, failed bash, MCP insrc_present)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Vibe effect lines decode to the pinned events (bash, failed bash, MCP insrc_present) | `vscode-plugin/src/chat/__tests__/vibe-tool-call-event.test.ts` |

**unit: vibeToolCallEvent builds the same event from effect input and journal arguments**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | vibeToolCallEvent builds the same event from effect input and journal arguments | `vscode-plugin/src/chat/__tests__/vibe-tool-call-event.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/vibe-tool-call-event.test.ts` | 0 | 2 | 0.6 s |  |

## t2

Run at 2026-12-31T05:24:34.801Z on commit `873673031`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: reader yields tool intents from the 3.2.9 journal and ignores other records**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | reader yields tool intents from the 3.2.9 journal and ignores other records | `vscode-plugin/src/chat/__tests__/vibe-journal.test.ts` |

**unit: reader yields only this turn's intents**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | reader yields only this turn's intents | `vscode-plugin/src/chat/__tests__/vibe-journal.test.ts` |

**unit: reader skips an intent whose result is already in the journal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | reader skips an intent whose result is already in the journal | `vscode-plugin/src/chat/__tests__/vibe-journal.test.ts` |

**unit: reader waits for complete lines and keeps per-file offsets**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | reader waits for complete lines and keeps per-file offsets | `vscode-plugin/src/chat/__tests__/vibe-journal.test.ts` |

**unit: reader ends quietly on unknown format, missing folder and read error**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | reader ends quietly on unknown format, missing folder and read error | `vscode-plugin/src/chat/__tests__/vibe-journal.test.ts` |

**unit: reader stops on abort**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | reader stops on abort | `vscode-plugin/src/chat/__tests__/vibe-journal.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/vibe-journal.test.ts` | 0 | 6 | 1.2 s |  |

## t3

Run at 2026-12-31T05:34:24.477Z on commit `24f58c8ce`. Tests check: **passed**. 12 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: a started Vibe effect yields only its tool-result**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a started Vibe effect yields only its tool-result | `vscode-plugin/src/chat/__tests__/vibe-decoder-state.test.ts` |

**unit: mapLine records vibeTurnId and vibeDoneCalls**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | mapLine records vibeTurnId and vibeDoneCalls | `vscode-plugin/src/chat/__tests__/vibe-decoder-state.test.ts` |

**integration: vibeTurnId, vibeDoneCalls and startedCalls survive the decoder checkpoint**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | vibeTurnId, vibeDoneCalls and startedCalls survive the decoder checkpoint | `vscode-plugin/src/chat/__tests__/vibe-decoder-state.test.ts` |
| pass | ISSUE-6062cafbcac5d979 t3: a reattached Vibe turn restores startedCalls from its decoder state and closes the journal-opened call with only its result | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**integration: replay of a finished Vibe stdout file yields the same events as before**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | replay of a finished Vibe stdout file yields the same events as before | `vscode-plugin/src/chat/__tests__/vibe-decoder-state.test.ts` |
| pass | ISSUE-516707441b5dc636 t2: the decoder checkpoint snapshot carries startedCalls and taskCalls and a decoder restored from it holds them | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |
| pass | ISSUE-516707441b5dc636 t3: claude tool_progress maps to tool-progress keyed by parent_tool_use_id with elapsedMs and description | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |
| pass | ISSUE-516707441b5dc636 t3: claude task_started / task_updated / task_notification map to background and terminal tool-progress | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |
| pass | ISSUE-516707441b5dc636 t3: claude permission_denied and other system subtypes are unchanged and id-less lines emit nothing | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |
| pass | ISSUE-516707441b5dc636 t4: codex item.started draws the tool-call and the matching item.completed yields only the result | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |
| pass | ISSUE-516707441b5dc636 t4: codex item.completed without a start, file_change and mcp present declaration keep their mapping | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |
| pass | ISSUE-516707441b5dc636 t4: codex decoder restored with startedCalls emits no duplicate row | `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` | 0 | 333 | 12.1 s |  |
| `vscode-plugin/src/chat/__tests__/cli-adapter-progress.test.ts` | 0 | 8 | 0.6 s |  |
| `vscode-plugin/src/chat/__tests__/vibe-decoder-state.test.ts` | 0 | 4 | 0.6 s |  |

## t4

Run at 2026-12-31T05:58:25.999Z on commit `63401c555`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: run() yields the journal-started tool-call before the stdout effect, then only its tool-result**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | run() yields the journal-started tool-call before the stdout effect, then only its tool-result | `vscode-plugin/src/chat/__tests__/vibe-journal-race.test.ts` |

**integration: reattached Vibe turn yields only results and re-opens no completed call**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | reattached Vibe turn yields only results and re-opens no completed call | `vscode-plugin/src/chat/__tests__/vibe-journal-race.test.ts` |

**integration: a failing reader leaves the turn's events and outcome unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a failing reader leaves the turn's events and outcome unchanged | `vscode-plugin/src/chat/__tests__/vibe-journal-race.test.ts` |

**integration: the reader is aborted on every loop exit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the reader is aborted on every loop exit | `vscode-plugin/src/chat/__tests__/vibe-journal-race.test.ts` |

**integration: Claude and Codex runs start no journal reader**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Claude and Codex runs start no journal reader | `vscode-plugin/src/chat/__tests__/vibe-journal-race.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/vibe-journal-race.test.ts` | 0 | 5 | 0.9 s |  |
