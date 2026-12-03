<!-- insrc:artifact TESTS-2846f076fd5f785f-s4 -->

# Tests: 2846f076fd5f785f s4

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 48 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

## t1

Run at 2026-12-01T15:11:58.635Z on commit `f839c52c3`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: PublicViewCompatibilityGate**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | dated public view compatibility preserves configured source selection history and real code mounts | `vscode-plugin/src/panels/__tests__/scratch-dated-seams.test.ts` |

**live: PublicNativeSourceCompatibility**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t1/native-final.json; final coordinator806d557c-ac86-4640-abc8-7f2e90ea5cfe (non-skipped native TAP retained), VSCode1.141.0. SAME rich Markdown module and SHA256 as browser, loaded local PNG, trusted typing and trusted renderer Backspace deletion with independent start/result/accept/confirm proof, exact native inverses, confirmed cleanup. T1-COMPATIBILITY.json binds current source/runtime hashes and retained failed gate1.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-dated-seams.test.ts` | 0 | 1 | 1.3 s |  |

## t2

Run at 2026-12-01T15:29:17.946Z on commit `4901ec111`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: DatedGrammarAndCalendar**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | dated grammar validates exact Gregorian dates times offsets and four digit years without normalization | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |
| pass | dated grammar recognizes real configured top level plain headings and preserves exact source ranges | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |
| pass | dated grammar opts in only with a complete pair and leaves marker examples inside Undated literal | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |
| pass | dated grammar refuses complete opted in malformed orphan duplicate empty or out of order sections | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |

**unit: OriginalCreationDay**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | original creation day and offset remain immutable through body edits timezone changes and DST folds | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |
| pass | explicit creation captures one coherent instant and offset including backward clocks without restamping old entries | `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-dated-model.test.ts` | 0 | 6 | 0.7 s |  |

## t3

Run at 2026-12-01T15:48:19.348Z on commit `655cb8b50`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: DayEntryRanges**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | day entry ranges bind the complete current configured document and count empty entries legacy and title | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |
| pass | projection maps paragraph body edits and ignores selection transactions while structural changes rebuild | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |

**unit: ProjectionOwnershipAndBounds**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | projection cancels stale generations replacement and disposal independently for separate panes | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |
| pass | projection yields dense full bound scans with complete counts and no arbitrary entry cap | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |
| pass | dense full bound scans and late body mapping measure real synchronous slices within four milliseconds | `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-dated-projection.test.ts` | 0 | 5 | 5 s |  |

## t4

Run at 2026-12-01T16:33:59.786Z on commit `229a5a805`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: MarkerAndHiddenRangeEditing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | production dated guards reject marker hidden and forged edits while canonical history and recovery retain exact source | `vscode-plugin/src/panels/__tests__/scratch-dated-guard.test.ts` |

**integration: GuardedHistoryAndForgedMetadata**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | production dated guards reject marker hidden and forged edits while canonical history and recovery retain exact source | `vscode-plugin/src/panels/__tests__/scratch-dated-guard.test.ts` |
| pass | dated guard native evidence binds current product and driver source to trusted independent history proof | `vscode-plugin/src/panels/__tests__/scratch-dated-guard-evidence.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-dated-guard-evidence.test.ts` | 0 | 1 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-guard.test.ts` | 0 | 1 | 2.6 s |  |

## t5

Run at 2026-12-01T18:18:31.260Z on commit `59523470b`. Tests check: **passed**. 10 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: BottomIconCreation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | bottom entry button creates a verified empty body and fences source history IME and refusal | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-browser.test.ts` |

**integration: CreationSourceFidelity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | dated creation refuses a header only draft when intended document includes an empty body paragraph | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-codec.test.ts` |
| pass | canonical root empty bodies preserve exact intent and closed independent admission | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-codec.test.ts` |
| pass | empty body exception never admits HTML aliases or nested and inline markers | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-codec.test.ts` |
| pass | explicit creation preserves legacy source bytes H1 CRLF Unicode and exact intent | `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` |
| pass | creation inserts into correct original day with stable ties and backward clock ordering | `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` |
| pass | creation refuses stale anchors and final source expansion never publishes an oversize proposal | `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` |
| pass | unsupported BOM source retains exact bytes and is never exempted from admission | `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` |
| pass | creation refuses encoded message overflow independently while final note still fits one MiB | `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` |

**integration: LegacyCreationUndoRedo**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | dated creation native evidence binds current source and raw worker bytes to separate native history | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-evidence.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-dated-creation-browser.test.ts` | 0 | 1 | 2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-creation-codec.test.ts` | 0 | 3 | 0.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-creation-evidence.test.ts` | 0 | 1 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-creation.test.ts` | 0 | 5 | 15 s |  |

## t6

Run at 2026-12-01T18:43:31.588Z on commit `0075bb277`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: DayCollapseA11y**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | day collapse keeps source selection proof and pane ownership while trusted keyboard and hidden guards remain safe | `vscode-plugin/src/panels/__tests__/scratch-dated-view.test.ts` |
| pass | bottom entry button creates a verified empty body and fences source history IME and refusal | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-browser.test.ts` |
| pass | production dated guards reject marker hidden and forged edits while canonical history and recovery retain exact source | `vscode-plugin/src/panels/__tests__/scratch-dated-guard.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-dated-creation-browser.test.ts` | 0 | 1 | 2.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-guard.test.ts` | 0 | 1 | 2.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-view.test.ts` | 0 | 1 | 2.7 s |  |

## t7

Run at 2026-12-01T19:43:37.280Z on commit `d20a1e163`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: FindDayReveal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | live Find counts hidden and unsaved rich content and expands only the authorized target day before precise reveal | `vscode-plugin/src/panels/__tests__/scratch-dated-find.test.ts` |
| pass | day expansion code mounting and viewport replies share one bounded navigation deadline | `vscode-plugin/src/panels/__tests__/scratch-find-code.test.ts` |

**integration: CanceledDayRevealAndViewportWindows**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | canceled day reveal preserves collapse preferences and viewport windows change without rescanning source | `vscode-plugin/src/panels/__tests__/scratch-dated-find.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-dated-find.test.ts` | 0 | 2 | 3.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-code.test.ts` | 0 | 3 | 5.6 s |  |

## t8

Run at 2026-12-01T19:47:54.068Z on commit `efbb522bd`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: S001S002S003CrossStory**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | dated empty paragraphs retain source authority and rendered Find excludes their raw marker | `vscode-plugin/src/panels/__tests__/scratch-dated-cross-story.test.ts` |
| pass | emitted production pane finds unsaved drafts and reveals real nested lazy code with precise caption fallback | `vscode-plugin/src/panels/__tests__/scratch-find-production.test.ts` |
| pass | Find regression: readonly refresh cannot replay a source-cancelled reveal | `vscode-plugin/src/panels/__tests__/scratch-find-consolidated.test.ts` |
| pass | scratch native adapter drains captured save and routes undo redo to the exact active custom document | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | Independent background host admission verified-base cache and stale apply recheck | `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` |

**integration: SavedListDateContent**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | saved dated Markdown keeps H1 title three physical preview lines and complete raw marker search text | `vscode-plugin/src/panels/__tests__/scratch-dated-cross-story.test.ts` |
| pass | whole cached corpus matches before cap and ranks all-title matches then recency and ASCII stable ids | `src/scratchpads/__tests__/query.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/scratchpads/__tests__/query.test.ts` | 0 | 6 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-cross-story.test.ts` | 0 | 2 | 0.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 39 | 6.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-consolidated.test.ts` | 0 | 5 | 2.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-production.test.ts` | 0 | 3 | 6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-host-validation.test.ts` | 0 | 3 | 0.7 s |  |

## t9

Run at 2026-12-02T05:56:08.516Z on commit `fe418fd0f`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: PackagedDatedRuntime**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Milkdown lockfile pins one compatible dependency graph | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | scratch editor emits local browser JS/CSS alongside CJS and includes them in a real VSIX | `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` |
| pass | dated rollback evidence binds actual native fallback and fresh restore to current package source and complete recovery preservation | `vscode-plugin/src/panels/__tests__/scratch-dated-rollback-evidence.test.ts` |

**integration: RollbackDatedMarkdown**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | real production Find rollback restore and old codec refusal preserve note and recovery bytes | `vscode-plugin/src/panels/__tests__/scratch-package-rollback.test.ts` |
| pass | rollback qualification runs from a Git-free source snapshot | `vscode-plugin/src/panels/__tests__/scratch-package-rollback.test.ts` |
| pass | dated rollback evidence binds actual native fallback and fresh restore to current package source and complete recovery preservation | `vscode-plugin/src/panels/__tests__/scratch-dated-rollback-evidence.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-dated-rollback-evidence.test.ts` | 0 | 1 | 0.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-packaging.test.ts` | 0 | 4 | 1.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-package-rollback.test.ts` | 0 | 2 | 8.2 s |  |

## t10

Run at 2026-12-03T06:40:37.214Z on commit `5f8e52d48`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

**live: NativeDatedAuthoringLifecycle**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | dated guard native evidence binds current product and driver source to trusted independent history proof | `vscode-plugin/src/panels/__tests__/scratch-dated-guard-evidence.test.ts` |
| pass | dated creation native evidence binds current source and raw worker bytes to separate native history | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-evidence.test.ts` |
| pass | dated rollback evidence binds actual native fallback and fresh restore to current package source and complete recovery preservation | `vscode-plugin/src/panels/__tests__/scratch-dated-rollback-evidence.test.ts` |

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/cohesive-fix-r1/RESULTS.md; final-runtime-binding.json binds44 exact-production native actors, current/floor production authoring and15-role lifecycle, code IME/lock/history, dated guards/creation matrix. Forward current-source evidence audits b67bec45 passed; canonical-runtime-binding.json proves registered checkout/browser and raw/shipped host equivalence.

**live: NativeGroupedFindAndAccessibility**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | emitted production pane finds unsaved drafts and reveals real nested lazy code with precise caption fallback | `vscode-plugin/src/panels/__tests__/scratch-find-production.test.ts` |

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/cohesive-fix-r1/final-runtime-binding.json; current/floor-dated-grouped.json and current/floor-production-search.json contain actual keyboard/Tab/aria/caption/lazy-folded Find and12 Search cases per host (rapid without300ms precondition plus settled; continuously focused500ms). All exact actual VSIX browser bytes, native source/version/history invariance, passive context-fenced observations and confirmed actor disposal. Native current99201847 and floorbda79202 passed.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-dated-creation-evidence.test.ts` | 0 | 1 | 1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-guard-evidence.test.ts` | 0 | 1 | 0.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-rollback-evidence.test.ts` | 0 | 1 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-production.test.ts` | 0 | 3 | 6.8 s |  |
