<!-- insrc:artifact TESTS-ef5bf06eac921582-s1 -->

# Tests: ef5bf06eac921582 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 18 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-11T15:48:53.263Z on commit `0e5301e49`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: processAliveCheck: calls without an identity argument behave exactly as before (CLI start-tick path and bare path)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | processAliveCheck: calls without an identity argument behave exactly as before (CLI start-tick path and bare path) | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**unit: processAliveCheck: identity bound to the same pid decides by identity (absent/different = departed, same = alive)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | processAliveCheck: identity bound to the same pid decides by identity (absent/different = departed, same = alive) | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**unit: processAliveCheck: an identity reader that throws yields alive**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | processAliveCheck: an identity reader that throws yields alive | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**unit: processAliveCheck: an identity bound to a different pid is ignored (legacy path) (ac6)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | processAliveCheck: an identity bound to a different pid is ignored (legacy path) (ac6) | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**unit: owner identity: format/parse round-trips 'linux:<boot>:<ticks>', splits on first '@', malformed -> no identity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | owner identity: format/parse round-trips 'linux:<boot>:<ticks>', splits on first '@', malformed -> no identity | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` | 0 | 8 | 0.4 s |  |

## t2

Run at 2026-12-11T15:50:36.345Z on commit `d889e2183`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: session-lock: parseRecord accepts a lock without hostStartedAt (null) and round-trips one with it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | session-lock: parseRecord accepts a lock without hostStartedAt (null) and round-trips one with it | `vscode-plugin/src/chat/__tests__/session-lock.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/session-lock.test.ts` | 0 | 18 | 1.2 s |  |

## t3

Run at 2026-12-11T15:53:07.626Z on commit `180e28f79`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: turn-lifecycle: follow takes over a turn whose owner pid now carries a different identity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | turn-lifecycle: follow takes over a turn whose owner pid now carries a different identity | `vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts` |

**unit: turn-lifecycle: follow still skips a turn whose owner identity matches a live window**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | turn-lifecycle: follow still skips a turn whose owner identity matches a live window | `vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts` |

**unit: turn-lifecycle: start and follow claim write ownerHostPid with this window's identity, overwriting a stale one**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | turn-lifecycle: start and follow claim write ownerHostPid with this window's identity, overwriting a stale one | `vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts` |

**unit: turn-lifecycle: detach orphans the turn without ownerHostStartedAt**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | turn-lifecycle: detach orphans the turn without ownerHostStartedAt | `vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/turn-lifecycle.test.ts` | 0 | 41 | 2.2 s |  |

## t4

Run at 2026-12-11T15:55:16.506Z on commit `b64c15b01`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: session-lock: a host-only lock (cliPid null) whose hostPid now carries a different identity is replaced as stale**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | session-lock: a host-only lock (cliPid null) whose hostPid now carries a different identity is replaced as stale | `vscode-plugin/src/chat/__tests__/session-lock.test.ts` |

**unit: session-lock: a legacy lock without hostStartedAt keeps the bare-probe behaviour and parses**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | session-lock: a legacy lock without hostStartedAt keeps the bare-probe behaviour and parses | `vscode-plugin/src/chat/__tests__/session-lock.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/session-lock.test.ts` | 0 | 20 | 1.4 s |  |

## t5

Run at 2026-12-11T16:07:44.209Z on commit `cfb670dc6`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: chat-panel observer: finalizes a detached turn whose owner pid is held by a different live identity (status done, liveTurn cleared, checkpoint advanced)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat-panel observer: finalizes a detached turn whose owner pid is held by a different live identity (status done, liveTurn cleared, checkpoint advanced) | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**integration: chat-panel observer: leaves a detached turn alone while its owner identity still matches**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat-panel observer: leaves a detached turn alone while its owner identity still matches | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**integration: chat-panel observer: a legacy liveTurn (no ownerHostStartedAt) with a verifiably dead CLI is finalized only after the grace period, not before**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat-panel observer: a legacy liveTurn (no ownerHostStartedAt) with a verifiably dead CLI is finalized only after the grace period, not before | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**integration: chat-panel Stop: a detached turn with a departed owner identity and dead CLI ends without the 'Could not confirm' loop**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat-panel Stop: a detached turn with a departed owner identity and dead CLI ends without the 'Could not confirm' loop | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` | 0 | 319 | 12.3 s |  |

## t6

Run at 2026-12-12T05:28:20.291Z on commit `ce0196080`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**smoke: plugin build + typecheck passes and the extension activation wiring passes hostStartedAt alongside process.pid**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | extension wiring: hostStartedAt is passed wherever hostPid: process.pid is passed, with the identity-aware isAlive | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

Reported by the builder, not run by the gate: **pass**. Evidence: Live activation on 2026-12-12 (merged tree 19bbe1cb6, pushed ce0196080): npm run package ran vscode:prepublish (tsc -p tsconfig.json, tsconfig.webview.json, esbuild bundle) cleanly and produced insrc-vscode-0.5.24-ef5bf06e.vsix (125 files). The user installed it with code --install-extension --force, reloaded VS Code and sent a chat message. Result: ~/.insrc/chat-sessions/mwq3ag0s-7eyqlt.head.json liveTurn has ownerHostPid 1102830 and ownerHostStartedAt '1102830@linux:70778aaf-5db4-4c4c-b294-bf25dae5387a:5322357'; ~/.insrc/chat-locks/mwq3ag0s-7eyqlt.lock has hostPid 1102830 and the identical hostStartedAt. Cross-check: pid 1102830 is the VS Code extension host (/usr/share/code/code --type=utility --utility-sub-type=node.mojom.NodeService), /proc/1102830/stat field 22 = 5322357, /proc/sys/kernel/random/boot_id = 70778aaf-5db4-4c4c-b294-bf25dae5387a. So activate() ran captureOwnerIdentity and the identity reached both the turn lifecycle and the session lock; no 'identity could not be read' warning was emitted.

**unit: owner identity capture: a throwing reader yields undefined and one warning**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | owner identity capture: a throwing reader yields undefined and one warning | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` | 0 | 10 | 0.8 s |  |
