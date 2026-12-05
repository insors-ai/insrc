<!-- insrc:artifact TESTS-f28801d81e17803a-s1 -->

# Tests: f28801d81e17803a s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 15 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## s1

Run at 2026-12-04T13:59:30.904Z on commit `04940211a`. Tests check: **passed**. 15 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchToolbarLayout**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchToolbarLayout: persistent leading search trailing actions compact gutter and active-theme icons | `vscode-plugin/src/panels/__tests__/scratch-toolbar.test.ts` |

**integration: ScratchSearchInteractions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchSearchInteractions: first character retained query clear and keyboard focus | `vscode-plugin/src/panels/__tests__/scratch-toolbar.test.ts` |
| pass | Find bar exposes complete state counts composition errors and pane-local retained query | `vscode-plugin/src/panels/__tests__/scratch-find-pane.test.ts` |
| pass | whole-note Find preserves keyboard IME focus native-field history Save and explicit Send ownership | `vscode-plugin/src/panels/__tests__/scratch-find-pane.test.ts` |
| pass | emitted production Find matches Unicode literal corpus and versioned replacements under local CSP | `vscode-plugin/src/panels/__tests__/scratch-find-production.test.ts` |
| pass | Find regression: pointer navigation is ignored during query composition | `vscode-plugin/src/panels/__tests__/scratch-find-consolidated.test.ts` |
| pass | long CodeMirror viewport and folded gaps preserve visible match highlights without rescanning source | `vscode-plugin/src/panels/__tests__/scratch-find-code-viewport.test.ts` |
| pass | live Find counts hidden and unsaved rich content and expands only the authorized target day before precise reveal | `vscode-plugin/src/panels/__tests__/scratch-dated-find.test.ts` |

**integration: ScratchLockAndDatedActions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchLockAndDatedActions: acknowledged lock state and busy toolbar action admission | `vscode-plugin/src/panels/__tests__/scratch-toolbar.test.ts` |
| pass | toolbar entry button creates a verified empty body and fences source history IME and refusal | `vscode-plugin/src/panels/__tests__/scratch-dated-creation-browser.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |
| pass | Later typing retained through action flush failure and pane disposal | `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` |
| pass | scratch actual Crepe upload display picker and URL paste callbacks preserve portable Markdown without failed references | `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` |
| pass | day collapse keeps source selection proof and pane ownership while trusted keyboard and hidden guards remain safe | `vscode-plugin/src/panels/__tests__/scratch-dated-view.test.ts` |
| pass | real production Find rollback restore and old codec refusal preserve note and recovery bytes | `vscode-plugin/src/panels/__tests__/scratch-package-rollback.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-actions-browser.test.ts` | 0 | 1 | 24 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-creation-browser.test.ts` | 0 | 1 | 2.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-find.test.ts` | 0 | 2 | 4.3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-dated-view.test.ts` | 0 | 1 | 3 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-assets-browser.test.ts` | 0 | 1 | 1.8 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-code-viewport.test.ts` | 0 | 1 | 2.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-consolidated.test.ts` | 0 | 5 | 3.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-pane.test.ts` | 0 | 3 | 3.9 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-find-production.test.ts` | 0 | 3 | 7.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-package-rollback.test.ts` | 0 | 2 | 9.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-toolbar.test.ts` | 0 | 3 | 3.2 s |  |
