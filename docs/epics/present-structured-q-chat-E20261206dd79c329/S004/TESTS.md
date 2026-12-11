<!-- insrc:artifact TESTS-dd79c32976299859-s4 -->

# Tests: dd79c32976299859 s4

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 16 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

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

## t3

Run at 2026-12-11T14:51:55.397Z on commit `5884ce923`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: native v2 recovery publication and v1 migration are atomic and lossless**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native v2 recovery publication and v1 migration are atomic and lossless | `vscode-plugin/src/chat/__tests__/qa-v2-publication.test.ts` |
| pass | v2 recovery refuses unverified scope ownership proofs and damaged committed storage | `vscode-plugin/src/chat/__tests__/qa-v2-publication.test.ts` |

**integration: recovery publication uncertainty retains actual work and identical retry semantics**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | recovery publication uncertainty retains actual work and identical retry semantics | `vscode-plugin/src/chat/__tests__/qa-v2-publication.test.ts` |
| pass | automatic migration fault boundaries retain either old or complete recovery state | `vscode-plugin/src/chat/__tests__/qa-v2-publication.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-v2-publication.test.ts` | 0 | 4 | 0.9 s |  |

## t4

Run at 2026-12-11T15:04:27.968Z on commit `a82c21bae`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: generic session writes preserve canonical v2 recovery audit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | generic session writes preserve canonical v2 recovery audit | `vscode-plugin/src/chat/__tests__/qa-v2-wrappers.test.ts` |
| pass | v2 generic reads preserve damaged committed prefixes and recover only safe tails | `vscode-plugin/src/chat/__tests__/qa-v2-wrappers.test.ts` |
| pass | explicit v2 admission preserves legacy history while default admissions stay v1 | `vscode-plugin/src/chat/__tests__/qa-v2-wrappers.test.ts` |

**integration: v2 capability routing and retention preserve physical ownership and staging pins**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | v2 capability routing and retention preserve physical ownership and staging pins | `vscode-plugin/src/chat/__tests__/qa-v2-wrappers.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-v2-wrappers.test.ts` | 0 | 4 | 0.9 s |  |
