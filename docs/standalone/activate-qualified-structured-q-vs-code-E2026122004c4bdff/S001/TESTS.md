<!-- insrc:artifact TESTS-04c4bdff636fc8b9-s1 -->

# Tests: 04c4bdff636fc8b9 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 59 pass, 0 fail, 0 skipped, 0 not found; 9 reported by the builder and not run by the gate.

## t1

Run at 2026-12-21T08:02:51.119Z on commit `14c99b738`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**smoke: Integration manifest preserves unrelated dirty bytes and resolves baseline chat conflicts**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/evidence/T1/PRESERVATION-CHECK-20261221.json verifies all635 dirty inputs against the new PRESERVATION-BASELINE-20261221.json explicitly accepted by user on2026-12-21. STATUS.md retains historical original baseline gap; MERGE-RESUMED.json records actual upstream parents/resolutions. This pass is scoped to the accepted current baseline, not the original655-file snapshot.

**integration: Merged queue/session-lock/render-registry/activation behavior retains Q&A contracts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Q&A wait-only acquisition never stops or steals a holder on deadline | `vscode-plugin/src/chat/__tests__/session-lock.test.ts` |
| pass | session-lock: a host-only lock (cliPid null) whose hostPid now carries a different identity is replaced as stale | `vscode-plugin/src/chat/__tests__/session-lock.test.ts` |
| pass | ISSUE-516707441b5dc636 t6: rendering an older page (its user and done rows) does not end a live running row, which still shows its final duration when its result pairs | `vscode-plugin/src/chat/__tests__/render-registry.test.ts` |
| pass | extension.ts constructs createChatPanelHost with the real injected vscode seams + memento store | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | host-only durable Q&A mutations require trusted proofs and preserve delivery transitions | `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` |
| pass | extension wiring: hostStartedAt is passed wherever hostPid: process.pid is passed, with the identity-aware isAlive | `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-queue-setup.test.ts` | 0 | 18 | 0.6 s |  |
| `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` | 0 | 100 | 1.5 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-host.test.ts` | 0 | 3 | 0.9 s |  |
| `vscode-plugin/src/chat/__tests__/render-registry.test.ts` | 0 | 91 | 0.4 s |  |
| `vscode-plugin/src/chat/__tests__/session-lock.test.ts` | 0 | 22 | 1.5 s |  |

## t2

Run at 2026-12-21T08:18:29.826Z on commit `b719aca0c`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Generation pointer and journal closed schemas reject forged scope or incomplete chunks**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | generation metadata refuses forged scope, malformed journals and incomplete chunks | `vscode-plugin/src/chat/__tests__/qa-generation-metadata.test.ts` |

**integration: Native per-profile generation layout never falls back to retired source**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | native generation layout isolates profiles and refuses retired-source fallback | `vscode-plugin/src/chat/__tests__/qa-generation-metadata.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-generation-metadata.test.ts` | 0 | 2 | 0.6 s |  |

## t3

Run at 2026-12-21T08:44:25.045Z on commit `c31515cf0`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Non-repairing schema3 snapshots preserve every required source and reference**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | non-repairing schema3 snapshots preserve raw sources and reference custody | `vscode-plugin/src/chat/__tests__/qa-legacy-snapshot.test.ts` |
| pass | retained current previous and pinned output generations verify without source readers | `vscode-plugin/src/chat/__tests__/qa-legacy-snapshot.test.ts` |

**integration: Drift unreadable ambiguous cross-owner and missing attachment sources refuse publication**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | drift, missing assets, ambiguous owners and links refuse safe publication | `vscode-plugin/src/chat/__tests__/qa-legacy-snapshot.test.ts` |
| pass | foreign native repository and profile sources remain read-only without primary-scope substitution | `vscode-plugin/src/chat/__tests__/qa-legacy-snapshot.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-legacy-snapshot.test.ts` | 0 | 4 | 1.3 s |  |

## t4

Run at 2026-12-21T09:11:10.984Z on commit `e2405637f`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Genuine destination birth and schema4 cutover preserve source schema3 provenance**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | genuine destination birth and schema4 cutover preserve source provenance | `vscode-plugin/src/chat/__tests__/qa-generation-stage.test.ts` |

**integration: Supported immutable decisions retain exact bytes and unknown records remain recoverable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | immutable decisions remain exact and unsupported records retain native recovery custody | `vscode-plugin/src/chat/__tests__/qa-generation-stage.test.ts` |
| pass | changed snapshot leaves a fenced incomplete stage without publication | `vscode-plugin/src/chat/__tests__/qa-generation-stage.test.ts` |
| pass | unsupported transcript records remain read-only and block publication readiness | `vscode-plugin/src/chat/__tests__/qa-generation-stage.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-generation-stage.test.ts` | 0 | 4 | 3.6 s |  |

## t5

Run at 2026-12-21T09:21:47.504Z on commit `d513822de`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Generation attachment alias reads survive fixture source removal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | generation attachment alias reads survive fixture source removal | `vscode-plugin/src/chat/__tests__/qa-attachment-aliases.test.ts` |

**unit: Alias hash tampering traversal and ownership conflicts are refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | alias hash tampering traversal and ownership conflicts are refused | `vscode-plugin/src/chat/__tests__/qa-attachment-aliases.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-attachment-aliases.test.ts` | 0 | 2 | 2.4 s |  |

## t6

Run at 2026-12-21T09:57:24.340Z on commit `558b84909`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: All imported execution paths remain held before launch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | all imported execution paths remain held before launch | `vscode-plugin/src/chat/__tests__/qa-import-guards.test.ts` |
| pass | imported native Q&A dispatch and restart grants cannot launch or grant permission | `vscode-plugin/src/chat/__tests__/qa-import-guards.test.ts` |

**integration: Transactional FIFO capacity6 and independent permissions survive migration**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | transactional FIFO capacity6 and independent permissions survive migration | `vscode-plugin/src/chat/__tests__/qa-import-guards.test.ts` |
| pass | observational recovery and forged actions cannot mutate delivery or grant approvals | `vscode-plugin/src/chat/__tests__/qa-recovery-host.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-import-guards.test.ts` | 0 | 3 | 4.1 s |  |
| `vscode-plugin/src/chat/__tests__/qa-recovery-host.test.ts` | 0 | 2 | 6.5 s |  |

## t7

Run at 2026-12-21T10:10:56.814Z on commit `5d028c93f`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Durable stage precedes source retirement and pointer publication**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | durable stage precedes source retirement and pointer publication | `vscode-plugin/src/chat/__tests__/qa-generation-publication.test.ts` |
| pass | publication refuses live unknown writers damaged guards and changed custody | `vscode-plugin/src/chat/__tests__/qa-generation-publication.test.ts` |

**integration: Old open SQLite writers cannot bypass retirement fences**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | old open SQLite writers cannot bypass retirement fences | `vscode-plugin/src/chat/__tests__/qa-generation-publication.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-generation-publication.test.ts` | 0 | 3 | 3.5 s |  |

## t8

Run at 2026-12-21T11:30:24.942Z on commit `03a75a37b`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Interrupted retirement publication resumes same journal forward**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | interrupted retirement publication resumes same journal forward | `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` |
| pass | shared source profiles retain read-only custody without assigning historical execution | `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` |
| pass | every physical source queue must remain unchanged at publication and abort | `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` |

**integration: Prepublication abort refuses published used or advanced sources**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | prepublication abort refuses published used or advanced sources | `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` |
| pass | every physical source queue must remain unchanged at publication and abort | `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` |

**smoke: Offline helper refuses active or unknown writers without signalling them**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | offline helper refuses active or unknown writers without signalling them | `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` | 0 | 5 | 33.2 s |  |

## t9

Run at 2026-12-21T11:52:38.771Z on commit `a2ae66962`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Host routes only verified generation roots with profile isolation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | host routes only verified generation roots with profile isolation | `vscode-plugin/src/chat/__tests__/qa-generation-selection.test.ts` |
| pass | transactional FIFO capacity6 and independent permissions survive migration | `vscode-plugin/src/chat/__tests__/qa-import-guards.test.ts` |
| pass | uncommitted rows cannot mask damaged committed Q&A transcript prefixes or trigger repair | `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` |
| pass | file-backed drafts and terminal mutations enforce current ownership revision and immutable outcomes | `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` |

**integration: Legacy defaults born schema4 and retired-source refusal remain compatible**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | legacy defaults born schema4 and retired-source refusal remain compatible | `vscode-plugin/src/chat/__tests__/qa-generation-selection.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-generation-selection.test.ts` | 0 | 2 | 2.5 s |  |
| `vscode-plugin/src/chat/__tests__/qa-import-guards.test.ts` | 0 | 3 | 3.9 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` | 0 | 4 | 0.7 s |  |

## t10

Run at 2026-12-21T12:35:15.697Z on commit `c5a748647`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Migration recovery actions reject stale revision selection and duplicate action IDs**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | migration recovery actions reject stale revision selection and duplicate action IDs | `vscode-plugin/src/chat/__tests__/qa-migration-recovery.test.ts` |
| pass | migration controls keep explicit selections and scoped confirmations without touching the composer | `vscode-plugin/src/chat/__tests__/qa-migration-ui.test.ts` |

**integration: Migration UX retains composer IME focus drafts and uncertain-delivery recovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | migration UX retains composer IME focus drafts and uncertain-delivery recovery | `vscode-plugin/src/chat/__tests__/qa-migration-browser.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-migration-browser.test.ts` | 0 | 1 | 2.5 s |  |
| `vscode-plugin/src/chat/__tests__/qa-migration-recovery.test.ts` | 0 | 1 | 2 s |  |
| `vscode-plugin/src/chat/__tests__/qa-migration-ui.test.ts` | 0 | 1 | 0.6 s |  |

## t11

Run at 2026-12-21T12:49:53.420Z on commit `805c21ac9`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Release catalog binds source payload evidence approval and exact native tuple**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Release catalog binds source payload evidence approval and exact native tuple | `vscode-plugin/src/chat/__tests__/qa-release-catalog.test.ts` |

**integration: Approval overlay leaves qualified application payload byte-identical**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Approval overlay leaves qualified application payload byte-identical | `vscode-plugin/src/chat/__tests__/qa-release-catalog.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-release-catalog.test.ts` | 0 | 2 | 0.8 s |  |

## t12

Run at 2026-12-21T13:25:51.719Z on commit `3cde47b2d`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Launch-scoped installed artifact preparation detects replaced launcher or package**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Launch-scoped installed artifact preparation detects replaced launcher or package | `vscode-plugin/src/chat/__tests__/qa-runtime-preparation.test.ts` |

**integration: Owned async full-runtime probe stays outside input current and rendering hot paths**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Owned async full-runtime probe stays outside input current and rendering hot paths | `vscode-plugin/src/chat/__tests__/qa-runtime-preparation.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-runtime-preparation.test.ts` | 0 | 2 | 7 s |  |

## t13

Run at 2026-12-21T14:24:24.836Z on commit `8536fb5a6`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Qualified installed generation enables authoring and unsupported selection stays ordinary before reservation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Qualified installed generation enables authoring and unsupported selection stays ordinary before reservation | `vscode-plugin/src/chat/__tests__/qa-release-policy.test.ts` |

**integration: Postreservation freshness loss retains recovery and cannot ordinary-rerun**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Postreservation freshness loss retains recovery and cannot ordinary-rerun | `vscode-plugin/src/chat/__tests__/qa-release-policy.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-release-policy.test.ts` | 0 | 3 | 4.7 s |  |

## t14

Run at 2026-12-21T16:43:13.392Z on commit `617597f17`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Reached-boundary SIGKILL and I/O matrix retains snapshots and reconciles publication**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Reached-boundary SIGKILL and I/O matrix retains snapshots and reconciles publication | `vscode-plugin/src/chat/__tests__/qa-preservation-matrix.test.ts` |
| pass | interrupted retirement publication resumes same journal forward | `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` |
| pass | prepublication abort refuses published used or advanced sources | `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` |

**integration: Cold readers verify exact item mappings and native helper closure**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Cold readers verify exact item mappings and native helper closure | `vscode-plugin/src/chat/__tests__/qa-preservation-matrix.test.ts` |
| pass | offline helper refuses active or unknown writers without signalling them | `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-offline-maintenance.test.ts` | 0 | 5 | 43.7 s |  |
| `vscode-plugin/src/chat/__tests__/qa-preservation-matrix.test.ts` | 0 | 2 | 254.7 s |  |

## t15

Run at 2026-12-21T17:19:18.079Z on commit `d648c97d7`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Competing native profile claims and stale imported actions preserve no-overlap custody**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Competing native profile claims and stale imported actions preserve no-overlap custody | `vscode-plugin/src/chat/__tests__/qa-import-concurrency.test.ts` |
| pass | transactional FIFO capacity6 and independent permissions survive migration | `vscode-plugin/src/chat/__tests__/qa-import-guards.test.ts` |
| pass | migration recovery actions reject stale revision selection and duplicate action IDs | `vscode-plugin/src/chat/__tests__/qa-migration-recovery.test.ts` |

**integration: Unknown attempted work never auto-reattaches retries or gains permissions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Unknown attempted work never auto-reattaches retries or gains permissions | `vscode-plugin/src/chat/__tests__/qa-import-concurrency.test.ts` |
| pass | all imported execution paths remain held before launch | `vscode-plugin/src/chat/__tests__/qa-import-guards.test.ts` |
| pass | imported native Q&A dispatch and restart grants cannot launch or grant permission | `vscode-plugin/src/chat/__tests__/qa-import-guards.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-import-concurrency.test.ts` | 0 | 2 | 8.1 s |  |
| `vscode-plugin/src/chat/__tests__/qa-import-guards.test.ts` | 0 | 3 | 3.9 s |  |
| `vscode-plugin/src/chat/__tests__/qa-migration-recovery.test.ts` | 0 | 1 | 2.1 s |  |

## t16

Run at 2026-12-21T17:41:18.820Z on commit `8e7f0dc4e`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Real browser migration recovery preserves focus IME drafts accessibility and themed icons**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Real browser migration recovery preserves focus IME drafts accessibility and themed icons | `vscode-plugin/src/chat/__tests__/qa-rollout-browser.test.ts` |

**smoke: Fresh100-edit40-tab p95 meets100150500ms budgets with runtime probes and holds**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Fresh100-edit40-tab p95 meets100150500ms budgets with runtime probes and holds | `vscode-plugin/src/chat/__tests__/qa-rollout-performance.test.ts` |
| pass | Migrated browser holds and faults retain dirty text while owned runtime probes run | `vscode-plugin/src/chat/__tests__/qa-rollout-performance.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-rollout-browser.test.ts` | 0 | 1 | 3.1 s |  |
| `vscode-plugin/src/chat/__tests__/qa-rollout-performance.test.ts` | 0 | 2 | 75.2 s |  |

## t17

Run at 2026-12-22T05:13:26.276Z on commit `808c96ec1`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Serial Claude migrated outcomes and interrupted continuation qualify selected production tuple**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T17-NATIVE-EVIDENCE.json and T17-NATIVE-QUALIFICATION.md. Fresh serial native runs c50afa61-e894-4b07-a77e-fdf6ed37e932 (Vibe) and 24708ce8-c2e7-46a3-b6fc-a10915d11e2f (Claude/Codex), retained losslessly under evidence/T17/envfix-*. Each provider passed its outer test and both exact native inner cases, all 8 scenario records complete with 31 actual CLI calls, rootExitCode0 and waitpidECHILD. Main Q&A auto-mode tuple; manual probe proves independent denial only. Matching source/payload digests across all24 records. Source commit808c96ec1. These explicit-opt-in live tests cannot be rerun without the builder's actual CLI session opt-in/payload environment.

**live: Serial Codex migrated outcomes and interrupted continuation qualify selected production tuple**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T17-NATIVE-EVIDENCE.json and T17-NATIVE-QUALIFICATION.md. Fresh serial native runs c50afa61-e894-4b07-a77e-fdf6ed37e932 (Vibe) and 24708ce8-c2e7-46a3-b6fc-a10915d11e2f (Claude/Codex), retained losslessly under evidence/T17/envfix-*. Each provider passed its outer test and both exact native inner cases, all 8 scenario records complete with 31 actual CLI calls, rootExitCode0 and waitpidECHILD. Main Q&A auto-mode tuple; manual probe proves independent denial only. Matching source/payload digests across all24 records. Source commit808c96ec1. These explicit-opt-in live tests cannot be rerun without the builder's actual CLI session opt-in/payload environment.

**live: Serial Vibe migrated outcomes and interrupted continuation qualify selected production tuple**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T17-NATIVE-EVIDENCE.json and T17-NATIVE-QUALIFICATION.md. Fresh serial native runs c50afa61-e894-4b07-a77e-fdf6ed37e932 (Vibe) and 24708ce8-c2e7-46a3-b6fc-a10915d11e2f (Claude/Codex), retained losslessly under evidence/T17/envfix-*. Each provider passed its outer test and both exact native inner cases, all 8 scenario records complete with 31 actual CLI calls, rootExitCode0 and waitpidECHILD. Main Q&A auto-mode tuple; manual probe proves independent denial only. Matching source/payload digests across all24 records. Source commit808c96ec1. These explicit-opt-in live tests cannot be rerun without the builder's actual CLI session opt-in/payload environment.

## t18

Run at 2026-12-22T06:06:41.881Z on commit `39985c98b`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Isolated real installed Code candidate restores migrated chats and explicit holds through restart**

Reported by the builder, not run by the gate: **pass**. Evidence: Fresh canonical437795de-daee-4b7f-8d4a-f78b1f155b4d passed5/5selected cases (3packaging regressions+2installed), zero fail/skip/cancel. Exact actualCode1.151.1 Node24.22.3 GUI, dark first/light clean restart, supported Q&A draft/history/attachment bytes/explicitskip/uncertainhold/recovery. Complete4258file product/source/generator inventory captured before+after actual package command and unchanged through both Code hosts; exact new VSIX ca5c82d7bddce466db064fca753db403382fd44d02432205362ed69808be9499, installed128file payload9db41da805f546425a095e069a87f01a854f3699044ada34de334f6ed3b71b3d. Positive native root0/ECHILD, coordinatorconfirmedClosed. docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T18-INSTALLED-EVIDENCE.json indexes lossless evidence/T18/bound-437795de-daee-4b7f-8d4a-f78b1f155b4d/; T18-INSTALLED-CODE.md explains prior refused/historical proof. Commit39985c98b fixes source freshness finding; oldT17VSIX is not reused. Zero vendor model turns in Code; final Node24native outcome remainsT19.

**smoke: VSIX product manifest and candidate authority cannot activate production**

Reported by the builder, not run by the gate: **pass**. Evidence: Same fresh canonical437795de, actual newlybuilt source-boundVSIX. Full sources passed to candidate trial (not a single policy file), installed manifest included, zero production qualifications/approvalReads/humanApproval, private candidate only. Fixed installer packaging emits deterministic regular USTAR members, timestamp/permission changes reproduce exactbytes, content mutation changesarchive and verificationrefuses. Threeactual packaging regressions passed, fresh host+webview typechecks/packagebundle passed. Fullsourcehash33806f589d02faedab654c80342ad380c3867ac7ef5a0956564f94e0216edeb4. Evidence docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T18-INSTALLED-EVIDENCE.json. Laterfullsource/payload/generator changes require repackage+requalification.

## t19

Run at 2026-12-22T09:51:16.319Z on commit `819c4184d`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: Final affected S001-S004 and rollout case inventory has no unaccepted missing fail skip or cancel**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T19-REQUIRED-CASE-INVENTORY.json; T19-OFFLINE-RESULTS.json: 123 files, 1544 assertions pass, zero fail/cancel, all 171 required exact titles pass; three unrelated official-archive fixture skips are explicitly outside required inventory. T19-NATIVE-RESULTS.json: current CodeNode24, 6 callbacks/24 scenarios/93 actual calls, all complete/owned closure. T19-INSTALLED-RESULTS.json: two cases pass. T19-SELF-REVIEW.md and T19-UPSTREAM-INTEGRITY.json; accepted existing ER visual failure is narrowly recorded in T19-ER-CONTRAST-OVERRIDE.json at the user's explicit direction.

**smoke: Final payload evidence and source freeze agree and invalidate on later product changes**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T19-RELEASE-CANDIDATE.json; T19-CANDIDATE-VERIFICATION.json; T19-RELEASE-PROOF-INDEX.json. Full source hash 7387836d1afb7213486bfcfe2c6e8d8f45428c35227466370a4f8b0ef7913376; full payload 9db41da805f546425a095e069a87f01a854f3699044ada34de334f6ed3b71b3d, including actual installed .vsixmanifest. Exact fresh VSIX e4a4bc113c524f27f09c2746b2474f0db8d00709ce5f25ad610eb9578807fbe6. Existing factory and verifier independently rehashed product, installed payload and all seven private copied proofs; native version/closure/config and full source/payload checks agree. Candidate proof root .insrc/qa-release-evidence/cce6bda927c8190c439e2a7cb31fe81086c4a81d38fa8873d714ca9e9a49a893. Later drift invalidates affected qualification.

**smoke: Postapproval overlay install offline handoff and readback gates are explicit and unexecuted before approval**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/T19-ROLLOUT-RUNBOOK.md; T19-SELF-REVIEW.md; T19-CANDIDATE-VERIFICATION.json. No human BUILD approval or production approval overlay/install/migration/readback performed. Exact current BUILD/candidate read via workflow.releaseApproval is required after authorized daemon code sync; deterministic two-envelope overlay preserves every product byte. Real operator offline census includes all user Code/Claude/Codex/Vibe sessions, including this chat; namespace tests never substitute for it. Exact installed helper/runtime/IDs, forward recovery, retained originals and postinstall counts/hashes/holds/no-dispatch/UX/native readback are required. Push/tracker status remains truthful under the existing workaround.
