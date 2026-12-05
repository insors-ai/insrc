<!-- insrc:artifact BUILD-6f2afe894cbc8550-s1 -->

# Build (standalone) — Story s1

**Standalone:** yes  ·  **Created:** 2026-12-04T15:28:54.074Z  ·  **Updated:** 2026-12-04T16:29:49.793Z

**Commit:** 1b0e73963

## Summary

Completed all5 approved Tasks for compact scratchpad typography and English wall-clock date labels without rewriting canonical timestamps. Task5 commit 1b0e73963 retains final83/83 passing tests across30 files, no skips, confirmed owned actor closure, backend/extension/webview typechecks, exact source hashes, trusted pointer plus Shift+Arrow selection/keyboard copy/explicit Send,18 themed hit-target checks and screenshots beside LLD. Fixed native widget dragging, repeated-selection Send refresh and stale-caret command safety; critical self-review is SELF-REVIEW.md. Evidence is actual browser integration on isolated baseline80205ffc9a88d301b0d33bd404022ca986a7a9fa with exact copied frontend source; native VSCode host qualification/new1MiB latency are not claimed. Human BUILD approval precedes packaging/install.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✓ `t5`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t1/canonical-cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t1/canonical-results.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t1/cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t1/qualification.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t1/results.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/scratch-date-labels.test.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/scratch-date-labels.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t2/0ba9fd38-f2f7-4d77-b236-50c30b7815aa-cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t2/c8ae3bb1-6a57-42bb-af46-496c49ff86ee-cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t2/ce6e791e-413b-460f-b82e-b0b5cb6cb275-cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t2/qualification.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-date-find-browser.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-find-view-browser.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/scratch-date-find.test.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/scratch-find-client.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/scratch-find-view.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/scratch-find.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t3/cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t3/qualification.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t3/results.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-date-selection-browser.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/scratch-date-selection.test.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/scratch-editor-webview.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/scratch-visible-selection.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t3/fix-cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t3/fix-results.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t4/422601b0-aef2-4508-bdda-6e40b981e09b-cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t4/422601b0-aef2-4508-bdda-6e40b981e09b-results.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t4/9e333215-fbde-4597-adbf-96c6b3b8234e-cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t4/9e333215-fbde-4597-adbf-96c6b3b8234e-results.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t4/ce197ebd-f95a-424c-b60c-67bfbe3d3d22-cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t4/ce197ebd-f95a-424c-b60c-67bfbe3d3d22-results.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t4/qualification.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-compact-date-browser.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-dated-find-browser.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/scratch-compact-date.test.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/scratch-dated-view.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/scratch-editor.css` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/SELF-REVIEW.md` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/0-vscode-plugin_src_panels___tests___scratch-compact-date.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/1-vscode-plugin_src_panels___tests___scratch-date-find.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/10-vscode-plugin_src_panels___tests___scratch-dated-guard.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/11-vscode-plugin_src_panels___tests___scratch-dated-model.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/12-vscode-plugin_src_panels___tests___scratch-dated-projection.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/13-vscode-plugin_src_panels___tests___scratch-dated-seams.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/14-vscode-plugin_src_panels___tests___scratch-dated-view.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/15-vscode-plugin_src_panels___tests___scratch-editor-assets-browser.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/16-vscode-plugin_src_panels___tests___scratch-editor-migration.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/17-vscode-plugin_src_panels___tests___scratch-editor-pane.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/18-vscode-plugin_src_panels___tests___scratch-editor-protocol.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/19-vscode-plugin_src_panels___tests___scratch-editor-recovery.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/2-vscode-plugin_src_panels___tests___scratch-date-labels.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/20-vscode-plugin_src_panels___tests___scratch-editor-state.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/21-vscode-plugin_src_panels___tests___scratch-failure-controls.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/22-vscode-plugin_src_panels___tests___scratch-find-client.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/23-vscode-plugin_src_panels___tests___scratch-find-projection.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/24-vscode-plugin_src_panels___tests___scratch-find-view.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/25-vscode-plugin_src_panels___tests___scratch-idle-browser.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/26-vscode-plugin_src_panels___tests___scratch-input-contract.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/27-vscode-plugin_src_panels___tests___scratch-package-rollback.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/28-vscode-plugin_src_panels___tests___scratch-review-regressions.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/29-vscode-plugin_src_panels___tests___scratch-toolbar.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/3-vscode-plugin_src_panels___tests___scratch-date-selection.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/4-vscode-plugin_src_panels___tests___scratch-date-ux.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/5-vscode-plugin_src_panels___tests___scratch-dated-creation-browser.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/6-vscode-plugin_src_panels___tests___scratch-dated-creation-codec.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/7-vscode-plugin_src_panels___tests___scratch-dated-creation.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/8-vscode-plugin_src_panels___tests___scratch-dated-cross-story.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/9-vscode-plugin_src_panels___tests___scratch-dated-find.test.ts.tap.txt` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/child-results.jsonl` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/cleanup.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/date-contrast.png` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/date-dark.png` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/date-light.png` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/date-runtime.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/qualification.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/results.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/build-evidence/t5/test-mapping.json` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/component-dependency.html` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/component-dependency.png` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/layout-preview.html` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/layout-preview.png` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/ux-mock.html` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `docs/standalone/compact-scratchpad-typography-format-date-labels-E202612046f2afe89/S001/ux-mock.png` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/fixtures/scratch-date-ux-browser.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/__tests__/scratch-date-ux.test.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
- `vscode-plugin/src/panels/scratch-dated-guard.ts` — **insrc-build** (2026-12-04T16:29:49.793Z)
