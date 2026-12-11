<!-- insrc:artifact TESTS-dd79c32976299859-s3 -->

# Tests: dd79c32976299859 s3

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 32 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

## t1

Run at 2026-12-07T13:51:07.672Z on commit `b9d65619d`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: persisted Q&A validation preserves exact shared semantics and component bounds**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | persisted Q&A validation preserves exact shared semantics and component bounds | `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` |

**unit: legacy absent and unsupported corrupt future Q&A states remain distinct and immutable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | legacy absent and unsupported corrupt future Q&A states remain distinct and immutable | `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` | 0 | 2 | 0.7 s |  |

## t2

Run at 2026-12-07T14:02:51.676Z on commit `eecfde49a`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Q&A acknowledgement follows durable publication and directory synchronization**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Q&A acknowledgement follows durable publication and directory synchronization | `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` |

**unit: publication-stage failures distinguish definite refusal from uncertainty**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | publication-stage failures distinguish definite refusal from uncertainty | `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` |

**integration: native session publication requires real synchronization and existing lock identity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native session publication requires real synchronization and existing lock identity | `vscode-plugin/src/chat/__tests__/qa-session-files.integration.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-files.integration.test.ts` | 0 | 1 | 0.6 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` | 0 | 2 | 0.3 s |  |

## t3

Run at 2026-12-07T14:54:57.780Z on commit `98f9d6c09`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: generic stale and forged session saves cannot replace canonical Q&A**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | generic stale and forged session saves cannot replace canonical Q&A | `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` |

**unit: Q&A retention repair replay and metadata writes preserve state and durability**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Q&A retention repair replay and metadata writes preserve state and durability | `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` | 0 | 2 | 0.6 s |  |

## t4

Run at 2026-12-07T15:11:27.696Z on commit `3cbdf7d99`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: durable Q&A transitions match S001 memory behavior across historical decisions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | durable Q&A transitions match S001 memory behavior across historical decisions | `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` |

**integration: file-backed drafts and terminal mutations enforce current ownership revision and immutable outcomes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | file-backed drafts and terminal mutations enforce current ownership revision and immutable outcomes | `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` |
| pass | independent response budget and committed-row integrity hold at the file boundary | `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` | 0 | 3 | 0.7 s |  |

## t5

Run at 2026-12-07T15:22:13.751Z on commit `09e15fb07`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: host-only durable Q&A mutations require trusted proofs and preserve delivery transitions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | host-only durable Q&A mutations require trusted proofs and preserve delivery transitions | `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` |
| pass | maximum request anchors and owner revocation preserve host boundaries | `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` |

**integration: admission anchors are durable idempotent and inert before canonical head publication**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | admission anchors are durable idempotent and inert before canonical head publication | `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` | 0 | 3 | 1 s |  |

## t6

Run at 2026-12-08T05:01:36.096Z on commit `e0037626a`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: all session wrappers forward or refuse Q&A capability without generic-save fallback**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | all session wrappers forward or refuse Q&A capability without generic-save fallback | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |

**integration: Q&A physical ownership remains pinned across unsafe roots stale copies and merged histories**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Q&A physical ownership remains pinned across unsafe roots stale copies and merged histories | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |
| pass | native completed retention preserves unsupported live and unreadable Q&A homes | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |
| pass | retention cannot resolve conflicting Q&A authority in any physical root pair | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |
| pass | root retargeting cannot hide acknowledged Q&A or redirect publication cleanup | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |
| pass | nested merge (write target > other project-side candidate > legacy global): continuity across a root flip | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: writes go to the local root while git verification holds, else to the private fallback | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: a promoted id does not resurface from the stale local copy after fallback eviction | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` | 0 | 90 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` | 0 | 5 | 0.8 s |  |

## t7

Run at 2026-12-08T05:21:01.170Z on commit `e2838a814`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Q&A transcript references paginate and deduplicate without affecting legacy roles**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Q&A transcript references paginate and deduplicate without affecting legacy roles | `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` |

**integration: canonical terminal history and unsupported reference fallback remain nonactionable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | canonical terminal history and unsupported reference fallback remain nonactionable | `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` | 0 | 2 | 0.7 s |  |

## t8

Run at 2026-12-08T05:29:18.530Z on commit `9c69be683`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: normal chat restoration binds saved Q&A drafts under a fresh owned view**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | normal chat restoration binds saved Q&A drafts under a fresh owned view | `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` |

**integration: restored outcomes stay fixed and follow-up corrections enter the ordinary message path**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | restored outcomes stay fixed and follow-up corrections enter the ordinary message path | `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` |

**integration: storage-only integration cannot enable authoring provider delivery or permissions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | storage-only integration cannot enable authoring provider delivery or permissions | `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` | 0 | 3 | 1.3 s |  |

## t9

Run at 2026-12-08T05:45:19.372Z on commit `7d54b6f1c`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: native crash boundaries preserve a complete Q&A revision and inseparable terminal intent**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native crash boundaries preserve a complete Q&A revision and inseparable terminal intent | `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` |

**integration: independent file writers reject stale views and recover after proven owner exit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | independent file writers reject stale views and recover after proven owner exit | `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` |

**integration: postpublication uncertainty cannot acknowledge or silently reapply a changed mutation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | postpublication uncertainty cannot acknowledge or silently reapply a changed mutation | `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` | 0 | 3 | 20.3 s |  |

## t10

Run at 2026-12-08T05:56:12.540Z on commit `ff70e0369`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: native file-backed widgets restore answers tabs and immutable outcomes across session lifecycle**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native file-backed widgets restore answers tabs and immutable outcomes across session lifecycle | `vscode-plugin/src/chat/__tests__/qa-session-browser.test.ts` |

**integration: delayed real file operations preserve retry decline read-only and navigation fences**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | delayed real file operations preserve retry decline read-only and navigation fences | `vscode-plugin/src/chat/__tests__/qa-session-browser.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-browser.test.ts` | 0 | 2 | 21.8 s |  |

## t11

Run at 2026-12-08T06:06:47.398Z on commit `1e3da7154`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: native durable Q&A input tab and acknowledgement meet reference performance budgets**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native durable Q&A input tab and acknowledgement meet reference performance budgets | `vscode-plugin/src/chat/__tests__/qa-session-performance.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-performance.test.ts` | 0 | 1 | 63.7 s |  |

## t12

Run at 2026-12-08T13:49:23.778Z on commit `ed8fdde6a`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: S003 canonical backend extension builds and browser import boundaries pass**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json

**smoke: S003 all required current and affected predecessor cases pass without missing or skipped coverage**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json

**smoke: S003 qualification and critical self-review bind exact sources approved artifacts and retained evidence**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S003/evidence/qualification.json
