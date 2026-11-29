<!-- insrc:artifact TESTS-475c05cb4d0b796a-s1 -->

# Tests: 475c05cb4d0b796a s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 14 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## s1

Run at 2026-11-29T14:44:51.063Z on commit `f108f135e`. Tests check: **passed**. 14 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**unit: markup order (band between #insrc-termwrap[tabindex=-1] and #insrc-progress, hidden by default) + one stable wrapper toggle per identity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: the pinned band sits between #insrc-termwrap and #insrc-progress and renders the pinned response through one stable collapsed wrapper (toggle count 1 for short and long answers) | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: lifecycle: host-authorized eligibility; pinLive initialised only on an authorized new turnId; first delta -> queued submit -> second delta -> done commits full text; all-tool/error keeps pinCommitted**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: the pin tracks one host-authorized response identity — pinLive initialised only on an authorized new turnId, deltas join across tool events, queued submit never truncates, done commits, all-tool/error keeps the previous response, unauthorized/replayed deltas skipped | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | chat host + shell: a cursorless (pipe) spawn publishes the real turnId before the first delta, so the pin tracks the answer live, across a mid-turn restore, and after done | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |
| pass | chat host + shell: background pipe output on a deselected chat still persists the real turnId — a mid-turn reopen keeps the pin authorized | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**unit: provenance+splice: tool/notice/late/unauthorized-turnId never pinned; rowIndex <= lastRowIndex replays skipped**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: the pin tracks one host-authorized response identity — pinLive initialised only on an authorized new turnId, deltas join across tool events, queued submit never truncates, done commits, all-tool/error keeps the previous response, unauthorized/replayed deltas skipped | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | chat shell: status/tool/replay events with unchanged pin text keep the rendered pin subtree (selection preserved); a real delta still grafts into the same wrapper | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: restore: session-restored pin (turnId group + lastRowIndex) authoritative; restore-mid-turn seeds pinLive; pin:null hides; transcript-page never alters the pin**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: session-restored pins the host-supplied turnId group (stamped notices excluded), seeds pinLive with lastRowIndex on restore-mid-turn, and transcript pages never replace it | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: disclosure: stable wrapper across the short/long threshold (toggle count 1, expansion preserved); focus fallback band-or-termwrap; expansion resets on session switch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: the stable wrapper survives the short/long threshold with expansion, focus and inner scroll preserved; focus falls back to the band or #insrc-termwrap; expansion resets on session switch | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: layout: flex:0 0 auto band; transcript still scrolls**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: the pinned band takes layout space (flex:0 0 auto) and the transcript still scrolls | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit-host: rowForEvent stamps turnId (+info); latestAssistantPin joins one turnId group with lastRowIndex, skips info rows; legacy fixture: unstamped notice after a real answer documents the disclosed trailing-run limit; multi-fragment then restore yields identical pin text**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat host: rowForEvent stamps assistant rows with turnId (+info), latestAssistantPin joins one turnId group with lastRowIndex, skips stamped info rows, and the legacy fixture documents the unstamped-notice limit | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |
| pass | chat host: latestAssistantPin joins one turnId group (fragments interleaved with tool rows), skips info rows, and reports lastRowIndex | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |
| pass | chat host: latestAssistantPin legacy fallback — rows without provenance join the trailing consecutive assistant run (disclosed: a legacy notice in that run may be selected) | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**contract: CHAT_SHELL_PIN chars/bytes/sha256**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1 pin: the default rendered chat shell matches the pinned hash (sha256/chars/bytes) | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**contract: chat-theme before.ids gains insrc-pinned + added selectors**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat theme: every selector and element id of the shell and the row renderer from before the change is still present, the added selectors are exactly the listed ones, and the shell is still one nonce'd inline script under the same policy | `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` |

**smoke: band above progress; one collapsed toggle for short AND long answers; expanded short pin crossing the threshold keeps 1 toggle + expansion + valid focus; expand mid-stream; keyboard toggle; transcript scroll unchanged when the pin grows; hiding a focused pin; session switch collapses again; tool/notice rows not pinned**

Reported by the builder, not run by the gate: **pass**. Evidence: headless Chrome CDP smoke of the rendered shell: 33/33 assertions pass (incl. keyboard/mouse toggle consistency, restore-with-pin bottom gap 0 + hidden jump control, selection in the expanded pin surviving a status event, transcript scrollTop preserved while the pin grows); results at /tmp/smoke-475c05cb-pin-results.json

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` | 0 | 312 | 10.3 s |  |
| `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` | 0 | 60 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` | 0 | 12 | 0.5 s |  |
