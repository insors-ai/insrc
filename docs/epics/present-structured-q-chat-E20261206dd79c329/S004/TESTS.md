<!-- insrc:artifact TESTS-dd79c32976299859-s4 -->

# Tests: dd79c32976299859 s4

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-11T11:38:48.016Z on commit `ae9572fc1`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: normal Q&A transitions preserve v1 semantics alongside authorized recovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | normal Q&A transitions preserve v1 semantics alongside authorized recovery | `src/shared/__tests__/chat-qa-recovery.test.ts` |

**unit: recovery reference transitions preserve immutable decisions and idempotent recovery identities**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | recovery reference transitions preserve immutable decisions and idempotent recovery identities | `src/shared/__tests__/chat-qa-recovery.test.ts` |
| pass | recovery proof bindings and all refusal paths preserve the current revision | `src/shared/__tests__/chat-qa-recovery.test.ts` |
| pass | canonical recovery events prevent conflicting identities attempts and resolution reuse | `src/shared/__tests__/chat-qa-recovery.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/chat-qa-recovery.test.ts` | 0 | 4 | 0.5 s |  |

## t2

Run at 2026-12-11T11:51:32.053Z on commit `46340bf3e`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Q&A readers strictly separate v1 v2 and future recovery state**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Q&A readers strictly separate v1 v2 and future recovery state | `vscode-plugin/src/chat/__tests__/qa-recovery-readers.test.ts` |
| pass | recovery projections contain current state without exposing historical audit | `vscode-plugin/src/chat/__tests__/qa-recovery-readers.test.ts` |

**unit: targeted recovery controls reject forged oversized and stale metadata**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | targeted recovery controls reject forged oversized and stale metadata | `vscode-plugin/src/chat/__tests__/qa-recovery-protocol.test.ts` |
| pass | recovery wire schemas retain independent public type parity | `vscode-plugin/src/chat/__tests__/qa-recovery-protocol.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-recovery-protocol.test.ts` | 0 | 2 | 1.5 s |  |
| `vscode-plugin/src/chat/__tests__/qa-recovery-readers.test.ts` | 0 | 2 | 0.8 s |  |
