<!-- insrc:artifact TESTS-e1bfe4a4e63b6e95-s4 -->

# Tests: e1bfe4a4e63b6e95 s4

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 42 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

## t1

Run at 2026-12-28T14:47:42.599Z on commit `7d1bac76a`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/workflow/convert/__tests__/convert-amendments.test.ts: 'applied' with appliedAt, 'applied' with only a note, unknown status still refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | convert-amendments.test.ts: flatToHead converts status 'applied' as approved and still refuses an unknown status | `src/workflow/convert/__tests__/convert-amendments.test.ts` |

**integration: src/workflow/convert/__tests__/convert-amendments.test.ts: apply on a legacy repository with flat 'applied' amendments; amendment readers and staleness read them without driftTargeted**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | convert-amendments.test.ts: apply on a legacy repository converts flat 'applied' amendments the readers and staleness read without driftTargeted | `src/workflow/convert/__tests__/convert-amendments.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/convert/__tests__/convert-amendments.test.ts` | 0 | 10 | 0.7 s |  |

## t2

Run at 2026-12-28T15:04:05.587Z on commit `cde9ff3e1`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/workflow/convert/__tests__/convert-apply.test.ts: no .insrc writes only the marker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | convert-apply.test.ts: apply on a git repository with no .insrc writes only the schema marker | `src/workflow/convert/__tests__/convert-apply.test.ts` |
| pass | convert-apply.test.ts: apply converts every artifact in the stated order and refuses while the delivery reader reads legacy stamps | `src/workflow/convert/__tests__/convert-apply.test.ts` |
| pass | convert-apply.test.ts: migrateHeads with an id filter leaves heads outside the filter unchanged with no new log entries | `src/workflow/convert/__tests__/convert-apply.test.ts` |
| pass | convert-apply.test.ts: the full conversion migrates the same heads as before with no id filter | `src/workflow/convert/__tests__/convert-apply.test.ts` |

**integration: src/workflow/convert/__tests__/convert-apply.test.ts: lifecycle-shaped heads with no marker convert**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | convert-apply.test.ts: apply on a repository with lifecycle-shaped heads and no marker succeeds and writes the marker | `src/workflow/convert/__tests__/convert-apply.test.ts` |
| pass | legacy-view.test.ts: a head already in the new shape is read from its lifecycle, and a legacy stamp still wins over it | `src/workflow/convert/__tests__/legacy-view.test.ts` |
| pass | legacy-view.test.ts: legacyDeliveryView reproduces the old delivery reader's approval and informational review history | `src/workflow/convert/__tests__/legacy-view.test.ts` |
| pass | legacy-view.test.ts: legacyDeliveryView reads no file | `src/workflow/convert/__tests__/legacy-view.test.ts` |
| pass | convert-verify.test.ts: an approved legacy head verifies with no difference and a planted difference is reported | `src/workflow/convert/__tests__/convert-verify.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/convert/__tests__/convert-apply.test.ts` | 0 | 6 | 0.9 s |  |
| `src/workflow/convert/__tests__/convert-verify.test.ts` | 0 | 2 | 0.7 s |  |
| `src/workflow/convert/__tests__/legacy-view.test.ts` | 0 | 4 | 0.6 s |  |

## t3

Run at 2026-12-29T06:15:51.906Z on commit `f40a5b010`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/workflow/convert/__tests__/convert-apply.test.ts: forced part-way failure restores the committed state, removes the progress file and names each record**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | convert-apply.test.ts: a part-way failure restores the committed state, removes the progress file, writes no marker and names each record | `src/workflow/convert/__tests__/convert-apply.test.ts` |

**integration: src/workflow/convert/__tests__/convert-apply.test.ts: failing restore reports both errors and the manual undo**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | convert-apply.test.ts: a failing restore reports both errors and the manual undo | `src/workflow/convert/__tests__/convert-apply.test.ts` |

**integration: src/workflow/convert/__tests__/convert-repeat.test.ts: leftover progress file with a dirty tree is refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | convert-repeat.test.ts: a leftover progress file with a dirty tree is refused, and with a clean tree it is removed | `src/workflow/convert/__tests__/convert-repeat.test.ts` |
| pass | convert-repeat.test.ts: a second apply writes nothing more, and an apply crashed at each step is rolled back and then reruns cleanly | `src/workflow/convert/__tests__/convert-repeat.test.ts` |

**integration: src/daemon/__tests__/repo-convert.test.ts: failed apply returns { error, failures }**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | repo-convert.test.ts: a failed apply returns { error, failures } with paths relative to the repository | `src/daemon/__tests__/repo-convert.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/repo-convert.test.ts` | 0 | 3 | 1 s |  |
| `src/workflow/convert/__tests__/convert-apply.test.ts` | 0 | 8 | 1.4 s |  |
| `src/workflow/convert/__tests__/convert-repeat.test.ts` | 0 | 3 | 2.2 s |  |

## t4

Run at 2026-12-28T15:54:13.048Z on commit `97291b315`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/workflow/artifact-core/__tests__/repo-schema.test.ts: no marker and no heads reads as current; a head and no marker reads as 1**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | RepoSchemaGate: no marker and no heads reads as current; a head and no marker reads as 1 | `src/workflow/artifact-core/__tests__/repo-schema.test.ts` |
| pass | markFirstHead writes the current marker only into a repository with neither a marker nor a head | `src/workflow/artifact-core/__tests__/repo-schema.test.ts` |

**unit: src/workflow/artifact-core/__tests__/store-write.test.ts: first head writes the marker; a repository with heads gets none**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | store-write.test.ts: the first head writes the marker; a repository with heads gets none | `src/workflow/artifact-core/__tests__/store-write.test.ts` |

**integration: src/daemon/__tests__/repo-schema-entry-points.test.ts: a repository with no heads is admitted; a head with no marker is refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | repo-schema-entry-points.test.ts: a repository with no heads is admitted; a head with no marker is refused | `src/daemon/__tests__/repo-schema-entry-points.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/repo-schema-entry-points.test.ts` | 0 | 1 | 0.7 s |  |
| `src/workflow/artifact-core/__tests__/repo-schema.test.ts` | 0 | 6 | 0.5 s |  |
| `src/workflow/artifact-core/__tests__/store-write.test.ts` | 0 | 9 | 0.6 s |  |

## t5

Run at 2026-12-28T16:02:44.979Z on commit `4e03a187e`. Tests check: **failed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/daemon/__tests__/repo-add-conversion.test.ts (new): current, none, older-offered, older-failed with failures, preview throwing reported as failed**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | repo-add-conversion.test.ts: a current repository is not-needed without running the preview | `src/daemon/__tests__/repo-add-conversion.test.ts` |
| pass | repo-add-conversion.test.ts: a repository with no workflow records is none, not-needed | `src/daemon/__tests__/repo-add-conversion.test.ts` |
| pass | repo-add-conversion.test.ts: an older repository is offered with the preview's changes and git status is unchanged | `src/daemon/__tests__/repo-add-conversion.test.ts` |
| pass | repo-add-conversion.test.ts: an older repository with problems or a refusal is failed with failures, and registration still succeeds | `src/daemon/__tests__/repo-add-conversion.test.ts` |
| pass | repo-add-conversion.test.ts: a preview that throws is reported as failed, never thrown | `src/daemon/__tests__/repo-add-conversion.test.ts` |

**unit: src/daemon/__tests__/repo-call-audit.test.ts: repo.add row unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | repo-call-audit.test.ts: repo.add stays a daemon-store call that writes no repository file | `src/daemon/__tests__/repo-call-audit.test.ts` |

**integration: src/daemon/__tests__/repo-schema-entry-points.test.ts: after apply the gate admits the repository and repo.add reports current/not-needed**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | repo-schema-entry-points.test.ts: after apply the gate admits the repository and repo.add reports current, not-needed | `src/daemon/__tests__/repo-schema-entry-points.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/repo-add-conversion.test.ts` | 0 | 6 | 1.2 s |  |
| `src/daemon/__tests__/repo-call-audit.test.ts` | 1 | 3 | 1.1 s |  |
| `src/daemon/__tests__/repo-schema-entry-points.test.ts` | 0 | 2 | 1.1 s |  |

**Failures outside the named cases**

- `src/daemon/__tests__/repo-call-audit.test.ts`: repo-call-audit.test.ts: every method of the handler registry and every step phase has an audit entry marked modifying, read-only or daemon-store

## t6

Run at 2026-12-29T05:04:55.096Z on commit `5b60cc2cc`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: vscode-plugin/src/workspace/__tests__/registrar.test.ts: register returns the conversion field**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | register returns the conversion field | `vscode-plugin/src/workspace/__tests__/registrar.test.ts` |
| pass | convert calls repo.convert preview then apply, and reports a failed apply with its failures | `vscode-plugin/src/workspace/__tests__/registrar.test.ts` |

**unit: vscode-plugin/src/workspace/__tests__/commands.test.ts: offer shown, Convert calls preview then apply, dismiss calls nothing, failures shown**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | offer shown, Convert calls preview then apply, dismiss calls nothing, failures shown | `vscode-plugin/src/workspace/__tests__/commands.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/workspace/__tests__/commands.test.ts` | 0 | 8 | 0.4 s |  |
| `vscode-plugin/src/workspace/__tests__/registrar.test.ts` | 0 | 7 | 0.4 s |  |

## t7

Run at 2026-12-29T05:27:10.652Z on commit `ba1a22bee`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/cli tests for the repos pane add flow: conversion surfaced, prompt before repo.convert, decline calls nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | addRepo returns the conversion field, and convertRepo calls repo.convert apply and reports its failures | `src/cli/__tests__/repos-add-conversion.test.ts` |
| pass | Repos add flow: conversion surfaced, prompt before repo.convert, decline calls nothing | `src/cli/__tests__/repos-add-conversion.test.ts` |
| pass | Repos add flow: an offer that arrives after the pane is left is asked when the Repos pane opens again, and the keyboard stays free meanwhile | `src/cli/__tests__/repos-add-conversion.test.ts` |
| pass | Repos add flow: two adds whose offers overlap are asked one after the other | `src/cli/__tests__/repos-add-conversion.test.ts` |
| pass | Repos add flow: an add that finishes after the user left Repos and came back is asked in the reopened pane | `src/cli/__tests__/repos-add-conversion.test.ts` |
| pass | Repos add flow: the daemon approval prompt keeps y/n while it is open; the conversion offer waits for it | `src/cli/__tests__/repos-add-conversion.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/cli/__tests__/repos-add-conversion.test.ts` | 0 | 6 | 4 s |  |

## t8

Run at 2026-12-29T06:38:25.838Z on commit `14607ef97`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/onboarding/OnboardingLifecycleTest.kt: offered notice with Convert, failed notice**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | JetBrains onboarding shows the conversion status after registration (Gradle OnboardingLifecycleTest) | `jetbrains-plugin/__tests__/onboarding-conversion-gradle.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/onboarding-conversion-gradle.test.ts` | 0 | 1 | 3.5 s |  |

## t9

Run at 2026-12-29T06:28:59.371Z on commit `c3333cf7c`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: Live daemon: older repository offered then converted and triaged; empty repository triaged; forced failure leaves git clean**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S004/evidence/t9-smoke.md, section 'Second run' (checks 1, 2, 4) and section 3 of the first run (empty repository)

## t10

Run at 2026-12-29T07:22:11.927Z on commit `f00de68e4`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**unit: vscode-plugin/src/workspace/__tests__/commands.test.ts: convert command previews, asks, applies on yes, nothing on decline, current repository, preview problems**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | convert command previews, asks, applies on yes, nothing on decline, current repository, preview problems | `vscode-plugin/src/workspace/__tests__/commands.test.ts` |
| pass | repo-convert.test.ts: a preview reports needed, a repository with no record is current even with uncommitted documents, and a version-1 marker with no record is upgraded by apply | `src/daemon/__tests__/repo-convert.test.ts` |

**unit: jetbrains-plugin ConvertRecordsActionTest (new, run through the Gradle bridge): preview, ask, apply with progress on yes, nothing on decline**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | JetBrains Convert insrc Workflow Records action: preview, ask, apply with progress on yes, nothing on decline (Gradle ConvertRecordsActionTest) | `jetbrains-plugin/__tests__/convert-records-gradle.test.ts` |

**unit: src/workflow/artifact-core/__tests__/repo-schema.test.ts: the refusal names the IDE commands and the TUI Repos add**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | RepoSchemaGate: no marker and no heads reads as current; a head and no marker reads as 1 | `src/workflow/artifact-core/__tests__/repo-schema.test.ts` |
| pass | repo-schema-entry-points.test.ts: a repository with no heads is admitted; a head with no marker is refused | `src/daemon/__tests__/repo-schema-entry-points.test.ts` |

**smoke: Live: an already-registered older-format throwaway repository converted from the VS Code command with the user's yes**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S004/evidence/t10-smoke.md (commit 73a126a9f)

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `jetbrains-plugin/__tests__/convert-records-gradle.test.ts` | 0 | 1 | 3.7 s |  |
| `src/daemon/__tests__/repo-convert.test.ts` | 0 | 4 | 1 s |  |
| `src/daemon/__tests__/repo-schema-entry-points.test.ts` | 0 | 2 | 1.1 s |  |
| `src/workflow/artifact-core/__tests__/repo-schema.test.ts` | 0 | 6 | 0.5 s |  |
| `vscode-plugin/src/workspace/__tests__/commands.test.ts` | 0 | 9 | 0.4 s |  |
