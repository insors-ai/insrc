<!-- insrc:artifact TESTS-ccaff8742f67c4ff-s1 -->

# Tests: ccaff8742f67c4ff s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## s1

Run at 2026-11-29T16:39:47.996Z on commit `118787520`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: projectOutbox/projectSessionOutbox set running to this session's processing message (text+attachments), absent otherwise**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | outbox projection: the chat's own processing message is running (text + attachment count), absent otherwise, on both projectors | `vscode-plugin/src/chat/__tests__/chat-outbox.test.ts` |

**unit: renderOutbox sets #insrc-pprompt from v.running (snippet text, full text in title) and clears it when absent**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: the progress bar shows the current prompt and the outbox next is queued-only | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: panel summary shows "next: ..." only when waiting.length>0; processing-only shows count without next; empty hides the panel**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: the progress bar shows the current prompt and the outbox next is queued-only | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | chat shell: the outbox queued list is a details/summary panel — collapsed on first display, expansion preserved across same-session refreshes, summary shows count + next-message snippet per the mixed-state policy | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: session-restored clears the progress prompt**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat shell: the progress bar shows the current prompt and the outbox next is queued-only | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**contract: CHAT_SHELL_PIN chars/bytes/sha256**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1 pin: the default rendered chat shell matches the pinned hash (sha256/chars/bytes) | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**contract: chat-theme before.ids gains insrc-pprompt + .pprompt selector**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat theme: every selector and element id of the shell and the row renderer from before the change is still present, the added selectors are exactly the listed ones, and the shell is still one nonce'd inline script under the same policy | `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-outbox.test.ts` | 0 | 5 | 0.3 s |  |
| `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` | 0 | 61 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/chat-theme.test.ts` | 0 | 12 | 0.4 s |  |
