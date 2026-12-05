<!-- insrc:artifact TESTS-0c45cf96345d12a3-s1 -->

# Tests: 0c45cf96345d12a3 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 55 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-04T18:33:08.189Z on commit `8654d566b`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchTypingCaret**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchTypingCaret: trusted prose code and IME typing keeps one theme cursor through focus and lock | `vscode-plugin/src/panels/__tests__/scratch-typing-panel.test.ts` |

**integration: ScratchBottomMessageRail**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchBottomMessageRail: fixed accessible footer preserves document geometry and recovery placement | `vscode-plugin/src/panels/__tests__/scratch-typing-panel.test.ts` |
| pass | ScratchBottomMessageRail: Find reveals prose dates and real code inside the inner scrollport | `vscode-plugin/src/panels/__tests__/scratch-typing-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-typing-panel.test.ts` | 0 | 3 | 7.9 s |  |

## t2

Run at 2026-12-04T18:36:48.257Z on commit `f1d8c25d5`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: ScratchPendingJournalIdentity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchPendingJournalIdentity: exact stream identity contiguous immutable frames and capability versions stay recovery-only | `vscode-plugin/src/panels/__tests__/scratch-pending-journal.test.ts` |
| pass | ScratchPendingJournalIdentity: old proof receipt and apply ack cannot clean or overwrite an uncompiled reserved Doc | `vscode-plugin/src/panels/__tests__/scratch-pending-journal.test.ts` |
| pass | ScratchPendingJournalIdentity: reserved source conflict freezes local candidate and legacy staging remains supported | `vscode-plugin/src/panels/__tests__/scratch-pending-journal.test.ts` |

**unit: ScratchPendingJournalBounds**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchPendingJournalBounds: note frame epoch step-count depth and malformed JSON refuse before admission | `vscode-plugin/src/panels/__tests__/scratch-pending-journal.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-pending-journal.test.ts` | 0 | 4 | 0.4 s |  |

## t3

Run at 2026-12-04T18:59:55.704Z on commit `b0a1f54c5`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: ScratchPendingJournalBounds**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchPendingJournalBounds: note frame epoch step-count depth and malformed JSON refuse before admission | `vscode-plugin/src/panels/__tests__/scratch-pending-journal.test.ts` |
| pass | ScratchPendingJournalBounds: persisted admission refuses oversized step counts and epoch bytes without mutating the durable head | `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` |

**integration: ScratchJournalRecovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchJournalRecovery: changed frames are immutable durable before receipt and complete after release | `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` |
| pass | ScratchJournalRecovery: independent origins duplicates and exact current coverage preserve newer frames | `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` |
| pass | ScratchJournalRecovery: failed publication never returns receipt and retains the last available contiguous record | `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` |
| pass | ScratchJournalRecovery: corrupt gapped symlink and incompatible journals stay inert alongside a real legacy reader | `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` |
| pass | ScratchJournalRecovery: private roots and no-follow immutable targets refuse unsafe publication | `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` | 0 | 6 | 0.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-pending-journal.test.ts` | 0 | 4 | 0.4 s |  |

## t4

Run at 2026-12-04T20:30:06.051Z on commit `b041f6bac`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchDeferredCompile**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDeferredCompile: actual configured workers mirror trusted rich edits without full Markdown work before explicit compilation | `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` |

**integration: ScratchJournalRecovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchJournalRecovery: fresh configured workers replay exact rich LF CRLF and dated empty-marker prefixes into explicit copies | `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` | 0 | 2 | 4.4 s |  |

## t5

Run at 2026-12-04T20:47:31.736Z on commit `95bbe3d04`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchNativePendingOwnership**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchNativePendingOwnership: reserved edits and detached durable writes remain pending without full source reads | `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` |
| pass | native exact journal checkpoints retain original history across an older apply ack and clear only a closed fully applied epoch | `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` |
| pass | new uncompiled reservation supersedes older independent native proof without freezing or applying obsolete text | `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` |
| pass | native adapter negotiates journal capture only on explicit worker readiness and routes reserved checkpoints through native proof | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |

**integration: ScratchPendingJournalIdentity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchPendingJournalIdentity: native panes reject foreign identity gaps stale checkpoints and mixed capture protocols | `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` |
| pass | native source races and dropped durable receipts freeze uncompiled edits without source application | `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 40 | 6.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` | 0 | 5 | 0.9 s |  |

## t6

Run at 2026-12-04T22:06:05.507Z on commit `b3ba3208c`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchExplicitFlush**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchExplicitFlush: actual Save expedites an uncompiled configured candidate and waits for proof and exact native acknowledgement | `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` |
| pass | ScratchExplicitFlush: orderly native shutdown keeps bridge and proof ownership until its uncompiled captured sequence is acknowledged | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | Later typing retained through action flush failure and pane disposal | `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` |
| pass | ScratchExplicitFlush: native captured actions refuse immediately when newer uncompiled edits replace their sequence | `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` |
| pass | scratch actual Crepe upload display picker and URL paste callbacks preserve portable Markdown without failed references | `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` |

**integration: ScratchJournalRecovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchJournalRecovery: fresh configured workers replay exact rich LF CRLF and dated empty-marker prefixes into explicit copies | `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` |
| pass | ScratchJournalRecovery: native reopened journal recovery opens only an explicit untitled copy and retains source and records | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | native deletion remains blocked by durable uncompiled journal edits after pane disposal | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | explicit recovery refuses foreign owners gaps duplicates oversized chunks and corrupt completions | `vscode-plugin/src/panels/__tests__/scratch-recovery-transfer.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` | 0 | 1 | 23.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` | 0 | 3 | 5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` | 0 | 1 | 1.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 44 | 7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` | 0 | 6 | 1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-recovery-transfer.test.ts` | 0 | 2 | 0.4 s |  |

## t7

Run at 2026-12-04T23:13:28.508Z on commit `f81b93641`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchMappedTypingPresentation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchMappedTypingPresentation: twenty body edits keep lazy exact-Doc owners without reading or cloning the classified header table | `vscode-plugin/src/panels/__tests__/scratch-mapped-typing.test.ts` |
| pass | mapped owners refuse metadata deletion foreign Docs and inserted headings without changing an old prefix | `vscode-plugin/src/panels/__tests__/scratch-mapped-typing.test.ts` |
| pass | mapped body boundaries include newly inserted paragraphs and preserve exact metadata ends | `vscode-plugin/src/panels/__tests__/scratch-mapped-typing.test.ts` |
| pass | ScratchMappedTypingPresentation: configured browser widgets and collapse stay stable across trusted prose code and table edits plus idle compaction | `vscode-plugin/src/panels/__tests__/scratch-mapped-typing.test.ts` |
| pass | mapped position history reaches its fixed eight MiB bound and refuses atomically without retaining historical Docs | `vscode-plugin/src/panels/__tests__/scratch-mapped-typing.test.ts` |
| pass | mapped hidden ranges stay protected during same-Doc compaction and clear on failed classification | `vscode-plugin/src/panels/__tests__/scratch-mapped-typing.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-mapped-typing.test.ts` | 0 | 6 | 3.4 s |  |

## t8

Run at 2026-12-04T23:24:07.455Z on commit `134c96fc4`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchMappedTypingPresentation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchMappedTypingPresentation: current mapped widgets drive Find copy and explicit Send after trusted typing | `vscode-plugin/src/panels/__tests__/scratch-mapped-consumers.test.ts` |
| pass | ScratchMappedTypingPresentation: Find invalidates immediately and resumes only on shared idle or explicit query and navigation | `vscode-plugin/src/panels/__tests__/scratch-find-client.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-find-client.test.ts` | 0 | 5 | 1.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-mapped-consumers.test.ts` | 0 | 1 | 1.8 s |  |

## t9

Run at 2026-12-05T00:19:03.347Z on commit `61d6aade8`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: ScratchTypingIdleDeadline**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchTypingIdleDeadline: full two-second silence composition and presentation retargeting share one deadline | `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` |

**integration: ScratchDeferredCompile**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDeferredCompile: production pane waits for two-second silence with zero main-thread codec work and real durable native proof | `vscode-plugin/src/panels/__tests__/scratch-production-idle.test.ts` |
| pass | ScratchNativePendingOwnership: rollover frames reserve immediately behind a delivered acknowledgement and persist after detach | `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` |
| pass | opening base IO and queued frames drain before controller disposal releases their recovery ownership | `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` |

**integration: ScratchExplicitFlush**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchExplicitFlush: production Save expedites its reserved sequence and waits for real native acknowledgement | `vscode-plugin/src/panels/__tests__/scratch-production-idle.test.ts` |
| pass | ScratchExplicitFlush: native captured actions refuse immediately when newer uncompiled edits replace their sequence | `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` | 0 | 2 | 0.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-native-pending.test.ts` | 0 | 8 | 1.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-production-idle.test.ts` | 0 | 2 | 6.9 s |  |

## t10

Run at 2026-12-05T04:51:47.851Z on commit `71eb7cfe5`. Tests check: **passed**. 10 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchTypingRegression**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDeferredCompile: production pane waits for two-second silence with zero main-thread codec work and real durable native proof | `vscode-plugin/src/panels/__tests__/scratch-production-idle.test.ts` |
| pass | ScratchTypingIdleDeadline: full two-second silence composition and presentation retargeting share one deadline | `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` |
| pass | ScratchDeferredCompile: actual configured workers mirror trusted rich edits without full Markdown work before explicit compilation | `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` |

**integration: ScratchTypingCaret**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchTypingCaret: trusted prose code and IME typing keeps one theme cursor through focus and lock | `vscode-plugin/src/panels/__tests__/scratch-typing-panel.test.ts` |

**integration: ScratchBottomMessageRail**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchBottomMessageRail: fixed accessible footer preserves document geometry and recovery placement | `vscode-plugin/src/panels/__tests__/scratch-typing-panel.test.ts` |
| pass | ScratchBottomMessageRail: Find reveals prose dates and real code inside the inner scrollport | `vscode-plugin/src/panels/__tests__/scratch-typing-panel.test.ts` |

**integration: ScratchMappedTypingPresentation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchMappedTypingPresentation: current mapped widgets drive Find copy and explicit Send after trusted typing | `vscode-plugin/src/panels/__tests__/scratch-mapped-consumers.test.ts` |

**integration: ScratchJournalRecovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchJournalRecovery: changed frames are immutable durable before receipt and complete after release | `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` |
| pass | ScratchJournalRecovery: native reopened journal recovery opens only an explicit untitled copy and retains source and records | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | ScratchJournalRecovery: fresh configured workers replay exact rich LF CRLF and dated empty-marker prefixes into explicit copies | `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` | 0 | 3 | 5.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 44 | 7.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` | 0 | 2 | 0.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` | 0 | 6 | 0.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-mapped-consumers.test.ts` | 0 | 1 | 1.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-production-idle.test.ts` | 0 | 2 | 6.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-typing-panel.test.ts` | 0 | 3 | 7.9 s |  |
