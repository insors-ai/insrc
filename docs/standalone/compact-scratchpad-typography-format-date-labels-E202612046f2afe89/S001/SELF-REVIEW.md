# Compact scratchpad typography and dates — critical self-review

Completed the approved implementation scope for Story `6f2afe894cbc8550/s1`. Registered Task5 validation and final human BUILD approval follow this evidence handoff.

## Result

- Title/day/entry headings are20/16/14px, line height1.4, weight600. Top inset12px; first document-block top margin0. Side gutters16px and bottom editing space60px remain.
- Day labels read `04, December 2026`; entries read `04, December 2026 14:50`. Formatting uses the original validated wall-clock components and fixed English month names. Exact canonical ISO timestamp precision/offsets/order remain source data.
- One immutable document-bound table drives display, Find and visible selection. Copy and explicit Send contain only selected visible text, with no hidden ISO aliases or collapse-control text. Source, persistence, native message schemas and saved-search projection stay unchanged.

## Findings fixed during the build

1. Stale intervening widgets could expose ISO text in body-to-body selections. All selected date owners now verify current rendered generation/text/ownership; missing, foreign, disconnected and hidden mappings refuse. Regressions cover copy and Send.
2. View failure during an active Find reveal revoked the raw-source fallback navigation. Display-only rescans retain unfinished authorization; source changes, cancellation and completed reveals remain revoked. Existing failure/cancellation tests pass.
3. Crepe inserts a virtual cursor before the title. The first-block rule now excludes presentation helpers; measured gap is12px at every tested width/zoom in locked and editable panes.
4. Trusted pointer dragging was intercepted by ProseMirror's source-selection handler. Date widget mousedown now uses native visible-text selection. Real pointer selection and Shift+Arrow changes, keyboard copy and explicit Send pass under all three token palettes.
5. Repeating the same drag after Send need not emit selectionchange. Mouseup refreshes the date selection snapshot without changing source or sending automatically.
6. Commands could operate on an older PM caret while a display date remained selected. The existing transaction guard rejects those local edits, and link/image pickers refuse before sending a request. Canonical host transactions and approved dated creation retain their existing authority. A foreign pane's selection has no ownership here. Ordinary collapsed body typing only checks endpoint ancestry; it adds no document validation/scan.

## Evidence actually checked

`build-evidence/t5/qualification.json`, `results.json`, `cleanup.json`, `child-results.jsonl`, the30 copied TAP transcripts and `test-mapping.json` retain the complete final owned Node22 run: **83 passed,0 failed,0 skipped**, all actors confirmed closed. Backend, extension and webview strict TypeScript checks passed. Source hashes bind copied production/fixture files to the canonical workspace.

Coverage includes formatter/calendar/timezone/precision; label ownership and stale display; Find counts, duplicate minutes, collapsed-day reveal, worker freshness and scan-free collapse; partial/whole/mixed selection; metadata edit safety; creation/guard/view; toolbar/lock; source/history/rollback/recovery; links/images; idle validation and input contracts.

Actual editor geometry covers280/320/900px at100/200% CSS zoom in both locked and editable panes. Trusted hit tests exercise18 width/zoom/palette combinations, with wide cases clamped to the available viewport for input reachability. The unclamped900px document metrics are covered separately. Nested lists, quote/code indentation and body typography retain existing regression checks. Hit checks resample their hover target after layout changes before testing operation-center reachability; no acceptance condition is relaxed.

Runtime `date-light.png`, `date-dark.png`, `date-contrast.png` and `date-runtime.json` are saved in the same evidence directory. The three screenshots were visually inspected for compact hierarchy, theme-derived monochrome controls, retained indentation and friendly labels. Approved layout/UX/component mocks remain beside LLD.

## Limits and handoff

These are actual browser integration and trusted browser input checks, **not a native VS Code extension-host qualification**. The stable qualification checkout starts from baseline `80205ffc9a88d301b0d33bd404022ca986a7a9fa`; it avoids active unrelated backend/native source drift. The canonical registered gate separately validates the tracked task. No new native host/theme compatibility or1MiB latency claim is made.

Automated design/code review endpoints remain unavailable; this is the recorded self-review plus registered build validation. No unresolved material finding remains in the reviewed scope. The repository's human BUILD gate remains required before local packaging/install. No automatic approval, Marketplace publication, source-data migration or daemon restart was performed.
