<!-- insrc:artifact TESTS-6f2afe894cbc8550-s1 -->

# Tests: 6f2afe894cbc8550 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 94 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-04T15:28:54.074Z on commit `fa5673a34`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: ScratchDateLabelFormat**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDateLabelFormat: exact English labels preserve original wall time across host timezones | `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` |
| pass | ScratchDateLabelFormat: reuse canonical grammar and reject invalid calendar precision and offsets | `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` |

**unit: ScratchDateLabelProjection**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDateLabelProjection: exact immutable header ownership leaves configured source unchanged | `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` |
| pass | ScratchDateLabelProjection: duplicate visible minutes stay distinct and literal examples stay literal | `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` |
| pass | ScratchDateLabelProjection: cancellation stale shapes and invalid ownership never publish labels | `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` | 0 | 5 | 0.6 s |  |

## t2

Run at 2026-12-04T15:49:55.778Z on commit `e7bb909f9`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchDateLabelFind**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDateLabelFind: visible text maps exact label offsets and excludes hidden ISO aliases | `vscode-plugin/src/panels/__tests__/scratch-date-find.test.ts` |
| pass | ScratchDateLabelFind: equivalent tables and viewport changes never rescan while changed display fences replies | `vscode-plugin/src/panels/__tests__/scratch-date-find.test.ts` |
| pass | ScratchDateLabelFind: actual date widgets highlight reveal and restore without source or selection actions | `vscode-plugin/src/panels/__tests__/scratch-date-find.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-date-find.test.ts` | 0 | 3 | 2.8 s |  |

## t3

Run at 2026-12-04T16:01:00.719Z on commit `82521c591`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchDateLabelSelection**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDateLabelSelection: partial mixed copy explicit Send and metadata safety preserve source | `vscode-plugin/src/panels/__tests__/scratch-date-selection.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-date-selection.test.ts` | 0 | 1 | 1.4 s |  |

## t4

Run at 2026-12-04T16:09:24.817Z on commit `9f8743f7f`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchDateLabelEditor**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDateLabelEditor: production labels Find copy Send source history and failure recovery agree | `vscode-plugin/src/panels/__tests__/scratch-compact-date.test.ts` |

**integration: ScratchCompactDateLayout**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchCompactDateLayout: actual locked and editable headings insets wrapping and gutters match | `vscode-plugin/src/panels/__tests__/scratch-compact-date.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-compact-date.test.ts` | 0 | 2 | 3.2 s |  |

## t5

Run at 2026-12-04T16:29:49.793Z on commit `1b0e73963`. Tests check: **passed**. 83 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchDatedRegression**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDateLabelFormat: exact English labels preserve original wall time across host timezones | `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` |
| pass | ScratchDateLabelFormat: reuse canonical grammar and reject invalid calendar precision and offsets | `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` |
| pass | ScratchDateLabelProjection: exact immutable header ownership leaves configured source unchanged | `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` |
| pass | ScratchDateLabelProjection: duplicate visible minutes stay distinct and literal examples stay literal | `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` |
| pass | ScratchDateLabelProjection: cancellation stale shapes and invalid ownership never publish labels | `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` |
| pass | toolbar entry button creates a verified empty body and fences source history IME and refusal | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-browser.test.ts` |
| pass | dated creation refuses a header only draft when intended document includes an empty body paragraph | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-codec.test.ts` |
| pass | canonical root empty bodies preserve exact intent and closed independent admission | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-codec.test.ts` |
| pass | empty body exception never admits HTML aliases or nested and inline markers | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-codec.test.ts` |
| pass | explicit creation preserves legacy source bytes H1 CRLF Unicode and exact intent | `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` |
| pass | creation inserts into correct original day with stable ties and backward clock ordering | `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` |
| pass | creation refuses stale anchors and final source expansion never publishes an oversize proposal | `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` |
| pass | unsupported BOM source retains exact bytes and is never exempted from admission | `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` |
| pass | creation refuses encoded message overflow independently while final note still fits one MiB | `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` |
| pass | dated empty paragraphs retain source authority and rendered Find excludes their raw marker | `vscode-plugin/src/panels/__tests__/scratch-dated-cross-story.test.ts` |
| pass | saved dated Markdown keeps H1 title three physical preview lines and complete raw marker search text | `vscode-plugin/src/panels/__tests__/scratch-dated-cross-story.test.ts` |
| pass | live Find counts hidden and unsaved rich content and expands only the authorized target day before precise reveal | `vscode-plugin/src/panels/__tests__/scratch-dated-find.test.ts` |
| pass | canceled day reveal preserves collapse preferences and viewport windows change without rescanning source | `vscode-plugin/src/panels/__tests__/scratch-dated-find.test.ts` |
| pass | production dated guards reject marker hidden and forged edits while canonical history and recovery retain exact source | `vscode-plugin/src/panels/__tests__/scratch-dated-guard.test.ts` |
| pass | dated grammar validates exact Gregorian dates times offsets and four digit years without normalization | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |
| pass | dated grammar recognizes real configured top level plain headings and preserves exact source ranges | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |
| pass | dated grammar opts in only with a complete pair and leaves marker examples inside Undated literal | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |
| pass | dated grammar refuses complete opted in malformed orphan duplicate empty or out of order sections | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |
| pass | original creation day and offset remain immutable through body edits timezone changes and DST folds | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |
| pass | explicit creation captures one coherent instant and offset including backward clocks without restamping old entries | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |
| pass | day entry ranges bind the complete current configured document and count empty entries legacy and title | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |
| pass | projection maps paragraph body edits and ignores selection transactions while structural changes rebuild | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |
| pass | projection cancels stale generations replacement and disposal independently for separate panes | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |
| pass | projection yields dense full bound scans with complete counts and no arbitrary entry cap | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |
| pass | dense full bound scans and late body mapping measure real synchronous slices within four milliseconds | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |
| pass | projection failure publishes an actionable current generation status and a later edit recovers | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |
| pass | dated public view compatibility preserves configured source selection history and real code mounts | `vscode-plugin/src/panels/__tests__/scratch-dated-seams.test.ts` |
| pass | day collapse keeps source selection proof and pane ownership while trusted keyboard and hidden guards remain safe | `vscode-plugin/src/panels/__tests__/scratch-dated-view.test.ts` |
| pass | scratch actual Crepe upload display picker and URL paste callbacks preserve portable Markdown without failed references | `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` |
| pass | scratch migration removes every legacy document channel consumer and retains six chat intents with rich default | `vscode-plugin/src/panels/__tests__/scratch-editor-migration.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference defaults safely and surfaces persistence failures without poisoning later changes | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch refused draft stays recovery-only after the older edit acknowledgement | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference preserves its committed default when persistence and restoration fail | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch editor protocol accepts every declared variant and rejects extra keys across channels | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol rejects invalid sessions, ancestry, versions and malformed payloads | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol enforces UTF-8 note and encoded message bounds without truncation | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor assets have a separate decoded image bound and reject malformed upload actions | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch recovery persists durably before receipt and coalesces waiting drafts without false receipts | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery isolates origins and exact clearing never removes a newer revision | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery storage and transport failures never acknowledge unpersisted or falsely applied drafts | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery disposal finishes accepted edits and retains unapplied text after failure | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery reload discovers pending text without modifying canonical source or replaying edits | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery rejects symlinks, corrupt and oversized records without deleting evidence | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery preserves the unscheduled parent needed to apply a coalesced descendant | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery serializes concurrent revision publication across store instances | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery remains durable throughout a delayed acknowledgement and survives pane disposal | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch renderer preserves newer real Milkdown typing across older and duplicate acknowledgements | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch synchronization modules pass host and browser production typechecks | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch failed-draft fallback preserves full Markdown and embedded controls own file paste drop and Undo | `vscode-plugin/src/panels/__tests__/scratch-failure-controls.test.ts` |
| pass | Find session fences live Docs queries navigation worker lifetimes timeout Retry and close | `vscode-plugin/src/panels/__tests__/scratch-find-client.test.ts` |
| pass | Find client rejects stale identities and creation failures with independent pane ownership | `vscode-plugin/src/panels/__tests__/scratch-find-client.test.ts` |
| pass | fixed packaged Find worker boots under production CSP and releases its own resources | `vscode-plugin/src/panels/__tests__/scratch-find-client.test.ts` |
| pass | source edits and note interaction retain complete Find counts without stealing scrolling | `vscode-plugin/src/panels/__tests__/scratch-find-client.test.ts` |
| pass | live projection maps Unicode inline marks prose tables literal code and owned captions exactly | `vscode-plugin/src/panels/__tests__/scratch-find-projection.test.ts` |
| pass | projection refuses structural and surrogate-crossing ranges without losing adjacent inline matches | `vscode-plugin/src/panels/__tests__/scratch-find-projection.test.ts` |
| pass | full-bound projection yields cooperatively without serialization or truncating Unicode content | `vscode-plugin/src/panels/__tests__/scratch-find-projection.test.ts` |
| pass | projection cancels superseded immutable documents and refuses over-bound projection explicitly | `vscode-plugin/src/panels/__tests__/scratch-find-projection.test.ts` |
| pass | real projection work slices include final assembly for full-bound long and fragmented documents | `vscode-plugin/src/panels/__tests__/scratch-find-projection.test.ts` |
| pass | prose and owned-caption Find presentation is precise bounded and view-only in the actual pane | `vscode-plugin/src/panels/__tests__/scratch-find-view.test.ts` |
| pass | caption rectangle fallback survives scroll resize and retains source-edit paint only as searching until fresh results or disposal | `vscode-plugin/src/panels/__tests__/scratch-find-view.test.ts` |
| pass | Actual Milkdown immediate render and resumed typing during delayed validation | `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` |
| pass | trusted input rejects occluded and unfocused targets before altering source | `vscode-plugin/src/panels/__tests__/scratch-input-contract.test.ts` |
| pass | real production Find rollback restore and old codec refusal preserve note and recovery bytes | `vscode-plugin/src/panels/__tests__/scratch-package-rollback.test.ts` |
| pass | rollback qualification runs from a Git-free source snapshot | `vscode-plugin/src/panels/__tests__/scratch-package-rollback.test.ts` |
| pass | scratch rejected-size staging leaves recoverable state and generation unchanged | `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` |
| pass | scratch bounds reject local and CodeMirror edits safely and link field paste waits for confirmation | `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` |
| pass | ScratchToolbarLayout: persistent leading search trailing actions compact gutter and active-theme icons | `vscode-plugin/src/panels/__tests__/scratch-toolbar.test.ts` |
| pass | ScratchSearchInteractions: first character retained query clear and keyboard focus | `vscode-plugin/src/panels/__tests__/scratch-toolbar.test.ts` |
| pass | ScratchLockAndDatedActions: acknowledged lock state and busy toolbar action admission | `vscode-plugin/src/panels/__tests__/scratch-toolbar.test.ts` |

**integration: ScratchDateLabelFind**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDateLabelFind: visible text maps exact label offsets and excludes hidden ISO aliases | `vscode-plugin/src/panels/__tests__/scratch-date-find.test.ts` |
| pass | ScratchDateLabelFind: equivalent tables and viewport changes never rescan while changed display fences replies | `vscode-plugin/src/panels/__tests__/scratch-date-find.test.ts` |
| pass | ScratchDateLabelFind: actual date widgets highlight reveal and restore without source or selection actions | `vscode-plugin/src/panels/__tests__/scratch-date-find.test.ts` |

**integration: ScratchDateLabelSelection**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDateLabelSelection: partial mixed copy explicit Send and metadata safety preserve source | `vscode-plugin/src/panels/__tests__/scratch-date-selection.test.ts` |
| pass | ScratchDateLabelSelection: trusted pointer selection keyboard copy and explicit Send preserve source under themes | `vscode-plugin/src/panels/__tests__/scratch-date-ux.test.ts` |

**integration: ScratchCompactDateLayout**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchDateLabelEditor: production labels Find copy Send source history and failure recovery agree | `vscode-plugin/src/panels/__tests__/scratch-compact-date.test.ts` |
| pass | ScratchCompactDateLayout: actual locked and editable headings insets wrapping and gutters match | `vscode-plugin/src/panels/__tests__/scratch-compact-date.test.ts` |
| pass | ScratchCompactDateLayout: trusted block handles and theme screenshots preserve compact layout | `vscode-plugin/src/panels/__tests__/scratch-date-ux.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-compact-date.test.ts` | 0 | 2 | 3.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-date-find.test.ts` | 0 | 3 | 2.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` | 0 | 5 | 0.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-date-selection.test.ts` | 0 | 1 | 1.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-date-ux.test.ts` | 0 | 2 | 3.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-creation-browser.test.ts` | 0 | 1 | 2.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-creation-codec.test.ts` | 0 | 3 | 0.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` | 0 | 5 | 15.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-cross-story.test.ts` | 0 | 2 | 0.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-find.test.ts` | 0 | 2 | 3.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-guard.test.ts` | 0 | 1 | 2.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` | 0 | 6 | 0.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` | 0 | 6 | 5.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-seams.test.ts` | 0 | 1 | 1.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-view.test.ts` | 0 | 1 | 2.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` | 0 | 1 | 1.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-migration.test.ts` | 0 | 1 | 0.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` | 0 | 4 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` | 0 | 9 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 8.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-failure-controls.test.ts` | 0 | 1 | 2.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-client.test.ts` | 0 | 4 | 1.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-projection.test.ts` | 0 | 5 | 1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-view.test.ts` | 0 | 2 | 3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` | 0 | 1 | 6.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-input-contract.test.ts` | 0 | 1 | 0.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-package-rollback.test.ts` | 0 | 2 | 8.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` | 0 | 2 | 1.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-toolbar.test.ts` | 0 | 3 | 2.3 s |  |
