<!-- insrc:artifact TESTS-2737080fb55fb7d5-s1 -->

# Tests: 2737080fb55fb7d5 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 37 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

## t1

Run at 2026-12-29T10:19:35.371Z on commit `61183ca2b`. Tests check: **passed**. 21 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: conversation.handover: one completion through the handover role, oldest input dropped at the model limit, output capped, missing parameters and empty answers refused, nothing stored**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | conversation.handover: returns the context from one tool-less completion of the handover role | `src/daemon/__tests__/conversation-handover.test.ts` |
| pass | conversation.handover: drops the oldest input at the model limit | `src/daemon/__tests__/conversation-handover.test.ts` |
| pass | conversation.handover: caps the context at 16,000 characters | `src/daemon/__tests__/conversation-handover.test.ts` |
| pass | conversation.handover: refuses missing parameters, an unregistered repo, a model failure and an empty answer | `src/daemon/__tests__/conversation-handover.test.ts` |
| pass | conversation.handover: writes nothing | `src/daemon/__tests__/conversation-handover.test.ts` |
| pass | claude complete: noTools switches the CLI's tools off | `src/agent/providers/__tests__/cli-no-tools.test.ts` |
| pass | codex complete: noTools switches the CLI's tools off | `src/agent/providers/__tests__/cli-no-tools.test.ts` |
| pass | claude complete: a failed noTools call keeps none of its output | `src/agent/providers/__tests__/cli-no-tools.test.ts` |
| pass | codex complete: a failed noTools call keeps none of its output | `src/agent/providers/__tests__/cli-no-tools.test.ts` |
| pass | claude complete: internalRetry false runs the CLI once on a transient failure | `src/agent/providers/__tests__/cli-no-tools.test.ts` |
| pass | codex complete: internalRetry false runs the CLI once on a transient failure | `src/agent/providers/__tests__/cli-no-tools.test.ts` |
| pass | vibe complete: internalRetry false runs the CLI once on a transient failure | `src/agent/providers/__tests__/cli-no-tools.test.ts` |
| pass | claude complete: an error reported with a normal exit is a failure for a noTools call, not its answer | `src/agent/providers/__tests__/cli-no-tools.test.ts` |
| pass | vibe complete: a run that did not finish is a failure for a noTools call, not its answer | `src/agent/providers/__tests__/cli-no-tools.test.ts` |
| pass | vibe complete: noTools turns session logging off for that process only | `src/agent/providers/__tests__/cli-no-tools.test.ts` |
| pass | OllamaProvider: complete() with internalRetry false asks the model once on a transient failure | `src/agent/providers/__tests__/ollama-model-call-failure.test.ts` |

**unit: conversation.handover is listed in the method-class table and the repo-call audit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | conversation.handover is listed in the method-class table and the repo-call audit | `src/daemon/__tests__/conversation-handover.test.ts` |
| pass | coverage: the method set equals the keys of the constructed rpcHandlers and streamHandlers after all merges, failing on a missing or a stale entry | `src/daemon/threads/__tests__/method-class.test.ts` |
| pass | every role id is unique | `src/config/__tests__/role-taxonomy.test.ts` |
| pass | every descriptor carries a valid tier + criticality | `src/config/__tests__/role-taxonomy.test.ts` |
| pass | sync-manifest-catalog.test.ts: the committed manifest is in sync, and the script is idempotent on a stale copy | `vscode-plugin/src/config/__tests__/sync-manifest-catalog.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/agent/providers/__tests__/cli-no-tools.test.ts` | 0 | 10 | 0.8 s |  |
| `src/agent/providers/__tests__/ollama-model-call-failure.test.ts` | 0 | 9 | 5.4 s |  |
| `src/config/__tests__/role-taxonomy.test.ts` | 0 | 10 | 0.2 s |  |
| `src/daemon/__tests__/conversation-handover.test.ts` | 0 | 6 | 1 s |  |
| `src/daemon/threads/__tests__/method-class.test.ts` | 0 | 10 | 1.3 s |  |
| `vscode-plugin/src/config/__tests__/sync-manifest-catalog.test.ts` | 0 | 4 | 1.5 s |  |

## t2

Run at 2026-12-30T07:09:24.250Z on commit `9f568da47`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Handover source: newest rows up to the size limit in time order, tool output shortened, markers left out, an oversize newest row keeps its end, an empty chat yields nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Handover source: newest rows up to the size limit in time order, tool output shortened, markers left out, an oversize newest row keeps its end, an empty chat yields nothing | `vscode-plugin/src/chat/__tests__/handover-source.test.ts` |

**unit: Handover source: only the rows needed are read from a long chat**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Handover source: only the rows needed are read from a long chat | `vscode-plugin/src/chat/__tests__/handover-source.test.ts` |

**unit: Setting: values outside the range are clamped**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Setting: values outside the range are clamped | `vscode-plugin/src/chat/__tests__/handover-source.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/handover-source.test.ts` | 0 | 3 | 0.5 s |  |

## t3

Run at 2026-12-30T14:30:34.711Z on commit `3beb98a64`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: Panel: a locked chat offers the button and an ordinary chat does not**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Panel: the Start new chat button shows with a read-only chat only, says what it is doing and posts handover-start | `vscode-plugin/src/chat/__tests__/chat-lock-view.test.ts` |
| pass | Panel: a locked chat with nothing to hand over says so, and a writable chat ignores the message | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: Panel: pressing it opens a new chat with the old chat's provider and mode, sends the note and context as an ordinary message, titles it and leaves the old chat unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Panel: pressing it opens a new chat with the old chat's provider and mode, sends the note and context as an ordinary message, titles it and leaves the old chat unchanged | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: Panel: the new chat takes the old chat's model and effort, and neither with another CLI, when the chat stores none, or for a model the CLI no longer lists**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Panel: the new chat takes the old chat's model and effort, and neither with another CLI, when the chat stores none, or for a model the CLI no longer lists | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: Panel: a press while the model list is not loaded makes no chat and no model call when the new chat would take a saved model or effort, and goes ahead when it would not**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Panel: a press while the model list is not loaded makes no chat and no model call when the new chat would take a saved model or effort, and goes ahead when it would not | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: Panel: a handover through the session-lease queue runs the message once and saves the new chat**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Panel: a handover through the session-lease queue runs the message once and saves the new chat | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: Panel: a chat that becomes writable while the context is being made gets no new chat**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Panel: a chat that becomes writable while the context is being made gets no new chat | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: Panel: a failure makes no chat and offers the button again; a second press while working does nothing; switching chats drops the result**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Panel: a failure makes no chat and offers the button again; a second press while working does nothing; switching chats drops the result | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**smoke: Window: the button on an earlier chat opens a new chat that replies with a short confirmation and takes no action**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/start-new-chat-from-locked-chat-E202612292737080f/S001/SMOKE.md: the user ticked that the new chat replied with a short confirmation and did nothing else (seen on the build before the t2 and t3 fixes of bfa3c4172 and 9f568da47)

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-lock-view.test.ts` | 0 | 69 | 1 s |  |
| `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` | 0 | 18 | 3.1 s |  |

## t4

Run at 2026-12-29T11:59:53.256Z on commit `beb32a5af`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**unit: Upgrade panel: 'controls' shows the action row, groups and retained list without the sentence, with or without a projection**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Upgrade panel: 'controls' shows the action row, groups and retained list without the sentence, with or without a projection | `vscode-plugin/src/chat/__tests__/qa-migration-ui.test.ts` |

**unit: Upgrade panel: 'status' shows the sentence only and removes controls drawn earlier**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Upgrade panel: 'status' shows the sentence only and removes controls drawn earlier | `vscode-plugin/src/chat/__tests__/qa-migration-ui.test.ts` |

**unit: Upgrade panel: without a part the warning and buttons show as before**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Upgrade panel: without a part the warning and buttons show as before | `vscode-plugin/src/chat/__tests__/qa-migration-ui.test.ts` |

**integration: Panel: a verified upgrade sends 'controls' to a writable chat and 'status' to a locked one, and no part when unverified**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Panel: a verified upgrade sends 'controls' to a writable chat and 'status' to a locked one, and no part when unverified | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: Panel: a locked chat still refuses resume, skip and resend**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Panel: a locked chat still refuses resume, skip and resend | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**smoke: Window: a chat that can be typed in shows the controls without the sentence, and a locked chat shows the sentence without controls**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/start-new-chat-from-locked-chat-E202612292737080f/S001/SMOKE.md: the user ticked both checks

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` | 0 | 15 | 2.4 s |  |
| `vscode-plugin/src/chat/__tests__/qa-migration-ui.test.ts` | 0 | 4 | 0.6 s |  |
