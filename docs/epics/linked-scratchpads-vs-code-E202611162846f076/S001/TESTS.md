<!-- insrc:artifact TESTS-2846f076fd5f785f-s1 -->

# Tests: 2846f076fd5f785f s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 684 pass, 0 fail, 0 skipped, 0 not found; 8 reported by the builder and not run by the gate.

## t1

Run at 2026-11-28T20:28:16.647Z on commit `4547d3e92`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Stable home/basename identity, refused paths and closed protocol bounds**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch resolver returns stable home/basename identity without reading content or writing | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch resolver refuses escaping ids, missing files, symlinks, directories and swapped inodes | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch resolver uses no-follow on real files and preserves existing contents | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch editor protocol accepts every declared variant and rejects extra keys across channels | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol rejects invalid sessions, ancestry, versions and malformed payloads | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol enforces UTF-8 note and encoded message bounds without truncation | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor assets have a separate decoded image bound and reject malformed upload actions | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` | 0 | 21 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` | 0 | 4 | 0.6 s |  |

## t2

Run at 2026-11-27T19:30:12.054Z on commit `b0e9178b1`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Pinned Milkdown browser JS/CSS, local CSP and VSIX assets**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Milkdown lockfile pins one compatible dependency graph | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch editor emits local browser JS/CSS alongside CJS and includes them in a real VSIX | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch editor HTML permits local assets while blocking connections and untrusted policy input | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` | 0 | 3 | 1.2 s |  |

## t3

Run at 2026-11-27T19:55:15.727Z on commit `5672e23c2`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Markdown corpus: zero writes on open, supported edit preservation and unsafe-edit refusal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch Markdown refuses structural or raw syntax loss and keeps both source and draft | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown host grammar independently admits supported edits and refuses unsupported base laundering | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown corpus uses real Milkdown in Chrome and preserves source on open, lock and selection | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown host and browser modules pass their production TypeScript configurations | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` | 0 | 4 | 7 s |  |

## t4

Run at 2026-11-27T20:25:50.719Z on commit `15b859d68`. Tests check: **passed**. 12 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Delayed apply/coalesced descendant/stale duplicate/self-echo queue matrix**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch queue serializes minimal edits and coalesces acknowledged descendants | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue retains every newer draft while an old ack promotes only the latest snapshot | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue rejects stale, cross-session and conflicting duplicate input without reapplying | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue external changes freeze pending edits and preserve both canonical and competing drafts | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue does not apply without persisted receipt and lets accepted work finish after pane disposal | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue captured-sequence barrier waits across asynchronous ack and promotion delivery | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue shares one apply lane across competing panes without overwriting either draft | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue reports an oversized external document without sending an oversized snapshot or writing | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue promotions preserve the reported parent and require its acknowledged base | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue cannot reuse a historical edit identity at a new sequence | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |

**integration: Renderer older-ack/newer-draft preservation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch renderer preserves newer real Milkdown typing across older and duplicate acknowledgements | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch synchronization modules pass host and browser production typechecks | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` | 0 | 10 | 0.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 6.3 s |  |

## t5

Run at 2026-11-27T20:37:42.605Z on commit `095edc8f8`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Recovery persisted before receipt, failure/dispose/clear rules**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch recovery persists durably before receipt and coalesces waiting drafts without false receipts | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery isolates origins and exact clearing never removes a newer revision | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery storage and transport failures never acknowledge unpersisted or falsely applied drafts | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery disposal finishes accepted edits and retains unapplied text after failure | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery rejects symlinks, corrupt and oversized records without deleting evidence | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery preserves the unscheduled parent needed to apply a coalesced descendant | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery serializes concurrent revision publication across store instances | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |

**integration: Reload recovery preserves draft and canonical source**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch recovery reload discovers pending text without modifying canonical source or replaying edits | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` | 0 | 8 | 0.4 s |  |

## t6

Run at 2026-11-29T05:04:21.542Z on commit `2d9177f54`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Actual Crepe remembered lock and locked-mode selection Send tooltip**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference defaults safely and surfaces persistence failures without poisoning later changes | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch refused draft stays recovery-only after the older edit acknowledgement | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch synchronization modules pass host and browser production typechecks | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch bounds reject local and CodeMirror edits safely and link field paste waits for confirmation | `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` |
| pass | scratch failed-draft fallback preserves full Markdown and embedded controls own file paste drop and Undo | `vscode-plugin/src/panels/__tests__/scratch-failure-controls.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 8.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-failure-controls.test.ts` | 0 | 1 | 2.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` | 0 | 2 | 2 s |  |

## t7

Run at 2026-11-29T05:51:27.607Z on commit `93e4d496b`. Tests check: **passed**. 19 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**unit: Correct-target save/undo/redo drain and provider disposal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch native adapter drains captured save and routes undo redo to the exact active custom document | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter awaits asynchronous receipt delivery and retains a dropped draft | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter rejects unrelated URIs and disposes listeners without cancelling accepted work | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native save hook drains pending source and idle external changes broadcast without edits | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch editor HTML accepts the production nonce and only a bounded opaque pane session | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter refuses commands when source changes during asynchronous validation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter requires a matching renderer focus acknowledgement before Undo | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch synchronization modules pass host and browser production typechecks | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | the extension package is scaffolded (package.json + tsconfig + activate/deactivate entry) | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | scratch native adapter drains pending edits before both Undo and Redo | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter rejects a waiting resolve when shutdown starts | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch same-panel renderer restart rotates host session and rejects old messages while duplicate readiness is harmless | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch same-panel renderer restart retains the old pending draft and gives the new renderer an independent sequence | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch same-panel renderer restart drains accepted native work before its new canonical snapshot | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch disposing the physical panel during renderer restart cannot attach a replacement after accepted work drains | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native fallback refuses pending drafts after recovery failure across direct disabled and failure-notice routes | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native fallback also refuses a durable but unapplied draft | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch failed-draft fallback preserves full Markdown and embedded controls own file paste drop and Undo | `vscode-plugin/src/panels/__tests__/scratch-failure-controls.test.ts` |

**live: Native TextDocument undo/save/autosave and host change propagation**

Reported by the builder, not run by the gate: **pass**. Evidence: /tmp/.insrc/scratchpad-round2-save-functional-qualification.json

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/__tests__/activation.test.ts` | 0 | 15 | 0.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 38 | 6.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 8.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-failure-controls.test.ts` | 0 | 1 | 2.7 s |  |

## t8

Run at 2026-11-28T04:29:32.000Z on commit `6aab1e3db`. Tests check: **passed**. 13 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Exact captured selection, UTF-8 cap, stale source and chat readiness/disposal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch checked selection route preserves paragraphs caps UTF-8 and only inserts after exact chat readiness | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch checked selection route refuses disposed replacement stale source and rejected delivery | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch checked selection readiness timeout is bounded and disposed targets cannot post | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch native selection Send drains its captured draft and inserts once despite duplicate messages | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection refuses external source changes before Send and during chat readiness | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection refuses newer typing or pane disposal during chat readiness | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection bounds concurrent requests and reports dropped confirmation without resending | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch selection source proof retains original base across promotion and refuses unrelated updates | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch editor protocol accepts every declared variant and rejects extra keys across channels | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol rejects invalid sessions, ancestry, versions and malformed payloads | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch synchronization modules pass host and browser production typechecks | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |

**integration: Pointer/keyboard Send selection preservation and no submission**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch checked selection route preserves paragraphs caps UTF-8 and only inserts after exact chat readiness | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` | 0 | 4 | 0.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 13 | 0.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 3 | 1.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` | 0 | 4 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` | 0 | 11 | 0.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 7.2 s |  |

## t9

Run at 2026-11-29T05:16:55.958Z on commit `669ed9bc4`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Asset root/type/size/exclusive names and upload failures**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch assets validate image content size and exclusive portable names without overwriting | `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` |
| pass | scratch assets refuse symlink roots files traversal and outside-workspace picks | `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` |
| pass | scratch native assets persist portable bytes correlate failure cancellation and forbid locked uploads | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch editor assets have a separate decoded image bound and reject malformed upload actions | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |

**integration: Crepe image callbacks preserve relative Markdown URLs**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch actual Crepe upload display picker and URL paste callbacks preserve portable Markdown without failed references | `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` |
| pass | scratch Markdown independently rejects a self-consistent codec that erases image alt semantics | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown host and browser modules pass their production TypeScript configurations | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown refuses transient image URLs from any authoring route without laundering the source | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch bounds reject local and CodeMirror edits safely and link field paste waits for confirmation | `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` |
| pass | scratch failed-draft fallback preserves full Markdown and embedded controls own file paste drop and Undo | `vscode-plugin/src/panels/__tests__/scratch-failure-controls.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` | 0 | 1 | 1.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` | 0 | 3 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 38 | 6.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` | 0 | 4 | 0.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-failure-controls.test.ts` | 0 | 1 | 2.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` | 0 | 8 | 23.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` | 0 | 2 | 1.9 s |  |

## t10

Run at 2026-11-28T05:45:10.789Z on commit `fdb61a41f`. Tests check: **passed**. 13 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Exact-URI delete dirty/pending/cancel/close/unlink matrix and independent refresh failures**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch native deletion closes only exact URI tabs across groups before guarded unlink and isolates refresh failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion cancels dirty pending recovery unconfirmed panes and close cancellation without unlink | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion excludes reopen until close settles and attempts reopen on unlink failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch save refresh admission is exact URI scoped and activation owns one disposable save listener | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch refresh coalesces save bursts and independently catches browse and menu failures without opening UI | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | scratch refresh retains a save arriving during refresh and disposal stops the next consumer | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | scratch refresh does not lose a request queued at completion of the prior pass | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch actual Crepe upload display picker and URL paste callbacks preserve portable Markdown without failed references | `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` |
| pass | scratch synchronization modules pass host and browser production typechecks | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch creation uses the shared refresh boundary without suppressing opening when refresh fails | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch native duplicate deletion requests share one close unlink and refresh operation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch browse surfaces deletion failure preserves file and catches row open rejection | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` | 0 | 5 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` | 0 | 1 | 1.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 22 | 3.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 3 | 1.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 7.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` | 0 | 5 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` | 0 | 3 | 0.4 s |  |

## t11

Run at 2026-11-28T05:42:46.569Z on commit `a7b2cf2e8`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Atomic legacy channel removal and six chat intents**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch migration removes every legacy document channel consumer and retains six chat intents with rich default | `vscode-plugin/src/panels/__tests__/scratch-editor-migration.test.ts` |
| pass | extension scratch wiring binds native editor browse host and one scoped save refresh | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: scratch-list error field renders the unavailable row and a later success recovers; host switch cases for all six webview->host messages and both host->webview pushes | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |

**unit: Store/panel/host and creation/open error regressions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch host distinguishes created but open failed from create failure and catches all intent boundaries | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch browse and chat document actions delegate to native lifecycle without reading or saving a second buffer | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch browse surfaces deletion failure preserves file and catches row open rejection | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch native open awaits renderer initialization and reports failed or disposed initialization without changing the file | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch rich-editor off path explicitly opens the same native file in the text editor | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch initialization failure offers explicit same-file text fallback and never auto-opens it | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` | 0 | 76 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` | 0 | 5 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-migration.test.ts` | 0 | 1 | 0.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 22 | 3.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` | 0 | 5 | 0.4 s |  |

## t12

Run at 2026-11-28T05:51:24.215Z on commit `d38738c12`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Packaged-browser Markdown corpus, lock/Send/assets and bridge race matrix**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch production browser bundle boots under local CSP with no initial write and locked explicit Send | `vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts` |
| pass | scratch Markdown corpus uses real Milkdown in Chrome and preserves source on open, lock and selection | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown host grammar independently admits supported edits and refuses unsupported base laundering | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown keeps uniform CRLF proposals exact and refuses mixed EOL without changing source | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch custom literal admission bounds unmatched delimiter scans at the full note limit | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch native locked panes refuse Undo Redo including a lock acquired during command drain | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch actual Crepe upload display picker and URL paste callbacks preserve portable Markdown without failed references | `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` |
| pass | scratch renderer preserves newer real Milkdown typing across older and duplicate acknowledgements | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch synchronization modules pass host and browser production typechecks | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch migration removes every legacy document channel consumer and retains six chat intents with rich default | `vscode-plugin/src/panels/__tests__/scratch-editor-migration.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` | 0 | 1 | 1.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-migration.test.ts` | 0 | 1 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 23 | 3.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 3 | 1.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts` | 0 | 1 | 1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` | 0 | 8 | 16 s |  |

## t13

Run at 2026-11-28T06:20:36.581Z on commit `161b38765`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

**live: Supported-floor/current host save/revert/undo/autosave/external-edit multipane and cross-window matrix**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch synchronization modules pass host and browser production typechecks | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |

Reported by the builder, not run by the gate: **pass**. Evidence: /tmp/.insrc/scratchpad-t13-qualification.json: repeated private-display native keyboard runs on VS Code 1.141.0/1.146.0, full two-process lifecycle matrix and fresh-host restart. Coordinated run b551774a-15e0-49f4-a4fa-31af5443e29c passed all six files serially.

**live: Close/reload with delayed receipt/apply/ack retains drafts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch recovery remains durable throughout a delayed acknowledgement and survives pane disposal | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery rejects symlinks, corrupt and oversized records without deleting evidence | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |

Reported by the builder, not run by the gate: **pass**. Evidence: /tmp/.insrc/scratchpad-t13-interrupted-current.json and /tmp/.insrc/scratchpad-t13-interrupted-floor.json: nine non-skipped passing native roles per host, including process SIGKILL while each receipt/apply/ack gate remains blocked (no release/dispose/revert), fresh-host exact-draft/source checks, pending renderer status, native dirty-state assertions and record bounds. Full fixture roots retained on success/failure. /tmp/.insrc/scratchpad-t13-qualification.json indexes all evidence. Offline opt-in skips are unavailable/blocking, never qualification success.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` | 0 | 9 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 6.9 s |  |

## t14

Run at 2026-11-28T06:37:49.319Z on commit `2cc523828`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

**live: Real paste/drop/pickers and locked/editable Send with closed/ready/disposed chat**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch actual Crepe upload display picker and URL paste callbacks preserve portable Markdown without failed references | `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` |
| pass | scratch checked selection route preserves paragraphs caps UTF-8 and only inserts after exact chat readiness | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |

Reported by the builder, not run by the gate: **pass**. Evidence: /tmp/.insrc/scratchpad-t14-qualification.json indexes non-skipped passing VS Code 1.141.0 and 1.146.0 native reports with retained fixture roots: trusted OS clipboard/file-drop events, real workspace file dialogs and cancellation/refusal, production CSP/local decoded images, locked/pointer and editable/keyboard Send to actual production chat with closed/ready/disposed lifetimes, Unicode cap and zero submissions.

**live: Deletion and menu/browse refresh across groups**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch native deletion closes only exact URI tabs across groups before guarded unlink and isolates refresh failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion cancels dirty pending recovery unconfirmed panes and close cancellation without unlink | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch refresh coalesces save bursts and independently catches browse and menu failures without opening UI | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |

Reported by the builder, not run by the gate: **pass**. Evidence: Same /tmp/.insrc/scratchpad-t14-qualification.json reports on both required hosts: actual browse deletion closes all matching groups and preserves unrelated text tab; real dirty and pending edits/recovery cancel; real EACCES after clean close retains file and reopens same URI; actual browse/menu refresh removes row and save refresh does not reopen disposed UI. Coordinated run 549f767e-c5e6-4ad8-8887-006205b45767 passed all seven files.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` | 0 | 5 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` | 0 | 1 | 1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 23 | 3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` | 0 | 3 | 0.3 s |  |

## t15

Run at 2026-11-29T06:04:59.046Z on commit `74e316140`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**live: Recorded-host 1 MiB render/ack performance and bounds**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/QUALIFICATION.json: rawTextboxSaveQualification retains80fresh final-runtime trusted full1MiB samples; textboxSaveQualification and acceptedQualification recompute the approved150/1500ms verdict. All25runtime hashes include CSS; old rawdatasets/failed budgets remain unchanged. Native proof is ROUND2-SAVE-QUALIFICATION.json.

**integration: Production VSIX browser/CJS packaging and ac1-ac4 evidence completeness**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Milkdown lockfile pins one compatible dependency graph | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch editor emits local browser JS/CSS alongside CJS and includes them in a real VSIX | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch editor HTML permits local assets while blocking connections and untrusted policy input | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch production manifest keeps scratch-only opt-in association and native uninstall entry | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch final qualification accounts for every task acceptance check and full-bound native sample | `vscode-plugin/src/panels/__tests__/scratch-editor-qualification.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` | 0 | 4 | 1.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-qualification.test.ts` | 0 | 1 | 0.4 s |  |

## t16

Run at 2026-11-28T09:37:38.308Z on commit `0dcf1d1ad`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Live configured-codec versus background-worker parity and packaged CSP lifecycle**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch exact configured codec and real blob worker agree under packaged CSP | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch packaged host worker independently validates Markdown without DOM or native access | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch editor emits local browser JS/CSS alongside CJS and includes them in a real VSIX | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |

**unit: Bounded worker startup timeout cancellation epoch and data-transfer contract**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch worker bounds startup timeout cancellation epoch and queued data transfer | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` | 0 | 4 | 1.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` | 0 | 3 | 1.7 s |  |

## t17

Run at 2026-11-28T20:37:58.811Z on commit `4547d3e92`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Pending staging versus refusal and exact-generation authorization protocol matrix**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch pending drafts require exact current-generation authorization and explicit refusal | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch historical drafts without apply remain recoverable and never implicitly authorize native edits | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch queue rejects new-sequence stale-base descendant authorization after its parent applies | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch rejected-size staging leaves recoverable state and generation unchanged | `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` |

**integration: Durable pending recovery, stale acknowledgement and deletion cancellation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch durable staged drafts do not apply until exact explicit admission and clear only after delivered ack | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch renderer preserves newer real Milkdown typing across older and duplicate acknowledgements | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch native deletion cancels dirty pending recovery unconfirmed panes and close cancellation without unlink | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch bounds reject local and CodeMirror edits safely and link field paste waits for confirmation | `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` | 0 | 3 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 36 | 6.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` | 0 | 12 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 7.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` | 0 | 2 | 1.8 s |  |

## t18

Run at 2026-11-28T20:41:49.838Z on commit `4547d3e92`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Trailing-gap scheduler continuous typing supersession and disposal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Trailing-gap scheduler continuous typing supersession and disposal | `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` |

**integration: Actual Milkdown immediate render and resumed typing during delayed validation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Actual Milkdown immediate render and resumed typing during delayed validation | `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` |
| pass | scratch renderer preserves newer real Milkdown typing across older and duplicate acknowledgements | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch bounds reject local and CodeMirror edits safely and link field paste waits for confirmation | `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 7.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` | 0 | 1 | 6.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` | 0 | 1 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` | 0 | 2 | 1.9 s |  |

## t19

Run at 2026-11-28T10:47:24.999Z on commit `9966df56c`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Independent background host admission verified-base cache and stale apply recheck**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Independent background host admission verified-base cache and stale apply recheck | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | scratch host cancellation cannot reopen a current or mismatched authorization | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | scratch worker bounds startup timeout cancellation epoch and queued data transfer | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |

**integration: Host executor fidelity corpus parity and failure recovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Host executor fidelity corpus parity and failure recovery | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | scratch Markdown corpus uses real Milkdown in Chrome and preserves source on open, lock and selection | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch exact configured codec and real blob worker agree under packaged CSP | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch packaged host worker independently validates Markdown without DOM or native access | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` | 0 | 3 | 0.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` | 0 | 8 | 25.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` | 0 | 3 | 1.6 s |  |

## t20

Run at 2026-11-28T11:22:32.805Z on commit `4c85e825b`. Tests check: **passed**. 13 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Captured Save Send Undo Redo lock barriers and native Save reentrancy**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Captured Save Send Undo Redo lock barriers and native Save reentrancy | `vscode-plugin/src/panels/__tests__/scratch-action-flush.test.ts` |
| pass | scratch native Save flush is bounded and explicit Save never re-enters its own queue | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native Save flush can promote the captured pending draft without entering the command queue | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native captured lock keeps admission permitted until acknowledgement and cancels without a late lock | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock requests are idempotent while pending and stale replay never changes the preference | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock cancellation restores provisional preference before a later request commits | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lost lock confirmation resynchronizes the actual committed mode and delayed original cannot execute after cancellation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock preference rollback also covers source changes and close during persistence | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock preference preserves its committed default when persistence and restoration fail | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |

**integration: Later typing retained through action flush failure and pane disposal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Later typing retained through action flush failure and pane disposal | `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch actual Crepe upload display picker and URL paste callbacks preserve portable Markdown without failed references | `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` |
| pass | scratch production browser bundle boots under local CSP with no initial write and locked explicit Send | `vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-action-flush.test.ts` | 0 | 1 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` | 0 | 1 | 23.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` | 0 | 1 | 1.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 30 | 5.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts` | 0 | 1 | 1.5 s |  |

## t21

Run at 2026-11-28T12:01:21.640Z on commit `016f92780`. Tests check: **passed**. 174 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: Packaged idle admission corpus CSP and affected scratch editor regressions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | runReachabilityProbe pushes the derived running/stopped/errored state into the status surface | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | runReachabilityProbe degrades a hung probe to errored within the bounded deadline | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | runReachabilityProbe never throws even if reachability() rejects | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | activateExtension returns synchronously without throwing and leaves status at unknown until the probe resolves | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | the extension package is scaffolded (package.json + tsconfig + activate/deactivate entry) | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | only extension.ts imports vscode, and it reaches the daemon only via the shared ipc-client (k2/k5) | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | a stopped, installed daemon is started once after the probe, as a plain start, and the status shows running | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | no start is attempted for a running or errored daemon, for a daemon that is not installed, or when no controller is given | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | a start is skipped when the fresh reachability check just before it finds the daemon running | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | a failed or throwing start leaves an errored status with the reason, is not retried, and never rejects into activation | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | a start that reports success while the daemon is still unreachable is shown as errored with the reason 'the daemon did not answer after start' | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | runReachabilityProbe answers the state it pushed into the status surface | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | the extension entry passes the daemon lifecycle controller into the activation | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | activation calls onSettled once after the probe and any start have finished, also when the probe or the start fails or throws | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | the extension entry runs the settings pull, the update check and onboarding only after activation has settled | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | extension.ts gates the chat command on insrc.chat.enabled (config read) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension.ts constructs createChatPanelHost with the real injected vscode seams + memento store | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | the chat host + protocol + store modules are vscode-free | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | package.json contributes the chat command + the insrc.chat.enabled config (default on) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S006: package.json contributes insrc.chat.diffView (string enum chat\|editor, default chat) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S006: extension.ts reads insrc.chat.diffView (full dotted key) + injects editGovernance seams | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | chat wiring: the governance deps carry relPath and no computeDiff, and git is run with the given environment | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S006: the edit-governor module is vscode-free | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | group-lock: package.json contributes insrc.chat.lockGroup (boolean, default true, machine scope) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | group-lock: extension.ts wires thin seams into createChatGroupLock and attaches it in the one panel adapter | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | group-lock: the module is vscode-free | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S007: package.json contributes the insrc.chat.docsReview command | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S007: extension.ts wires the docs-review host inside the chat gate over the shared client | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S007: the docs-review host + client modules are vscode-free | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | editor-title: the chat opens from an editor/title icon, NOT an Activity Bar container | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | editor-title: the real insrc icon SVGs exist, are non-empty, and ship in the .vsix | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | editor-title: extension.ts opens the chat as an editor-tab panel + gates the icon, docs-review intact | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | the extension passes a file-backed lock registry and the turnLockTimeoutMs setting | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | package.json contributes insrc.chat.turnLockTimeoutMs (number, default 600000, minimum 1000) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | the extension builds a session output on ~/.insrc/chat-output, passes it to the provider registry, and wires onEvict and the start-up sweep | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension.ts runs the migration before it builds the file store over join(PATHS.insrc, 'chat-sessions') with the session cap and the onEvict, and the output sweep keeps the store's ids and the migration's kept ids | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: the store is built on ~/.insrc/chat-attachments, the picker and opener are injected, onEvict removes a session's attachments and the start-up sweep uses the same keep set | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: without a queue the chat command, the chat-ready context, the chat tab serializer and the review host's notifyChat are not set up, and with a queue they are | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: package.json lists insrc.chat.open in menus.commandPalette only when insrc.chat.ready | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: a restored chat tab gets the chat's current title, since VS Code keeps the title a tab was saved with | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: the repo-config panel probes mcp.status WITH the selected repo path, so the project-layer .vibe/config.toml counts for vibe | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension scratch wiring binds native editor browse host and one scoped save refresh | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: scratch-new title acquisition end-to-end — prompt cancelled -> no create + unchanged list; prompt answered -> create + list refresh + document open | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: scratch-new with a FAILING create still re-sends the list but WITH the error field (the menu must not look healthy after a failed create) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: ISSUE-3183af2a defect 1 — a FAILING browse refresh does NOT skip opening the new document; a failed open is logged, not silent | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: scratch-delete with a FAILING delete still re-sends the list but WITH the delete error field; the panels are still closed/refreshed; a later successful delete clears it (t7 delete-failure surfacing) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: scratch-list error field renders the unavailable row and a later success recovers; host switch cases for all six webview->host messages and both host->webview pushes | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: send-to-chat reveals the chat panel, awaits the ready handshake, then pushes insert-into-input capped at 65,536 UTF-8 bytes; disposed chat drops silently | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | scratch checked selection route preserves paragraphs caps UTF-8 and only inserts after exact chat readiness | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch checked selection route refuses disposed replacement stale source and rejected delivery | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch checked selection readiness timeout is bounded and disposed targets cannot post | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch creation uses the shared refresh boundary without suppressing opening when refresh fails | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch host distinguishes created but open failed from create failure and catches all intent boundaries | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch resolver returns stable home/basename identity without reading content or writing | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch resolver refuses escaping ids, missing files, symlinks, directories and swapped inodes | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch resolver uses no-follow on real files and preserves existing contents | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: listScratches returns entries sorted by mtime desc with id/name/mtime/size (ENOENT->[], non-.md skipped, limit cap, ties id asc) | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: listScratches surfaces ScratchStoreError on a non-ENOENT readdir failure | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: createScratch writes <yyyymmdd-hhmmss>-<slug>.md via temp write + link()+unlink publication (never rename), collision ladder -2/-3, slug rules incl. all-symbol fallback 'scratch'; entry appears at list head | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: refusal tests — ids '.', '..', traversal strings, symlinks and directories named *.md cause ScratchRefused with ZERO fs mutation calls recorded by fake-scratch-fs | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: ENOENT mapping — readdir ENOENT -> []; absence before lstat and disappearance between lstat and final read/unlink -> ScratchNotFound (read) / success (delete, idempotent) | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: readScratch opens with O_RDONLY\|O_NOFOLLOW + fstat single-fd regular-file check — symlink swapped in after validation yields ELOOP -> ScratchRefused; error mapping EACCES/ENOSPC/EROFS -> ScratchStoreError | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: createScratchStore with fs omitted defaults to the node adapter (production path passes only { root, logger }) | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: concurrent-create race with two independent store instances over the same real tmp dir — both racing creates succeed with distinct files, contents intact (link()+unlink exclusive publication, EEXIST suffix retry) | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: a failed create before link() leaves no visible *.md and removes the temp best-effort | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: a post-publication lstat failure does NOT fail createScratch — the scratch file exists, so the create succeeds with degraded metadata and a warning (CR attempt-6 t1 MED) | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: listScratches skips entries whose lstat fails between readdir and lstat | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: updateScratch happy path writes full text and replaces content; id validation refusal (outside-root, symlink, non-.md) → ScratchRefused; missing file → ScratchNotFound; write failure leaves destination unchanged and unlinks temp; temp path occupied by a symlink or existing file → exclusive create fails (EEXIST/ELOOP) and nothing is written outside the root | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: r29 CR-MED — when the backup->destination restore link itself fails persistently, the restore RETRIES link() and then gives up WITHOUT any rename, leaving the backup on disk (original inode preserved) — the destination name is simply left absent, never clobbered | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: r30 CR-MED — the link-only restore NEVER clobbers a concurrently recreated destination: every backup->destination link fails EEXIST once the name is back, the restore stops at the first EEXIST, and the other writer's file survives; no rename exists to race | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: r32 CR-MED — the backup is taken at the PER-ATTEMPT validated inode, not once up front: when the destination is replaced A→B after the initial lstat but before the loop validates it, a failed publish restores B (the inode the loop actually validated and unlinked), never the stale A | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: r33 CR-MED — a replacement swapped in AFTER the fd fstat but before the backup link (or before the unlink) is refused: the backup inode is checked against the fd-validated inode and the name is re-lstat'd immediately before the unlink, so the wrong inode is never backed up and never unlinked | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: updateScratch bumps mtime so listScratches reflects the save | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: writeFile/copyFile-style symlink seeding helper not used — deleteScratch on a symlink refuses and the symlink target is untouched | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | Captured Save Send Undo Redo lock barriers and native Save reentrancy | `vscode-plugin/src/panels/__tests__/scratch-action-flush.test.ts` |
| pass | Later typing retained through action flush failure and pane disposal | `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` |
| pass | scratch pending drafts require exact current-generation authorization and explicit refusal | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch durable staged drafts do not apply until exact explicit admission and clear only after delivered ack | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch historical drafts without apply remain recoverable and never implicitly authorize native edits | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch actual Crepe upload display picker and URL paste callbacks preserve portable Markdown without failed references | `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` |
| pass | scratch assets validate image content size and exclusive portable names without overwriting | `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` |
| pass | scratch assets refuse symlink roots files traversal and outside-workspace picks | `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` |
| pass | scratch image reads refuse non-regular FIFO inputs without waiting for a writer | `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` |
| pass | scratch migration removes every legacy document channel consumer and retains six chat intents with rich default | `vscode-plugin/src/panels/__tests__/scratch-editor-migration.test.ts` |
| pass | scratch native adapter drains captured save and routes undo redo to the exact active custom document | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter awaits asynchronous receipt delivery and retains a dropped draft | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter rejects unrelated URIs and disposes listeners without cancelling accepted work | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native save hook drains pending source and idle external changes broadcast without edits | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch editor HTML accepts the production nonce and only a bounded opaque pane session | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter refuses commands when source changes during asynchronous validation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter requires a matching renderer focus acknowledgement before Undo | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter drains pending edits before both Undo and Redo | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter rejects a waiting resolve when shutdown starts | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection Send drains its captured draft and inserts once despite duplicate messages | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection refuses external source changes before Send and during chat readiness | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection refuses newer typing or pane disposal during chat readiness | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection bounds concurrent requests and reports dropped confirmation without resending | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native assets persist portable bytes correlate failure cancellation and forbid locked uploads | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion closes only exact URI tabs across groups before guarded unlink and isolates refresh failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion cancels dirty pending recovery unconfirmed panes and close cancellation without unlink | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion excludes reopen until close settles and attempts reopen on unlink failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch save refresh admission is exact URI scoped and activation owns one disposable save listener | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native open awaits renderer initialization and reports failed or disposed initialization without changing the file | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch rich-editor off path explicitly opens the same native file in the text editor | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch initialization failure offers explicit same-file text fallback and never auto-opens it | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native duplicate deletion requests share one close unlink and refresh operation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native locked panes refuse Undo Redo including a lock acquired during command drain | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native Save flush is bounded and explicit Save never re-enters its own queue | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native Save flush can promote the captured pending draft without entering the command queue | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native captured lock keeps admission permitted until acknowledgement and cancels without a late lock | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock requests are idempotent while pending and stale replay never changes the preference | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock cancellation restores provisional preference before a later request commits | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lost lock confirmation resynchronizes the actual committed mode and delayed original cannot execute after cancellation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock preference rollback also covers source changes and close during persistence | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | Milkdown lockfile pins one compatible dependency graph | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch editor emits local browser JS/CSS alongside CJS and includes them in a real VSIX | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch editor HTML permits local assets while blocking connections and untrusted policy input | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch production manifest keeps scratch-only opt-in association and native uninstall entry | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference defaults safely and surfaces persistence failures without poisoning later changes | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch refused draft stays recovery-only after the older edit acknowledgement | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference preserves its committed default when persistence and restoration fail | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch production browser bundle boots under local CSP with no initial write and locked explicit Send | `vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts` |
| pass | scratch editor protocol accepts every declared variant and rejects extra keys across channels | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol rejects invalid sessions, ancestry, versions and malformed payloads | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol enforces UTF-8 note and encoded message bounds without truncation | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor assets have a separate decoded image bound and reject malformed upload actions | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch queue serializes minimal edits and coalesces acknowledged descendants | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue rejects new-sequence stale-base descendant authorization after its parent applies | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue retains every newer draft while an old ack promotes only the latest snapshot | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue rejects stale, cross-session and conflicting duplicate input without reapplying | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue external changes freeze pending edits and preserve both canonical and competing drafts | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue does not apply without persisted receipt and lets accepted work finish after pane disposal | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue captured-sequence barrier waits across asynchronous ack and promotion delivery | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue shares one apply lane across competing panes without overwriting either draft | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue reports an oversized external document without sending an oversized snapshot or writing | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue promotions preserve the reported parent and require its acknowledged base | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue cannot reuse a historical edit identity at a new sequence | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch selection source proof retains original base across promotion and refuses unrelated updates | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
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
| pass | Independent background host admission verified-base cache and stale apply recheck | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | Host executor fidelity corpus parity and failure recovery | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | scratch host cancellation cannot reopen a current or mismatched authorization | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | Actual Milkdown immediate render and resumed typing during delayed validation | `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` |
| pass | Trailing-gap scheduler continuous typing supersession and disposal | `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` |
| pass | scratch Markdown host and browser modules pass their production TypeScript configurations | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown refuses structural or raw syntax loss and keeps both source and draft | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown host grammar independently admits supported edits and refuses unsupported base laundering | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown corpus uses real Milkdown in Chrome and preserves source on open, lock and selection | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown independently rejects a self-consistent codec that erases image alt semantics | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown refuses transient image URLs from any authoring route without laundering the source | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown keeps uniform CRLF proposals exact and refuses mixed EOL without changing source | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch custom literal admission bounds unmatched delimiter scans at the full note limit | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch browse preserves unbounded table icons CSP escaping singleton lifecycle and quiet refresh | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch browse and chat document actions delegate to native lifecycle without reading or saving a second buffer | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch browse surfaces deletion failure preserves file and catches row open rejection | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch browse rejects stale render after disposal or a newer list and reports factory failure | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch composer cap retains complete Unicode code points including the ellipsis budget | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch refresh coalesces save bursts and independently catches browse and menu failures without opening UI | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | scratch refresh retains a save arriving during refresh and disposal stops the next consumer | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | scratch refresh does not lose a request queued at completion of the prior pass | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | scratch worker bounds startup timeout cancellation epoch and queued data transfer | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch exact configured codec and real blob worker agree under packaged CSP | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch packaged host worker independently validates Markdown without DOM or native access | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |

**live: Supported-floor/current idle lifecycle authoring and pre-validation interrupted recovery**

Reported by the builder, not run by the gate: **pass**. Evidence: /tmp/.insrc/scratchpad-t21-qualification.json

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/__tests__/activation.test.ts` | 0 | 15 | 0.6 s |  |
| `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` | 0 | 76 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` | 0 | 5 | 0.4 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` | 0 | 21 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-action-flush.test.ts` | 0 | 1 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` | 0 | 1 | 23.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` | 0 | 3 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` | 0 | 1 | 1.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` | 0 | 3 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-migration.test.ts` | 0 | 1 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 30 | 5.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` | 0 | 4 | 1.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 6.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts` | 0 | 1 | 5.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` | 0 | 4 | 2.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` | 0 | 12 | 1.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` | 0 | 9 | 2.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 22 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` | 0 | 3 | 1.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` | 0 | 1 | 8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` | 0 | 1 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` | 0 | 8 | 27.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` | 0 | 5 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` | 0 | 3 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` | 0 | 3 | 1.8 s |  |

## t22

Run at 2026-11-28T15:10:47.801Z on commit `42b551a07`. Tests check: **passed**. 83 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Exact canonical candidate proof adoption invalidation and bounded lifetime**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | candidate proofs require successful full edits and retain one immutable handoff | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | candidate client binds executor identity canonical bytes digest and version without replay | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | candidate invalidation during active intent prevents late cache repopulation | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | canonical controller adopts only accepted successful exact native application | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | matching document state remains provisional until exact own acknowledgement | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | pre-apply supersession and refusal require cold verification at the identical source key | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |

**integration: Real configured and host worker candidate reuse preserves every fidelity check**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | real configured and host worker candidate reuse preserves fidelity and cold fallback | `vscode-plugin/src/panels/__tests__/scratch-candidate-workers.test.ts` |
| pass | Independent background host admission verified-base cache and stale apply recheck | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | Host executor fidelity corpus parity and failure recovery | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | scratch host cancellation cannot reopen a current or mismatched authorization | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | scratch worker bounds startup timeout cancellation epoch and queued data transfer | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch exact configured codec and real blob worker agree under packaged CSP | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch packaged host worker independently validates Markdown without DOM or native access | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch renderer preserves newer real Milkdown typing across older and duplicate acknowledgements | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch synchronization modules pass host and browser production typechecks | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch native adapter drains captured save and routes undo redo to the exact active custom document | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter awaits asynchronous receipt delivery and retains a dropped draft | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter rejects unrelated URIs and disposes listeners without cancelling accepted work | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native save hook drains pending source and idle external changes broadcast without edits | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch editor HTML accepts the production nonce and only a bounded opaque pane session | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter refuses commands when source changes during asynchronous validation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter requires a matching renderer focus acknowledgement before Undo | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter drains pending edits before both Undo and Redo | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter rejects a waiting resolve when shutdown starts | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection Send drains its captured draft and inserts once despite duplicate messages | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection refuses external source changes before Send and during chat readiness | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection refuses newer typing or pane disposal during chat readiness | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection bounds concurrent requests and reports dropped confirmation without resending | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native assets persist portable bytes correlate failure cancellation and forbid locked uploads | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion closes only exact URI tabs across groups before guarded unlink and isolates refresh failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion cancels dirty pending recovery unconfirmed panes and close cancellation without unlink | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion excludes reopen until close settles and attempts reopen on unlink failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch save refresh admission is exact URI scoped and activation owns one disposable save listener | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native open awaits renderer initialization and reports failed or disposed initialization without changing the file | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch rich-editor off path explicitly opens the same native file in the text editor | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch initialization failure offers explicit same-file text fallback and never auto-opens it | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native duplicate deletion requests share one close unlink and refresh operation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native locked panes refuse Undo Redo including a lock acquired during command drain | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native Save flush is bounded and explicit Save never re-enters its own queue | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native Save flush can promote the captured pending draft without entering the command queue | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native captured lock keeps admission permitted until acknowledgement and cancels without a late lock | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock requests are idempotent while pending and stale replay never changes the preference | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock cancellation restores provisional preference before a later request commits | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lost lock confirmation resynchronizes the actual committed mode and delayed original cannot execute after cancellation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock preference rollback also covers source changes and close during persistence | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch Markdown host and browser modules pass their production TypeScript configurations | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown refuses structural or raw syntax loss and keeps both source and draft | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown host grammar independently admits supported edits and refuses unsupported base laundering | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown corpus uses real Milkdown in Chrome and preserves source on open, lock and selection | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown independently rejects a self-consistent codec that erases image alt semantics | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown refuses transient image URLs from any authoring route without laundering the source | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown keeps uniform CRLF proposals exact and refuses mixed EOL without changing source | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch custom literal admission bounds unmatched delimiter scans at the full note limit | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference defaults safely and surfaces persistence failures without poisoning later changes | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch refused draft stays recovery-only after the older edit acknowledgement | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference preserves its committed default when persistence and restoration fail | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | Later typing retained through action flush failure and pane disposal | `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` |
| pass | scratch pending drafts require exact current-generation authorization and explicit refusal | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch durable staged drafts do not apply until exact explicit admission and clear only after delivered ack | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch historical drafts without apply remain recoverable and never implicitly authorize native edits | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch queue serializes minimal edits and coalesces acknowledged descendants | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue rejects new-sequence stale-base descendant authorization after its parent applies | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue retains every newer draft while an old ack promotes only the latest snapshot | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue rejects stale, cross-session and conflicting duplicate input without reapplying | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue external changes freeze pending edits and preserve both canonical and competing drafts | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue does not apply without persisted receipt and lets accepted work finish after pane disposal | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue captured-sequence barrier waits across asynchronous ack and promotion delivery | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue shares one apply lane across competing panes without overwriting either draft | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue reports an oversized external document without sending an oversized snapshot or writing | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue promotions preserve the reported parent and require its acknowledged base | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue cannot reuse a historical edit identity at a new sequence | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch selection source proof retains original base across promotion and refuses unrelated updates | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch recovery persists durably before receipt and coalesces waiting drafts without false receipts | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery isolates origins and exact clearing never removes a newer revision | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery storage and transport failures never acknowledge unpersisted or falsely applied drafts | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery disposal finishes accepted edits and retains unapplied text after failure | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery reload discovers pending text without modifying canonical source or replaying edits | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery rejects symlinks, corrupt and oversized records without deleting evidence | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery preserves the unscheduled parent needed to apply a coalesced descendant | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery serializes concurrent revision publication across store instances | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | scratch recovery remains durable throughout a delayed acknowledgement and survives pane disposal | `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` |
| pass | Actual Milkdown immediate render and resumed typing during delayed validation | `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` | 0 | 1 | 23.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-candidate-workers.test.ts` | 0 | 1 | 2.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` | 0 | 6 | 0.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` | 0 | 3 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 30 | 5.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` | 0 | 12 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` | 0 | 9 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 8.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` | 0 | 3 | 1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` | 0 | 1 | 7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` | 0 | 8 | 24.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` | 0 | 3 | 1.6 s |  |

## t23

Run at 2026-11-28T15:38:58.900Z on commit `b2db99b2b`. Tests check: **passed**. 58 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Concurrent exact-stage validation intent and current-only join race matrix**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | validation intent is closed identity only and never authorizes an unstaged or mismatched draft | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | durable preparation joins either completion order without writing from one result alone | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | preparation coalesces latest durable intent and bounds active and queued work across panes | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | captured application cannot be evicted by later read-only preparation | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | stale preparation outcomes source conflicts refusal and closure cannot apply or freeze newer typing | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | evicted prepared proof falls back to a fresh exact independent check | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | current independent executor failure rejects the join and retains staged text | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | closed unapplied pane sessions release snapshots while durable recovery and accepted work own their lifetime | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | newer typing during failed validation recovery persistence survives and can be freshly authorized | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | scratch native adapter drains captured save and routes undo redo to the exact active custom document | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter awaits asynchronous receipt delivery and retains a dropped draft | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter rejects unrelated URIs and disposes listeners without cancelling accepted work | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native save hook drains pending source and idle external changes broadcast without edits | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch editor HTML accepts the production nonce and only a bounded opaque pane session | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter refuses commands when source changes during asynchronous validation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter requires a matching renderer focus acknowledgement before Undo | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter drains pending edits before both Undo and Redo | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter rejects a waiting resolve when shutdown starts | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection Send drains its captured draft and inserts once despite duplicate messages | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection refuses external source changes before Send and during chat readiness | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection refuses newer typing or pane disposal during chat readiness | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection bounds concurrent requests and reports dropped confirmation without resending | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native assets persist portable bytes correlate failure cancellation and forbid locked uploads | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion closes only exact URI tabs across groups before guarded unlink and isolates refresh failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion cancels dirty pending recovery unconfirmed panes and close cancellation without unlink | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion excludes reopen until close settles and attempts reopen on unlink failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch save refresh admission is exact URI scoped and activation owns one disposable save listener | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native open awaits renderer initialization and reports failed or disposed initialization without changing the file | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch rich-editor off path explicitly opens the same native file in the text editor | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch initialization failure offers explicit same-file text fallback and never auto-opens it | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native duplicate deletion requests share one close unlink and refresh operation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native locked panes refuse Undo Redo including a lock acquired during command drain | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native Save flush is bounded and explicit Save never re-enters its own queue | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native Save flush can promote the captured pending draft without entering the command queue | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native captured lock keeps admission permitted until acknowledgement and cancels without a late lock | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock requests are idempotent while pending and stale replay never changes the preference | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock cancellation restores provisional preference before a later request commits | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lost lock confirmation resynchronizes the actual committed mode and delayed original cannot execute after cancellation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock preference rollback also covers source changes and close during persistence | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | Trailing-gap scheduler continuous typing supersession and disposal | `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` |
| pass | scratch editor protocol accepts every declared variant and rejects extra keys across channels | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol rejects invalid sessions, ancestry, versions and malformed payloads | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol enforces UTF-8 note and encoded message bounds without truncation | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor assets have a separate decoded image bound and reject malformed upload actions | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch worker bounds startup timeout cancellation epoch and queued data transfer | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch exact configured codec and real blob worker agree under packaged CSP | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch packaged host worker independently validates Markdown without DOM or native access | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | Captured Save Send Undo Redo lock barriers and native Save reentrancy | `vscode-plugin/src/panels/__tests__/scratch-action-flush.test.ts` |

**integration: Actual independent validation overlap and captured action barriers**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | actual configured and independent workers overlap and captured Save waits for both exact successes | `vscode-plugin/src/panels/__tests__/scratch-concurrent-workers.test.ts` |
| pass | Later typing retained through action flush failure and pane disposal | `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` |
| pass | Actual Milkdown immediate render and resumed typing during delayed validation | `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference defaults safely and surfaces persistence failures without poisoning later changes | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch refused draft stays recovery-only after the older edit acknowledgement | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference preserves its committed default when persistence and restoration fail | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | real configured and host worker candidate reuse preserves fidelity and cold fallback | `vscode-plugin/src/panels/__tests__/scratch-candidate-workers.test.ts` |
| pass | scratch renderer preserves newer real Milkdown typing across older and duplicate acknowledgements | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |
| pass | scratch synchronization modules pass host and browser production typechecks | `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-action-flush.test.ts` | 0 | 1 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` | 0 | 1 | 23.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-candidate-workers.test.ts` | 0 | 1 | 2.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` | 0 | 9 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-concurrent-workers.test.ts` | 0 | 1 | 2.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 30 | 5.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` | 0 | 4 | 0.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 7.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` | 0 | 1 | 6.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` | 0 | 1 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` | 0 | 3 | 1.6 s |  |

## t24

Run at 2026-11-29T05:57:56.280Z on commit `d14e0295f`. Tests check: **passed**. 203 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: Packaged concurrent validation fidelity CSP and affected editor regressions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | runReachabilityProbe pushes the derived running/stopped/errored state into the status surface | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | runReachabilityProbe degrades a hung probe to errored within the bounded deadline | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | runReachabilityProbe never throws even if reachability() rejects | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | activateExtension returns synchronously without throwing and leaves status at unknown until the probe resolves | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | the extension package is scaffolded (package.json + tsconfig + activate/deactivate entry) | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | only extension.ts imports vscode, and it reaches the daemon only via the shared ipc-client (k2/k5) | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | a stopped, installed daemon is started once after the probe, as a plain start, and the status shows running | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | no start is attempted for a running or errored daemon, for a daemon that is not installed, or when no controller is given | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | a start is skipped when the fresh reachability check just before it finds the daemon running | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | a failed or throwing start leaves an errored status with the reason, is not retried, and never rejects into activation | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | a start that reports success while the daemon is still unreachable is shown as errored with the reason 'the daemon did not answer after start' | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | runReachabilityProbe answers the state it pushed into the status surface | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | the extension entry passes the daemon lifecycle controller into the activation | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | activation calls onSettled once after the probe and any start have finished, also when the probe or the start fails or throws | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | the extension entry runs the settings pull, the update check and onboarding only after activation has settled | `vscode-plugin/src/__tests__/activation.test.ts` |
| pass | extension.ts gates the chat command on insrc.chat.enabled (config read) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension.ts constructs createChatPanelHost with the real injected vscode seams + memento store | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | the chat host + protocol + store modules are vscode-free | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | package.json contributes the chat command + the insrc.chat.enabled config (default on) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S006: package.json contributes insrc.chat.diffView (string enum chat\|editor, default chat) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S006: extension.ts reads insrc.chat.diffView (full dotted key) + injects editGovernance seams | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | chat wiring: the governance deps carry relPath and no computeDiff, and git is run with the given environment | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S006: the edit-governor module is vscode-free | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | group-lock: package.json contributes insrc.chat.lockGroup (boolean, default true, machine scope) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | group-lock: extension.ts wires thin seams into createChatGroupLock and attaches it in the one panel adapter | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | group-lock: the module is vscode-free | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S007: package.json contributes the insrc.chat.docsReview command | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S007: extension.ts wires the docs-review host inside the chat gate over the shared client | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | S007: the docs-review host + client modules are vscode-free | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | editor-title: the chat opens from an editor/title icon, NOT an Activity Bar container | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | editor-title: the real insrc icon SVGs exist, are non-empty, and ship in the .vsix | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | editor-title: extension.ts opens the chat as an editor-tab panel + gates the icon, docs-review intact | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | the extension passes a file-backed lock registry and the turnLockTimeoutMs setting | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | package.json contributes insrc.chat.turnLockTimeoutMs (number, default 600000, minimum 1000) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | the extension builds a session output on ~/.insrc/chat-output, passes it to the provider registry, and wires onEvict and the start-up sweep | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension.ts runs the migration before it builds the file store over join(PATHS.insrc, 'chat-sessions') with the session cap and the onEvict, and the output sweep keeps the store's ids and the migration's kept ids | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: the store is built on ~/.insrc/chat-attachments, the picker and opener are injected, onEvict removes a session's attachments and the start-up sweep uses the same keep set | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: without a queue the chat command, the chat-ready context, the chat tab serializer and the review host's notifyChat are not set up, and with a queue they are | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: package.json lists insrc.chat.open in menus.commandPalette only when insrc.chat.ready | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: a restored chat tab gets the chat's current title, since VS Code keeps the title a tab was saved with | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: the repo-config panel probes mcp.status WITH the selected repo path, so the project-layer .vibe/config.toml counts for vibe | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension scratch wiring binds native editor browse host and one scoped save refresh | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: scratch-new title acquisition end-to-end — prompt cancelled -> no create + unchanged list; prompt answered -> create + list refresh + document open | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: scratch-new with a FAILING create still re-sends the list but WITH the error field (the menu must not look healthy after a failed create) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: ISSUE-3183af2a defect 1 — a FAILING browse refresh does NOT skip opening the new document; a failed open is logged, not silent | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: scratch-delete with a FAILING delete still re-sends the list but WITH the delete error field; the panels are still closed/refreshed; a later successful delete clears it (t7 delete-failure surfacing) | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: scratch-list error field renders the unavailable row and a later success recovers; host switch cases for all six webview->host messages and both host->webview pushes | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension-chat-wiring.test.ts: send-to-chat reveals the chat panel, awaits the ready handshake, then pushes insert-into-input capped at 65,536 UTF-8 bytes; disposed chat drops silently | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | scratch checked selection route preserves paragraphs caps UTF-8 and only inserts after exact chat readiness | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch checked selection route refuses disposed replacement stale source and rejected delivery | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch checked selection readiness timeout is bounded and disposed targets cannot post | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch creation uses the shared refresh boundary without suppressing opening when refresh fails | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch host distinguishes created but open failed from create failure and catches all intent boundaries | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch resolver returns stable home/basename identity without reading content or writing | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch resolver refuses escaping ids, missing files, symlinks, directories and swapped inodes | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch resolver uses no-follow on real files and preserves existing contents | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: listScratches returns entries sorted by mtime desc with id/name/mtime/size (ENOENT->[], non-.md skipped, limit cap, ties id asc) | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: listScratches surfaces ScratchStoreError on a non-ENOENT readdir failure | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: createScratch writes <yyyymmdd-hhmmss>-<slug>.md via temp write + link()+unlink publication (never rename), collision ladder -2/-3, slug rules incl. all-symbol fallback 'scratch'; entry appears at list head | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: refusal tests — ids '.', '..', traversal strings, symlinks and directories named *.md cause ScratchRefused with ZERO fs mutation calls recorded by fake-scratch-fs | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: ENOENT mapping — readdir ENOENT -> []; absence before lstat and disappearance between lstat and final read/unlink -> ScratchNotFound (read) / success (delete, idempotent) | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: readScratch opens with O_RDONLY\|O_NOFOLLOW + fstat single-fd regular-file check — symlink swapped in after validation yields ELOOP -> ScratchRefused; error mapping EACCES/ENOSPC/EROFS -> ScratchStoreError | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: createScratchStore with fs omitted defaults to the node adapter (production path passes only { root, logger }) | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: concurrent-create race with two independent store instances over the same real tmp dir — both racing creates succeed with distinct files, contents intact (link()+unlink exclusive publication, EEXIST suffix retry) | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: a failed create before link() leaves no visible *.md and removes the temp best-effort | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: a post-publication lstat failure does NOT fail createScratch — the scratch file exists, so the create succeeds with degraded metadata and a warning (CR attempt-6 t1 MED) | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: listScratches skips entries whose lstat fails between readdir and lstat | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: updateScratch happy path writes full text and replaces content; id validation refusal (outside-root, symlink, non-.md) → ScratchRefused; missing file → ScratchNotFound; write failure leaves destination unchanged and unlinks temp; temp path occupied by a symlink or existing file → exclusive create fails (EEXIST/ELOOP) and nothing is written outside the root | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: r29 CR-MED — when the backup->destination restore link itself fails persistently, the restore RETRIES link() and then gives up WITHOUT any rename, leaving the backup on disk (original inode preserved) — the destination name is simply left absent, never clobbered | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: r30 CR-MED — the link-only restore NEVER clobbers a concurrently recreated destination: every backup->destination link fails EEXIST once the name is back, the restore stops at the first EEXIST, and the other writer's file survives; no rename exists to race | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: r32 CR-MED — the backup is taken at the PER-ATTEMPT validated inode, not once up front: when the destination is replaced A→B after the initial lstat but before the loop validates it, a failed publish restores B (the inode the loop actually validated and unlinked), never the stale A | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: r33 CR-MED — a replacement swapped in AFTER the fd fstat but before the backup link (or before the unlink) is refused: the backup inode is checked against the fd-validated inode and the name is re-lstat'd immediately before the unlink, so the wrong inode is never backed up and never unlinked | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: updateScratch bumps mtime so listScratches reflects the save | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: writeFile/copyFile-style symlink seeding helper not used — deleteScratch on a symlink refuses and the symlink target is untouched | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | Captured Save Send Undo Redo lock barriers and native Save reentrancy | `vscode-plugin/src/panels/__tests__/scratch-action-flush.test.ts` |
| pass | Later typing retained through action flush failure and pane disposal | `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` |
| pass | scratch pending drafts require exact current-generation authorization and explicit refusal | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch durable staged drafts do not apply until exact explicit admission and clear only after delivered ack | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch historical drafts without apply remain recoverable and never implicitly authorize native edits | `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` |
| pass | scratch actual Crepe upload display picker and URL paste callbacks preserve portable Markdown without failed references | `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` |
| pass | scratch assets validate image content size and exclusive portable names without overwriting | `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` |
| pass | scratch assets refuse symlink roots files traversal and outside-workspace picks | `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` |
| pass | scratch image reads refuse non-regular FIFO inputs without waiting for a writer | `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` |
| pass | scratch migration removes every legacy document channel consumer and retains six chat intents with rich default | `vscode-plugin/src/panels/__tests__/scratch-editor-migration.test.ts` |
| pass | scratch native adapter drains captured save and routes undo redo to the exact active custom document | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter awaits asynchronous receipt delivery and retains a dropped draft | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter rejects unrelated URIs and disposes listeners without cancelling accepted work | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native save hook drains pending source and idle external changes broadcast without edits | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch editor HTML accepts the production nonce and only a bounded opaque pane session | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter refuses commands when source changes during asynchronous validation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter requires a matching renderer focus acknowledgement before Undo | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter drains pending edits before both Undo and Redo | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native adapter rejects a waiting resolve when shutdown starts | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection Send drains its captured draft and inserts once despite duplicate messages | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection refuses external source changes before Send and during chat readiness | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection refuses newer typing or pane disposal during chat readiness | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native selection bounds concurrent requests and reports dropped confirmation without resending | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native assets persist portable bytes correlate failure cancellation and forbid locked uploads | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion closes only exact URI tabs across groups before guarded unlink and isolates refresh failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion cancels dirty pending recovery unconfirmed panes and close cancellation without unlink | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion excludes reopen until close settles and attempts reopen on unlink failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch save refresh admission is exact URI scoped and activation owns one disposable save listener | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native open awaits renderer initialization and reports failed or disposed initialization without changing the file | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch rich-editor off path explicitly opens the same native file in the text editor | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch initialization failure offers explicit same-file text fallback and never auto-opens it | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native duplicate deletion requests share one close unlink and refresh operation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native locked panes refuse Undo Redo including a lock acquired during command drain | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native Save flush is bounded and explicit Save never re-enters its own queue | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native Save flush can promote the captured pending draft without entering the command queue | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native captured lock keeps admission permitted until acknowledgement and cancels without a late lock | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock requests are idempotent while pending and stale replay never changes the preference | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock cancellation restores provisional preference before a later request commits | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lost lock confirmation resynchronizes the actual committed mode and delayed original cannot execute after cancellation | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch lock preference rollback also covers source changes and close during persistence | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | Milkdown lockfile pins one compatible dependency graph | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch editor emits local browser JS/CSS alongside CJS and includes them in a real VSIX | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch editor HTML permits local assets while blocking connections and untrusted policy input | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch production manifest keeps scratch-only opt-in association and native uninstall entry | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference defaults safely and surfaces persistence failures without poisoning later changes | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch refused draft stays recovery-only after the older edit acknowledgement | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch lock preference preserves its committed default when persistence and restoration fail | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | scratch production browser bundle boots under local CSP with no initial write and locked explicit Send | `vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts` |
| pass | scratch editor protocol accepts every declared variant and rejects extra keys across channels | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol rejects invalid sessions, ancestry, versions and malformed payloads | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor protocol enforces UTF-8 note and encoded message bounds without truncation | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch editor assets have a separate decoded image bound and reject malformed upload actions | `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` |
| pass | scratch queue serializes minimal edits and coalesces acknowledged descendants | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue rejects new-sequence stale-base descendant authorization after its parent applies | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue retains every newer draft while an old ack promotes only the latest snapshot | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue rejects stale, cross-session and conflicting duplicate input without reapplying | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue external changes freeze pending edits and preserve both canonical and competing drafts | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue does not apply without persisted receipt and lets accepted work finish after pane disposal | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue captured-sequence barrier waits across asynchronous ack and promotion delivery | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue shares one apply lane across competing panes without overwriting either draft | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue reports an oversized external document without sending an oversized snapshot or writing | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue promotions preserve the reported parent and require its acknowledged base | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch queue cannot reuse a historical edit identity at a new sequence | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
| pass | scratch selection source proof retains original base across promotion and refuses unrelated updates | `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` |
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
| pass | Independent background host admission verified-base cache and stale apply recheck | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | Host executor fidelity corpus parity and failure recovery | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | scratch host cancellation cannot reopen a current or mismatched authorization | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |
| pass | Actual Milkdown immediate render and resumed typing during delayed validation | `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` |
| pass | Trailing-gap scheduler continuous typing supersession and disposal | `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` |
| pass | scratch Markdown host and browser modules pass their production TypeScript configurations | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown refuses structural or raw syntax loss and keeps both source and draft | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown host grammar independently admits supported edits and refuses unsupported base laundering | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown corpus uses real Milkdown in Chrome and preserves source on open, lock and selection | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown independently rejects a self-consistent codec that erases image alt semantics | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown refuses transient image URLs from any authoring route without laundering the source | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch Markdown keeps uniform CRLF proposals exact and refuses mixed EOL without changing source | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch custom literal admission bounds unmatched delimiter scans at the full note limit | `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` |
| pass | scratch browse preserves unbounded table icons CSP escaping singleton lifecycle and quiet refresh | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch browse and chat document actions delegate to native lifecycle without reading or saving a second buffer | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch browse surfaces deletion failure preserves file and catches row open rejection | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch browse rejects stale render after disposal or a newer list and reports factory failure | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch composer cap retains complete Unicode code points including the ellipsis budget | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | scratch refresh coalesces save bursts and independently catches browse and menu failures without opening UI | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | scratch refresh retains a save arriving during refresh and disposal stops the next consumer | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | scratch refresh does not lose a request queued at completion of the prior pass | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | scratch worker bounds startup timeout cancellation epoch and queued data transfer | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch exact configured codec and real blob worker agree under packaged CSP | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | scratch packaged host worker independently validates Markdown without DOM or native access | `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` |
| pass | candidate proofs require successful full edits and retain one immutable handoff | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | candidate client binds executor identity canonical bytes digest and version without replay | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | candidate invalidation during active intent prevents late cache repopulation | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | canonical controller adopts only accepted successful exact native application | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | matching document state remains provisional until exact own acknowledgement | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | pre-apply supersession and refusal require cold verification at the identical source key | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | real configured and host worker candidate reuse preserves fidelity and cold fallback | `vscode-plugin/src/panels/__tests__/scratch-candidate-workers.test.ts` |
| pass | validation intent is closed identity only and never authorizes an unstaged or mismatched draft | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | durable preparation joins either completion order without writing from one result alone | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | preparation coalesces latest durable intent and bounds active and queued work across panes | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | captured application cannot be evicted by later read-only preparation | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | stale preparation outcomes source conflicts refusal and closure cannot apply or freeze newer typing | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | evicted prepared proof falls back to a fresh exact independent check | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | current independent executor failure rejects the join and retains staged text | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | closed unapplied pane sessions release snapshots while durable recovery and accepted work own their lifetime | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | newer typing during failed validation recovery persistence survives and can be freshly authorized | `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` |
| pass | actual configured and independent workers overlap and captured Save waits for both exact successes | `vscode-plugin/src/panels/__tests__/scratch-concurrent-workers.test.ts` |
| pass | scratch final qualification accounts for every task acceptance check and full-bound native sample | `vscode-plugin/src/panels/__tests__/scratch-editor-qualification.test.ts` |
| pass | scratch reopening uses the exact active initialized pane when tab-group and panel columns disagree | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch reopening waits for active exact-document identity and preserves pinned-session disposal | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch bounds reject local and CodeMirror edits safely and link field paste waits for confirmation | `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` |
| pass | scratch same-panel renderer restart rotates host session and rejects old messages while duplicate readiness is harmless | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch same-panel renderer restart retains the old pending draft and gives the new renderer an independent sequence | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch same-panel renderer restart drains accepted native work before its new canonical snapshot | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch disposing the physical panel during renderer restart cannot attach a replacement after accepted work drains | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch rejected-size staging leaves recoverable state and generation unchanged | `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` |
| pass | scratch failed-draft fallback preserves full Markdown and embedded controls own file paste drop and Undo | `vscode-plugin/src/panels/__tests__/scratch-failure-controls.test.ts` |
| pass | scratch native fallback refuses pending drafts after recovery failure across direct disabled and failure-notice routes | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native fallback also refuses a durable but unapplied draft | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |

**live: Supported-floor/current concurrent validation native lifecycle authoring and interrupted recovery**

Reported by the builder, not run by the gate: **pass**. Evidence: /tmp/.insrc/scratchpad-round2-save-functional-qualification.json

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/__tests__/activation.test.ts` | 0 | 15 | 0.6 s |  |
| `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` | 0 | 76 | 0.8 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` | 0 | 5 | 0.5 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` | 0 | 21 | 0.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-action-flush.test.ts` | 0 | 1 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` | 0 | 1 | 23.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-candidate-workers.test.ts` | 0 | 1 | 2.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` | 0 | 6 | 0.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-concurrent-validation.test.ts` | 0 | 9 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-concurrent-workers.test.ts` | 0 | 1 | 3.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-admission.test.ts` | 0 | 3 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` | 0 | 1 | 1.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets.test.ts` | 0 | 3 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-migration.test.ts` | 0 | 1 | 0.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 38 | 6.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` | 0 | 4 | 1.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-production-browser.test.ts` | 0 | 1 | 1.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-protocol.test.ts` | 0 | 4 | 0.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-qualification.test.ts` | 0 | 1 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-queue.test.ts` | 0 | 12 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-recovery.test.ts` | 0 | 9 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-state.test.ts` | 0 | 2 | 7.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-failure-controls.test.ts` | 0 | 1 | 2.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` | 0 | 3 | 0.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-browser.test.ts` | 0 | 1 | 6.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-idle-validation.test.ts` | 0 | 1 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-markdown.test.ts` | 0 | 8 | 24.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` | 0 | 5 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` | 0 | 3 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-review-regressions.test.ts` | 0 | 2 | 2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-validation.test.ts` | 0 | 3 | 1.7 s |  |
