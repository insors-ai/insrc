<!-- insrc:artifact BUILD-f28801d81e17803a-s1 -->

# Build (standalone small) — Story s1

**Size class:** small  ·  **Standalone:** yes  ·  **Created:** 2026-12-04T13:43:26.070Z  ·  **Updated:** 2026-12-04T13:59:30.904Z

**Commit:** 26523fefd

## Summary

Implemented the approved standalone scratchpad toolbar and 16px document gutter in cedd97b33, 587c34b49; completed validation evidence in 26523fefd. Persistent search is leading, host-confirmed lock/unlock and unique New dated entry are trailing. Every owned action and dated chevron uses monochrome currentColor SVG with VS Code theme states. Mocks layout-preview.html/png, generated ux-mock.html and build-evidence runtime PNG/JSON are saved beside S001/LLD.md. All previous gate findings addressed: theme checks cover every owned SVG; trusted Chromium textbox input verifies alpha -> empty -> alpha Undo/Redo with isTrusted events and no host document actions; expanded long-heading/nested-list/blockquote/indented-code fixture explicitly asserts no pane or ProseMirror horizontal overflow, increasing list indentation and exact mounted code whitespace at 280/320/900px and CSS zoom 1/2. Six trusted hover probes verify both actual block-handle operations are shown, fully inside the viewport and hit-test reachable at narrow/wide widths and zoom 1/2. Code viewport test now counts real Worker scan messages, requires positive initial scans and asserts viewport scrolling/folding issues no further source scans. Latest revised tests pass; extension/webview noEmit typechecks pass; reuse and rerun the stored 12-file test mapping. Existing search/IME/focus, lock acknowledgment/refusal, dated creation/history/refusal, assets, collapse/reveal, explicit Send and rollback assertions remain. Evidence: docs/standalone/refine-scratchpad-toolbar-document-spacing-E20261204f28801d8/S001/build-evidence/qualification.json and toolbar-runtime.json. This is browser integration including trusted native textbox and pointer input; actual VS Code host/OS suites and host-theme/zoom qualification were not rerun. No extension installation or daemon restart yet.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/standalone/refine-scratchpad-toolbar-document-spacing-E20261204f28801d8/S001/build-evidence/qualification.json` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `docs/standalone/refine-scratchpad-toolbar-document-spacing-E20261204f28801d8/S001/build-evidence/toolbar-runtime.json` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `docs/standalone/refine-scratchpad-toolbar-document-spacing-E20261204f28801d8/S001/build-evidence/toolbar-runtime.png` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `docs/standalone/refine-scratchpad-toolbar-document-spacing-E20261204f28801d8/S001/layout-preview.html` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `docs/standalone/refine-scratchpad-toolbar-document-spacing-E20261204f28801d8/S001/layout-preview.png` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `docs/standalone/refine-scratchpad-toolbar-document-spacing-E20261204f28801d8/S001/ux-mock.html` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-actions-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-code-lock-contract-host.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-code-native-history-host.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-dated-creation-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-dated-find-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-dated-grouped-host.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-dated-view-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-editor-assets-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-editor-authoring-host.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-editor-pane-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-code-viewport-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-consolidated-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-edge-host.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-native-checks.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-observation-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-pane-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-production-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-production-interactions-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-rejected-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-package-rollback-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-saved-list-checks.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-toolbar-browser.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/scratch-dated-creation-browser.test.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/scratch-toolbar.test.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/scratch-editor-webview.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/scratch-editor.css` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/scratch-find-bar.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/scratch-icons.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/scratch-dated-view.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
- `vscode-plugin/src/panels/__tests__/scratch-find-code-viewport.test.ts` — **insrc-build** (2026-12-04T13:59:30.904Z)
