<!-- insrc:artifact TESTS-2385b826b93bfd27-s1 -->

# Tests: 2385b826b93bfd27 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 11 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## s1

Run at 2026-11-29T10:43:15.081Z on commit `ec71072ac`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**unit: chat shell: the queued panel sits above the chat input — the outbox band (with details#insrc-obpanel inside) precedes .inputbar in the shell**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: the queued panel sits above the chat input — the outbox band (with details#insrc-obpanel inside) precedes .inputbar in the shell | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: chat shell: setProgress/setIdle share one update path — per-phase icon glyph in an aria-hidden .plabel, status text via role=status, elapsed aria-hidden, unknown-label fallback**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: setProgress/setIdle share one update path — per-phase icon glyph in an aria-hidden .plabel, status text via role=status, elapsed aria-hidden, unknown-label fallback | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | chat shell: the progress widget is never hidden: idle at the start, working after turn-running, idle after done, error, Stop and session-restored | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | session restore uses stored phase and elapsed time without another provider event | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: chat shell: the outbox queued list is a details/summary panel — collapsed on first display, expansion preserved across same-session refreshes, summary shows count + next-message snippet per the mixed-state policy**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: the outbox queued list is a details/summary panel — collapsed on first display, expansion preserved across same-session refreshes, summary shows count + next-message snippet per the mixed-state policy | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | chat shell: the outbox band is present only with the queue, and the queue hint replaces the input placeholder only with it; an outbox message draws its rows and summary and each action posts its seq; with the queue a submit does not mark the turn running | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: chat shell: outbox rows render a state icon + visible preview identifier, with per-row-labeled actions and focus moved to the summary (or input) when a rebuild removes the focused row**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: outbox rows render a state icon + visible preview identifier, with per-row-labeled actions and focus moved to the summary (or input) when a rebuild removes the focused row | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | a retrying row shows 'attempt n of 3', a countdown, a retry-now button and a cancel button, and retry-now posts outbox-retry-now with its seq | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: chat shell: snippet policy — leading blank lines skipped, attachment-only and empty fallbacks, long-line truncation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: snippet policy — leading blank lines skipped, attachment-only and empty fallbacks, long-line truncation | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: chat shell: the shell pin (chars/bytes/sha256) matches the updated shell**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1 pin: the default rendered chat shell matches the pinned hash (sha256/chars/bytes) | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: chat theme: shell ids/selectors/style-block fixture matches the updated shell (insrc-obpanel/insrc-obpanel-sum ids, .outbox__panel/.outbox__icon/.outbox__preview selectors)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat theme: every selector and element id of the shell and the row renderer from before the change is still present, the added selectors are exactly the listed ones, and the shell is still one nonce'd inline script under the same policy | `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` |

**smoke: browser smoke: keyboard navigation and accessible names of the progress status and the queued panel (native focus restoration, role=status announcements)**

Reported by the builder, not run by the gate: **pass**. Evidence: RUN in a real browser (code-review round, commit ec71072ac): google-chrome --headless=new over CDP (Runtime.evaluate + trusted Input.dispatchKeyEvent) on runShell({queue:true}).html with an acquireVsCodeApi stub. 29/29 checks pass (/tmp/smoke-2385b826-results.json), now including: row aria-label/title carry the FULL message text, hidden .outbox__full node (computed 1px) referenced by each action via aria-describedby, and the session boundary — an ignored other-session view keeps expansion, a real session-restored switch closes+clears the disclosure, and the new session renders collapsed; plus native Enter-toggle, focus restoration to summary/input, open preserved across same-session rebuilds, phase-driven glyphs, role=status + hidden .ptext.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` | 0 | 54 | 0.8 s |  |
| `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` | 0 | 12 | 0.6 s |  |
