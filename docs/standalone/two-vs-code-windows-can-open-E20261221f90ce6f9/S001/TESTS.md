<!-- insrc:artifact TESTS-f90ce6f9ae6ea9c2-s1 -->

# Tests: f90ce6f9ae6ea9c2 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 19 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-21T08:41:35.151Z on commit `8020c6d51`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: hold is exclusive between two lock instances and returns at once**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | hold is exclusive between two lock instances and returns at once | `vscode-plugin/src/chat/__tests__/chat-lock.test.ts` |
| pass | while one window replaces a stale record another does not, however long it takes | `vscode-plugin/src/chat/__tests__/chat-lock.test.ts` |

**unit: the lock stays while any reason remains and its file goes when the last is dropped**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the lock stays while any reason remains and its file goes when the last is dropped | `vscode-plugin/src/chat/__tests__/chat-lock.test.ts` |

**unit: a record of a dead or reused host pid is replaced; a live one never is**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a record of a dead or reused host pid is replaced; a live one never is | `vscode-plugin/src/chat/__tests__/chat-lock.test.ts` |
| pass | without a liveness check of its own the lock still tells a reused pid from its holder | `vscode-plugin/src/chat/__tests__/chat-lock.test.ts` |
| pass | a window that dies while replacing a stale record does not leave the chat locked | `vscode-plugin/src/chat/__tests__/chat-lock.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-lock.test.ts` | 0 | 8 | 0.7 s |  |

## t2

Run at 2026-12-21T08:47:10.750Z on commit `fcdfa5447`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: the store refuses to save, evict or repair a chat another instance holds**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the store refuses to save, evict or repair a chat another instance holds | `vscode-plugin/src/chat/__tests__/chat-lock-store.test.ts` |
| pass | a held chat is not copied into the private fallback when its write is refused | `vscode-plugin/src/chat/__tests__/chat-lock-store.test.ts` |
| pass | the extension gives one chat lock to every chat store | `vscode-plugin/src/chat/__tests__/chat-lock-store.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-lock-store.test.ts` | 0 | 3 | 0.7 s |  |

## t3

Run at 2026-12-21T08:54:05.983Z on commit `bce8ba774`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: a second window shows a held chat read-only and every changing message is refused with both files unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a second window shows a held chat read-only and every changing message is refused with both files unchanged | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |
| pass | every webview message is either answered by a read-only chat or listed as changing it | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |
| pass | switching chats or closing the tab gives the shown chat up, hiding the tab does not | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` | 0 | 5 | 0.8 s |  |

## t4

Run at 2026-12-21T09:04:45.042Z on commit `4086a65bc`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: switching away keeps the lock while a turn runs or a message is queued, then releases it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | switching away keeps the lock while a turn runs or a message is queued, then releases it | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |
| pass | a reloaded window holds the chats of its pending messages again, and only those | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |
| pass | a followed turn keeps the chat held until its process exits, although following it fails | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |
| pass | a queued message that fails releases the chat, and so does dismissing it | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |

**integration: the detached-turn observer and a queued run act only on a chat the window holds**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the detached-turn observer and a queued run act only on a chat the window holds | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` | 0 | 10 | 1.7 s |  |

## t5

Run at 2026-12-21T09:22:59.608Z on commit `f2ee0a9c7`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: the webview shows the notice and disables chat-changing controls while read-only and restores them**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the webview shows the notice and disables chat-changing controls while read-only and restores them | `vscode-plugin/src/chat/__tests__/chat-lock-view.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-lock-view.test.ts` | 0 | 68 | 1 s |  |

## t6

Run at 2026-12-21T09:42:57.565Z on commit `dee201b5d`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: a viewer follows the holder's new rows and becomes writable after the holder releases**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a viewer follows the holder's new rows and becomes writable after the holder releases | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |

**smoke: open the same chat in two windows: the second is read-only, then writable after the first switches away**

Reported by the builder, not run by the gate: **pass**. Evidence: Tried by the user on 2026-12-21 in two real VS Code windows with a test package built from commit dee201b5d. Asked (1) whether, with both windows on the same chat, the second showed the 'open in another window' line and stopped them from sending, and (2) whether after they switched the first window to another chat the second became writable by itself. The user's answer in full: '1. yes, 2. yes, only when there was no active turn'. With a turn active the first window keeps the lock until it ends, as the design states.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` | 0 | 11 | 1.8 s |  |
