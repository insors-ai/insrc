<!-- insrc:artifact TESTS-37ba4df2d254b5ee-s1 -->

# Tests: 37ba4df2d254b5ee s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 10 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## s1

Run at 2026-11-29T08:31:09.055Z on commit `d7aea2b24`. Tests check: **passed**. 10 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: renderShellFor(SHELL_BASELINE.nonce)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1 pin: the default rendered chat shell matches the pinned hash (sha256/chars/bytes) | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: box keydown recall source**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1 source: the rendered shell is one nonce’d script containing the promptHist/histPos state machine — doSubmit capture, unmodified-arrow recall branch, input listener, session-restored reset | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: box input listener source**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1 source: the rendered shell is one nonce’d script containing the promptHist/histPos state machine — doSubmit capture, unmodified-arrow recall branch, input listener, session-restored reset | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: doSubmit source**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1 source: the rendered shell is one nonce’d script containing the promptHist/histPos state machine — doSubmit capture, unmodified-arrow recall branch, input listener, session-restored reset | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: session-restored source**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1 source: the rendered shell is one nonce’d script containing the promptHist/histPos state machine — doSubmit capture, unmodified-arrow recall branch, input listener, session-restored reset | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**unit: SHELL_BASELINE pin**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1 pin: the default rendered chat shell matches the pinned hash (sha256/chars/bytes) | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**integration: runShell executed prompt-history recall state machine**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1: submitted prompts are captured and ArrowUp/ArrowDown in the empty box navigate them newest-first, clamped, ending empty (continuous Up-Up-Down-Down) | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | 37ba4df2d254b5ee/s1: recall entry requires an empty box; edits exit recall via the input event; modifier-only and modified arrows never touch recall; programmatic insert-into-input exits recall | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |
| pass | 37ba4df2d254b5ee/s1: Ctrl+Enter exits recall after inserting its newline, and an attachment-only (blank-box) submit posts but is not captured in history | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**integration: session-restored resets prompt history and recalling composer only**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | 37ba4df2d254b5ee/s1: an accepted session-restored resets history and clears a recalling composer, but preserves an authored draft; a stale restore changes nothing | `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-shell.test.ts` | 0 | 49 | 1 s |  |
