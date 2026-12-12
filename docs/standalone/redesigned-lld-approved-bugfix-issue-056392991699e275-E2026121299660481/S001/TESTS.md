<!-- insrc:artifact TESTS-99660481453d1482-s1 -->

# Tests: 99660481453d1482 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 21 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-12T05:54:03.026Z on commit `5fd99e426`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: owner marker reader: linux reads only stat and boot_id; a kernel thread (empty cmdline) yields its own start marker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | owner marker reader: linux reads only stat and boot_id; a kernel thread (empty cmdline) yields its own start marker | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**unit: owner marker reader: linux ENOENT and zombie yield undefined; EACCES, blank boot_id and a tick change between reads throw**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | owner marker reader: linux ENOENT and zombie yield undefined; EACCES, blank boot_id and a tick change between reads throw | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**unit: owner marker reader: darwin runs ps with TZ=UTC and LC_ALL=C and returns 'darwin-utc:<lstart>'; absent yields undefined; unparsable while present throws**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | owner marker reader: darwin runs ps with TZ=UTC and LC_ALL=C and returns 'darwin-utc:<lstart>'; absent yields undefined; unparsable while present throws | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**unit: owner marker reader: other platforms and invalid pids throw**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | owner marker reader: other platforms and invalid pids throw | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**live: owner marker reader live: this process and a real kernel thread pid yield linux markers on this host**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | owner marker reader live: this process and a real kernel thread pid yield linux markers on this host | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` | 0 | 15 | 0.9 s |  |

## t2

Run at 2026-12-12T05:56:10.184Z on commit `e19d443be`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: owner identity: parse accepts linux: and darwin-utc: markers and rejects a superseded 'darwin:' marker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | owner identity: parse accepts linux: and darwin-utc: markers and rejects a superseded 'darwin:' marker | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |
| pass | owner identity: format/parse round-trips 'linux:<boot>:<ticks>', splits on first '@', malformed -> no identity | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**unit: processAliveCheck: an identity whose marker kind is rejected behaves as no identity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | processAliveCheck: an identity whose marker kind is rejected behaves as no identity | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**unit: owner marker reader: a kernel thread (empty cmdline) yields its own start marker, so a recorded owner identity on that pid reads departed**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | owner marker reader: a kernel thread (empty cmdline) yields its own start marker, so a recorded owner identity on that pid reads departed | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` | 0 | 18 | 0.9 s |  |

## t3

Run at 2026-12-12T06:06:11.086Z on commit `77a7daf0b`. Tests check: **passed**. 12 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**unit: retained ac1: the observer finalizes a turn whose owner identity departed and leaves a matching owner alone**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat-panel observer: finalizes a detached turn whose owner pid is held by a different live identity (status done, liveTurn cleared, checkpoint advanced) | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |
| pass | chat-panel observer: leaves a detached turn alone while its owner identity still matches | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**unit: retained ac2: the follow gate takes over a departed owner and skips a matching one**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | turn-lifecycle: follow takes over a turn whose owner pid now carries a different identity | `vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts` |
| pass | turn-lifecycle: follow still skips a turn whose owner identity matches a live window | `vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts` |

**unit: retained ac3: a host-only lock with a departed identity is replaced; a legacy lock keeps the bare probe**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | session-lock: a host-only lock (cliPid null) whose hostPid now carries a different identity is replaced as stale | `vscode-plugin/src/chat/__tests__/session-lock.test.ts` |
| pass | session-lock: a legacy lock without hostStartedAt keeps the bare-probe behaviour and parses | `vscode-plugin/src/chat/__tests__/session-lock.test.ts` |

**unit: retained ac4: a legacy liveTurn is finalized only after the grace period**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat-panel observer: a legacy liveTurn (no ownerHostStartedAt) with a verifiably dead CLI is finalized only after the grace period, not before | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**unit: retained ac5/ac6: processAliveCheck legacy calls unchanged, throwing reader alive, identity bound to another pid ignored**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | processAliveCheck: calls without an identity argument behave exactly as before (CLI start-tick path and bare path) | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |
| pass | processAliveCheck: an identity reader that throws yields alive | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |
| pass | processAliveCheck: an identity bound to a different pid is ignored (legacy path) (ac6) | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**unit: retained Stop: a detached turn with a departed owner identity and dead CLI ends without the 'Could not confirm' loop**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat-panel Stop: a detached turn with a departed owner identity and dead CLI ends without the 'Could not confirm' loop | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**unit: retained wiring: hostStartedAt is passed wherever hostPid: process.pid is passed, with the identity-aware isAlive**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | extension wiring: hostStartedAt is passed wherever hostPid: process.pid is passed, with the identity-aware isAlive | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**smoke: plugin build + typecheck passes and a live chat turn and lock carry '<extension host pid>@linux:<boot_id>:<ticks>'**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/redesigned-lld-approved-bugfix-issue-056392991699e275-E2026121299660481/S001/live-smoke-evidence.md (commit 77a7daf0b): raw watcher log of ~/.insrc/chat-locks captured at 11:32:46 while the user's turn ran shows mxk09858-urwkjt.lock with hostPid 1194410 and hostStartedAt '1194410@linux:70778aaf-5db4-4c4c-b294-bf25dae5387a:5524911' (the lock is removed when a turn ends, so it is no longer on disk; the watcher's raw output is also at /tmp/claude-1000/-home-subho-work-dev-insors-insrc/0b873611-cbba-4f27-acb5-98d56c18fc4e/tasks/bg2u1s7hw.output). The followed turn in ~/.insrc/chat-sessions/mx9xzsge-yx9jqr.head.json still carries ownerHostStartedAt '1194410@linux:70778aaf-5db4-4c4c-b294-bf25dae5387a:5524911'. pid 1194410 is the VS Code extension host (ps), /proc/1194410/stat field 22 = 5524911, boot_id 70778aaf-...; the installed ~/.vscode/extensions/insors.insrc-vscode-0.5.24/out/extension.js contains the new darwin-utc reader. Package step (vscode:prepublish typecheck + bundle) succeeded.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` | 0 | 319 | 12.3 s |  |
| `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` | 0 | 18 | 0.8 s |  |
| `vscode-plugin/src/chat/__tests__/session-lock.test.ts` | 0 | 20 | 1.7 s |  |
| `vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts` | 0 | 41 | 2.4 s |  |
