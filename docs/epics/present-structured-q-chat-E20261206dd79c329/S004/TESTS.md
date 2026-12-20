<!-- insrc:artifact TESTS-dd79c32976299859-s4 -->

# Tests: dd79c32976299859 s4

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 56 pass, 0 fail, 0 skipped, 0 not found; 9 reported by the builder and not run by the gate.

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

## t5

Run at 2026-12-12T05:11:43.606Z on commit `40544ea92`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: protected Q&A schema4 migration preserves ordinary rows and fences open v3 writers**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | protected Q&A schema4 migration preserves ordinary rows and fences open v3 writers | `vscode-plugin/src/chat/__tests__/qa-queue-schema.test.ts` |
| pass | schema4 interruption preserves schema3 and retained backup without downgrade repair | `vscode-plugin/src/chat/__tests__/qa-queue-schema.test.ts` |
| pass | Q&A cutover rejects backup races and verifies complete persisted fencing | `vscode-plugin/src/chat/__tests__/qa-queue-schema.test.ts` |

**integration: Q&A cutover refuses unproven old hosts and native processes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Q&A cutover refuses unproven old hosts and native processes | `vscode-plugin/src/chat/__tests__/qa-queue-schema.test.ts` |
| pass | schema4 lease constraints and no-child proof do not infer missing receipt safety | `vscode-plugin/src/chat/__tests__/qa-queue-schema.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-queue-schema.test.ts` | 0 | 5 | 2.7 s |  |

## t6

Run at 2026-12-12T05:47:08.074Z on commit `7cab2d7fc`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: transactional Q&A gates preserve same-session FIFO and cross-session capacity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | transactional Q&A gates preserve same-session FIFO and cross-session capacity | `vscode-plugin/src/chat/__tests__/qa-session-gates.test.ts` |

**unit: stale eligibility snapshots cannot bypass a new Q&A gate**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | stale eligibility snapshots cannot bypass a new Q&A gate | `vscode-plugin/src/chat/__tests__/qa-session-gates.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-gates.test.ts` | 0 | 2 | 1.5 s |  |

## t7

Run at 2026-12-12T06:19:07.986Z on commit `38d30cf40`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: one logical Q&A outcome reconciles unique current attempts without ordinary message replay**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | one logical Q&A outcome reconciles unique current attempts without ordinary message replay | `vscode-plugin/src/chat/__tests__/qa-queue-outcomes.test.ts` |

**integration: completed skipped and uncertain heads reconcile queue receipts conservatively**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | completed skipped and uncertain heads reconcile queue receipts conservatively | `vscode-plugin/src/chat/__tests__/qa-queue-outcomes.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-queue-outcomes.test.ts` | 0 | 2 | 2.2 s |  |

## t8

Run at 2026-12-12T06:56:41.999Z on commit `fd21d738b`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: recovery control retries retain actual execution occupancy and current ownership**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | recovery control retries retain actual execution occupancy and current ownership | `vscode-plugin/src/chat/__tests__/qa-recovery-control.test.ts` |

**integration: scoped status and Stop cannot grant resend or target an unrelated process**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scoped status and Stop cannot grant resend or target an unrelated process | `vscode-plugin/src/chat/__tests__/qa-recovery-control.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-recovery-control.test.ts` | 0 | 2 | 3.3 s |  |

## t9

Run at 2026-12-12T07:58:27.664Z on commit `9e2a09ec5`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: explicit retry skip restart and cancellation preserve immutable Q&A outcomes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | explicit retry skip restart and cancellation preserve immutable Q&A outcomes | `vscode-plugin/src/chat/__tests__/qa-recovery-actions.test.ts` |

**integration: conflicting recovery commands and stale generations cannot create a second attempt**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | conflicting recovery commands and stale generations cannot create a second attempt | `vscode-plugin/src/chat/__tests__/qa-recovery-actions.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-recovery-actions.test.ts` | 0 | 2 | 2.8 s |  |

## t10

Run at 2026-12-12T08:31:06.616Z on commit `a91c6585a`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: producer proof installs pending Q&A without an eligibility gap**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | producer proof installs pending Q&A without an eligibility gap | `vscode-plugin/src/chat/__tests__/qa-producer-coordinator.test.ts` |

**integration: invalid stalled and replayed candidates retain supported cancellation and recovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | invalid stalled and replayed candidates retain supported cancellation and recovery | `vscode-plugin/src/chat/__tests__/qa-producer-coordinator.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-producer-coordinator.test.ts` | 0 | 2 | 2.4 s |  |

## t11

Run at 2026-12-12T09:24:12.655Z on commit `5605c25d8`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: serialized Q&A dispatch preserves origin binding and verified process completion**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | serialized Q&A dispatch preserves origin binding and verified process completion | `vscode-plugin/src/chat/__tests__/qa-dispatch-coordinator.test.ts` |

**integration: uncertain native dispatch and new question handoff never release or bypass the current gate**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | uncertain native dispatch and new question handoff never release or bypass the current gate | `vscode-plugin/src/chat/__tests__/qa-dispatch-coordinator.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-dispatch-coordinator.test.ts` | 0 | 2 | 7.7 s |  |

## t12

Run at 2026-12-12T10:20:31.475Z on commit `86cfa79e0`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: recovery transfer transactions move selected unstarted rows once in original order**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | recovery transfer transactions move selected unstarted rows once in original order | `vscode-plugin/src/chat/__tests__/qa-transfer-ledger.test.ts` |

**integration: concurrent source claims and changed selections refuse recovery transfer atomically**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | concurrent source claims and changed selections refuse recovery transfer atomically | `vscode-plugin/src/chat/__tests__/qa-transfer-ledger.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-transfer-ledger.test.ts` | 0 | 2 | 2.4 s |  |

## t13

Run at 2026-12-12T10:44:21.510Z on commit `363b79b59`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: recovery destination owns durable attachment copies after source deletion**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | recovery destination owns durable attachment copies after source deletion | `vscode-plugin/src/chat/__tests__/qa-transfer-destination.test.ts` |

**integration: failed recovery preparation retains source data and staging custody**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | failed recovery preparation retains source data and staging custody | `vscode-plugin/src/chat/__tests__/qa-transfer-destination.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-transfer-destination.test.ts` | 0 | 2 | 2.3 s |  |

## t14

Run at 2026-12-12T12:31:36.550Z on commit `1b76ebc1e`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: host recovery controls and statuses are scoped to current view record and operation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | host recovery controls and statuses are scoped to current view record and operation | `vscode-plugin/src/chat/__tests__/qa-recovery-host.test.ts` |

**integration: observational recovery and forged actions cannot mutate delivery or grant approvals**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | observational recovery and forged actions cannot mutate delivery or grant approvals | `vscode-plugin/src/chat/__tests__/qa-recovery-host.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-recovery-host.test.ts` | 0 | 2 | 5 s |  |

## t15

Run at 2026-12-12T13:47:52.982Z on commit `85e4191c1`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: recovery controls preserve readonly answers composer drafts and actionable errors**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | recovery controls preserve readonly answers composer drafts and actionable errors | `vscode-plugin/src/chat/__tests__/qa-recovery-ui.test.ts` |

**integration: recovery icons confirmation and transfer selection preserve accessibility and explicit intent**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | recovery icons confirmation and transfer selection preserve accessibility and explicit intent | `vscode-plugin/src/chat/__tests__/qa-recovery-browser.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-recovery-browser.test.ts` | 0 | 1 | 3.3 s |  |
| `vscode-plugin/src/chat/__tests__/qa-recovery-ui.test.ts` | 0 | 1 | 0.8 s |  |

## t16

Run at 2026-12-12T14:16:59.610Z on commit `d287e00e4`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: S004 integration preserves legacy chat queue selection permission and artifact authority**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | S004 integration preserves legacy chat queue selection permission and artifact authority | `vscode-plugin/src/chat/__tests__/qa-cross-story.test.ts` |

**integration: S004 compatibility retains original durable prefix protection and separate corrections**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | S004 compatibility retains original durable prefix protection and separate corrections | `vscode-plugin/src/chat/__tests__/qa-cross-story.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-cross-story.test.ts` | 0 | 2 | 2.5 s |  |

## t17

Run at 2026-12-12T15:04:17.110Z on commit `444be0bb9`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: native recovery execution crash boundaries preserve decisions without duplicate dispatch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native recovery execution crash boundaries preserve decisions without duplicate dispatch | `vscode-plugin/src/chat/__tests__/qa-execution-crash.test.ts` |

**integration: independent recovery owner races retain occupancy and reject late callbacks**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | independent recovery owner races retain occupancy and reject late callbacks | `vscode-plugin/src/chat/__tests__/qa-execution-crash.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-execution-crash.test.ts` | 0 | 2 | 202.2 s |  |

## t18

Run at 2026-12-12T15:22:09.518Z on commit `28b7d7b61`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: native recovery transfer crashes preserve messages and destination attachment custody**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native recovery transfer crashes preserve messages and destination attachment custody | `vscode-plugin/src/chat/__tests__/qa-transfer-crash.test.ts` |

**integration: transfer staging pins and cleanup survive source retention races**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | transfer staging pins and cleanup survive source retention races | `vscode-plugin/src/chat/__tests__/qa-transfer-crash.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-transfer-crash.test.ts` | 0 | 2 | 98.3 s |  |

## t19

Run at 2026-12-12T16:00:45.967Z on commit `d5cc5ce66`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: real disk and queue browser recovery restores every actionable failure state**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | real disk and queue browser recovery restores every actionable failure state | `vscode-plugin/src/chat/__tests__/qa-recovery-restoration-browser.test.ts` |

**integration: native browser recovery delays retain focus drafts exact counts and current generations**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native browser recovery delays retain focus drafts exact counts and current generations | `vscode-plugin/src/chat/__tests__/qa-recovery-restoration-browser.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-recovery-restoration-browser.test.ts` | 0 | 2 | 30.4 s |  |

## t20

Run at 2026-12-12T16:40:15.115Z on commit `c3f86c6e0`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**smoke: native provider qualification harness enforces serial owned runs and complete evidence**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native provider qualification harness enforces serial owned runs and complete evidence | `vscode-plugin/src/chat/__tests__/qa-native-qualification-harness.test.ts` |

**integration: native qualification timeouts retain actual process ownership until verified closure**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native qualification timeouts retain actual process ownership until verified closure | `vscode-plugin/src/chat/__tests__/qa-native-qualification-harness.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-native-qualification-harness.test.ts` | 0 | 2 | 38.6 s |  |

## t21

Run at 2026-12-12T17:31:12.525Z on commit `b1ac557f3`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Claude native Q&A outcomes and recovery resume the exact originating session**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T21/manifest.json; native.tap/results.json run 23c0fabb-5675-41a5-81e9-5e9cf7378a15: actual test case 'Claude native Q&A outcomes and recovery resume the exact originating session' passed, zero skipped/cancelled. Source carrier vscode-plugin/src/chat/__tests__/qa-claude-native-qualification.test.ts; details T21-SELF-CHECK.md.

**live: Claude native interrupted recovery preserves ordering process proof and independent permissions**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T21/manifest.json; native.tap/results.json run 23c0fabb-5675-41a5-81e9-5e9cf7378a15: actual test case 'Claude native interrupted recovery preserves ordering process proof and independent permissions' passed, zero skipped/cancelled. Source carrier vscode-plugin/src/chat/__tests__/qa-claude-native-qualification.test.ts; details T21-SELF-CHECK.md.

## t22

Run at 2026-12-12T18:35:53.030Z on commit `07bb8d30a`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Codex native Q&A outcomes and recovery resume the exact originating session**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T22/qa-codex-native-qualification.test.tap; canonical run 1c4497cc-5562-4d2f-b453-797347a5e1ce, explicit live+native flags, 2/2 Codex cases and 9/9 total. Full source/binary/closure binding in T22/manifest.json and T22-SELF-CHECK.md. Reported actual live execution: daemon environment cannot rerun the opt-in authenticated cases.

**live: Codex native interrupted recovery preserves ordering process proof and independent permissions**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T22/manifest.json and ../T22-SELF-CHECK.md. Actual Codex Stop/reattach/retry/skip/restart/cancel and exact immutable-response/native-history order; independent exact-command native denial with paired exit77, unchanged canary and native read-only policy. Canonical run 1c4497cc-5562-4d2f-b453-797347a5e1ce 9/9; all children closed, no skips, global MCP mutations, tool-allowlist or host approval relay claims.

## t23

Run at 2026-12-12T18:59:00.174Z on commit `36a427ba4`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Vibe native Q&A outcomes and recovery resume the exact originating session**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T23/qa-vibe-native-qualification.test.tap and manifest.json; T23-SELF-CHECK.md. Actual canonical run 861f91d9-ff10-4e43-b66b-497828d96f73 with both explicit live flags: both required Vibe cases passed; 8/8 total, zero missing/skip/cancel/fail. Exact full canonical input from native stdout cursor/session before correction; origin identity, unique-resolution acknowledgement and immutable second-group checks. These authenticated cases are builder-reported because the daemon environment lacks native opt-in.

**live: Vibe native interrupted recovery preserves ordering process proof and independent permissions**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T23/manifest.json and ../T23-SELF-CHECK.md; actual run 861f91d9-ff10-4e43-b66b-497828d96f73. Stop/reattach/retry/skip/new-context restart/cancel verified with immutable terminal and observed native input order; real per-run export/session digests. Independent exact native Bash command denied by headless ask, no file effect or host relay/allowlist claim. 206 current source hashes, one exact launcher/interpreter/frontend/runtime-package tuple, 33/33 native closures, six reaper reports and confirmed coordinator cleanup.

## t24

Run at 2026-12-12T20:08:03.628Z on commit `deed36003`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: native v2 Q&A input tabs and durable acknowledgement meet reference budgets**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native v2 Q&A input tabs and durable acknowledgement meet reference budgets | `vscode-plugin/src/chat/__tests__/qa-recovery-performance.test.ts` |

**integration: recovery activity preserves immediate typing with retained raw latency evidence**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | recovery activity preserves immediate typing with retained raw latency evidence | `vscode-plugin/src/chat/__tests__/qa-recovery-performance.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-recovery-performance.test.ts` | 0 | 2 | 155 s |  |

## t25

Run at 2026-12-12T20:36:21.345Z on commit `b891f6436`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: production Q&A authoring requires explicit flag and current qualified capabilities**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | production Q&A authoring requires explicit flag and current qualified capabilities | `vscode-plugin/src/chat/__tests__/qa-authoring-readiness.test.ts` |

**integration: disabled or lost authoring capability preserves supported restoration and recovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | disabled or lost authoring capability preserves supported restoration and recovery | `vscode-plugin/src/chat/__tests__/qa-authoring-readiness.test.ts` |
| pass | uncertain native dispatch and new question handoff never release or bypass the current gate | `vscode-plugin/src/chat/__tests__/qa-dispatch-coordinator.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-authoring-readiness.test.ts` | 0 | 2 | 2.7 s |  |
| `vscode-plugin/src/chat/__tests__/qa-dispatch-coordinator.test.ts` | 0 | 2 | 8.5 s |  |

## t26

Run at 2026-12-20T05:32:45.980Z on commit `cea8262f5`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: S004 canonical builds browser boundaries and approved companion sources pass**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T26/disposal-fix/APPROVED-ACCEPTANCE.json and retained final prepared/browser/companion/build proofs.524 unchanged source hashes; sole PLAN-only approved amendment. Native runtime artifact and evidence-index hashes reverified.

**smoke: S004 full frozen-source affected and native qualification has no missing or skipped cases**

Reported by the builder, not run by the gate: **pass**. Evidence: Pass UNDER APPROVED PLAN revision2's exact one-run exception: docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T26/disposal-fix/APPROVED-ACCEPTANCE.json. Raw run4442999a-d40d-4257-be56-f27b42696e2b remains1490/1491,sole503.7627ms latency failure,zero missing/skipped/cancelled cases. The user accepted it and approved formal PLANr2; all other required tests/native cases pass. No implementation/test-source changes; original failure preserved.

**smoke: S004 critical review and BUILD handoff bind recovery proofs sources approvals and cleanup**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T26/disposal-fix/{APPROVED-ACCEPTANCE.json,LATENCY-ACCEPTANCE.md,REVIEW.md,audit.json,evidence-index.json,upstream-def.json}. Approved PLANr2 bindings and original failed raw evidence explicitly bridged; current summary preserves Epic impact and all limitations. Human BUILD approval still required.
