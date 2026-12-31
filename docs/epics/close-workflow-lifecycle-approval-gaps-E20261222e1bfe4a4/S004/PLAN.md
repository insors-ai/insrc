<!-- insrc:artifact PLAN-e1bfe4a4e63b6e95-s4 -->

# Plan: STORY-e1bfe4a4e63b6e95-s4

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**LLD run:** `wf-1798466308400-fbwodi`
**LLD effective hash:** `a43a397fc83e...`

Building s4 is mostly converter work: accept flat 'applied' amendments, convert empty and already new-shape repositories, and undo a failed conversion from git. Around it, the schema gate admits repositories with no records (the store writes their marker with the first record), repo.add reports the record format without writing anything, and the three clients turn an 'offered' report into a Convert action that runs the existing repo.convert. A live check on throwaway repositories closes the Story. A tenth task lets an already-registered repository be converted from the IDE, with progress, and makes the refusal and failure messages point at it.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`

None of s1-s3 touched the converter, repo.add, the schema gate or the clients' registration flow. Keep working: s3's driftTargeted mark (staleness counts only amendments without it), so converted legacy amendments must not carry it; s1-s3's daemon method rows in src/daemon/repo-call-audit.ts and src/daemon/threads/method-class.ts (repo.add's row stays 'writes no file'); s2's approval check-in, which conversion does not trigger. s1's and s2's live checks both had to copy a schema-2 marker by hand into throwaway repositories, which this Story removes the need for.

**Sources:**
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s2.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s3.json
- /home/subho/work/dev/insors/insrc/.insrc/artifacts/LLD-e1bfe4a4e63b6e95-s4.json

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Convert flat 'applied' amendments | S | approved r1 | — | unit: src/workflow/convert/__tests__/convert-amendments.test.ts: 'applied' with appliedAt, 'applied' with only a note, unknown status still refused; integration: src/workflow/convert/__tests__/convert-amendments.test.ts: apply on a legacy repository with flat 'applied' amendments; amendment readers and staleness read them without driftTargeted | [[c1]] [[c2]] |
| 2 | **`t2`** Convert empty and already new-shape repositories | M | approved r1 | — | integration: src/workflow/convert/__tests__/convert-apply.test.ts: no .insrc writes only the marker; integration: src/workflow/convert/__tests__/convert-apply.test.ts: lifecycle-shaped heads with no marker convert | [[c1]] [[c3]] |
| 3 | **`t3`** Roll back a conversion that fails part-way | M | approved r1 | `t2` | integration: src/workflow/convert/__tests__/convert-apply.test.ts: forced part-way failure restores the committed state, removes the progress file and names each record; integration: src/workflow/convert/__tests__/convert-apply.test.ts: failing restore reports both errors and the manual undo; integration: src/workflow/convert/__tests__/convert-repeat.test.ts: leftover progress file with a dirty tree is refused; integration: src/daemon/__tests__/repo-convert.test.ts: failed apply returns { error, failures } | [[c1]] [[c3]] |
| 4 | **`t4`** Admit repositories with no workflow records | M | approved r1 | — | unit: src/workflow/artifact-core/__tests__/repo-schema.test.ts: no marker and no heads reads as current; a head and no marker reads as 1; unit: src/workflow/artifact-core/__tests__/store-write.test.ts: first head writes the marker; a repository with heads gets none; integration: src/daemon/__tests__/repo-schema-entry-points.test.ts: a repository with no heads is admitted; a head with no marker is refused | [[c1]] [[c2]] |
| 5 | **`t5`** Report the conversion status from repo.add | M | approved r1 | `t2`, `t4` | unit: src/daemon/__tests__/repo-add-conversion.test.ts (new): current, none, older-offered, older-failed with failures, preview throwing reported as failed; unit: src/daemon/__tests__/repo-call-audit.test.ts: repo.add row unchanged; integration: src/daemon/__tests__/repo-schema-entry-points.test.ts: after apply the gate admits the repository and repo.add reports current/not-needed | [[c1]] [[c2]] [[c6]] |
| 6 | **`t6`** Offer conversion in VS Code | M | approved r1 | `t3`, `t5` | unit: vscode-plugin/src/workspace/__tests__/registrar.test.ts: register returns the conversion field; unit: vscode-plugin/src/workspace/__tests__/commands.test.ts: offer shown, Convert calls preview then apply, dismiss calls nothing, failures shown | [[c1]] [[c2]] [[c6]] |
| 7 | **`t7`** Offer conversion in the TUI | S | approved r1 | `t3`, `t5` | unit: src/cli tests for the repos pane add flow: conversion surfaced, prompt before repo.convert, decline calls nothing | [[c1]] [[c2]] [[c6]] |
| 8 | **`t8`** Show the conversion status in JetBrains | S | approved r1 | `t3`, `t5` | unit: jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/onboarding/OnboardingLifecycleTest.kt: offered notice with Convert, failed notice | [[c1]] [[c2]] [[c6]] |
| 9 | **`t9`** Live check on throwaway repositories | S | approved r1 | `t1`, `t2`, `t3`, `t4`, `t5`, `t6`, `t7`, `t8` | smoke: Live daemon: older repository offered then converted and triaged; empty repository triaged; forced failure leaves git clean | [[c4]] [[c5]] |
| 10 | **`t10`** Convert an already-registered repository from the IDE | M | — | `t6`, `t8`, `t9` | unit: vscode-plugin/src/workspace/__tests__/commands.test.ts: convert command previews, asks, applies on yes, nothing on decline, current repository, preview problems; unit: jetbrains-plugin ConvertRecordsActionTest (new, run through the Gradle bridge): preview, ask, apply with progress on yes, nothing on decline; unit: src/workflow/artifact-core/__tests__/repo-schema.test.ts: the refusal names the IDE commands and the TUI Repos add; smoke: Live: an already-registered older-format throwaway repository converted from the VS Code command with the user's yes | [[c1]] [[c6]] |

### 2.1 TASK-e1bfe4a4e63b6e95-s4-t1 — Convert flat 'applied' amendments

flatToHead accepts status 'applied' as approved: approval time from appliedAt when present, the applied note kept as the approval reason, approver the migration actor, never driftTargeted. Any other unknown status is still a plan problem. repairFlatAmendments inherits it through convertAll.

**Acceptance checks:**
- A flat amendment with status 'applied' and appliedAt converts to an approved head whose approval time is appliedAt and whose approver is the migration actor
- A flat 'applied' amendment with only appliedNote converts with the note kept and no approval time invented
- No converted amendment carries driftTargeted
- A status such as 'maybe' is still reported as 'has the unknown status'

### 2.2 TASK-e1bfe4a4e63b6e95-s4-t2 — Convert empty and already new-shape repositories

applyConversion treats a missing .insrc/artifacts as an empty conversion and writes the marker; the before-snapshot reads a head's lifecycle when it has one, so lifecycle-shaped heads without a marker pass the sweep.

**Acceptance checks:**
- apply on a git repository with no .insrc writes .insrc/schema.json version 2 and nothing else
- apply on a repository holding approved lifecycle-shaped heads and no marker succeeds and writes the marker
- The existing convert-apply, convert-verify and legacy-view tests pass unchanged

### 2.3 TASK-e1bfe4a4e63b6e95-s4-t3 — Roll back a conversion that fails part-way

When applyConversion fails after writing began, restore the protected paths to the committed state from git, remove files the apply created there and .insrc/convert-progress.json, write no marker, and report each record that could not be converted. If the restore itself fails, report both and name the manual undo. handleRepoConvert returns { error, failures }. Rollback replaces resuming a stopped run: a progress file left by an older build with a dirty tree is refused with a message to restore or commit first.

**Acceptance checks:**
- A step forced to throw after writes leaves `git status --porcelain` empty under the protected paths, no progress file and no marker
- The error lists each record that could not be converted with its reason
- repo.convert apply returns { error, failures } with paths relative to the repository
- A failing restore is reported together with the conversion failure and names the manual undo command
- A leftover progress file with a dirty tree is refused with a message to restore or commit first
- The resume tests in convert-repeat.test.ts are updated to the rollback behaviour, each change stated in the task summary

### 2.4 TASK-e1bfe4a4e63b6e95-s4-t4 — Admit repositories with no workflow records

RepoSchemaGate.read reads a repository with no marker and no workflow record head as the current version; the artifact store writes the version-2 marker when it writes the first head into a repository with neither. A repository with heads and no marker is still refused; the refusal text also names the conversion offered at registration.

**Acceptance checks:**
- repoSchemaRefusal returns undefined for a repository with no .insrc and for one whose .insrc/artifacts holds no head
- repoSchemaRefusal still refuses a repository with a head and no marker
- Writing the first head into such a repository also writes .insrc/schema.json version 2
- A repository that already has heads gets no marker from the store
- The existing store, workflow and daemon tests pass unchanged, apart from fixtures that list .insrc contents, which are updated explicitly

### 2.5 TASK-e1bfe4a4e63b6e95-s4-t5 — Report the conversion status from repo.add

After registering, repo.add classifies the record format and, for an older repository, runs the read-only preview, returning the sc5 `conversion` field (current/none not-needed; older offered with changes, or failed with failures). A classification error is reported as failed, never thrown. repo.add writes no repository file and its audit row stays unchanged. docs/daemon.md describes the field and the failed-apply failures.

**Acceptance checks:**
- repo.add on a version-2 repository returns conversion { schema: 'current', conversion: 'not-needed' } without running the preview
- repo.add on a repository with no records returns schema 'none', 'not-needed'
- repo.add on an older repository returns 'offered' with changes and leaves `git status` unchanged
- A preview with problems or a refusal (not git, uncommitted changes) returns 'failed' with failures; registration still succeeds
- repo.add's audit row still says it writes no repository file
- docs/daemon.md describes the conversion field and repo.convert's failures

### 2.6 TASK-e1bfe4a4e63b6e95-s4-t6 — Offer conversion in VS Code

After the consent-gated register command succeeds, the VS Code extension reads `conversion`: for 'offered' it shows a notification with Convert, which calls repo.convert preview then apply and reports converted or the failures; for 'failed' it shows the failures. Nothing is converted without the user pressing Convert.

**Acceptance checks:**
- An 'offered' result shows a notification with a Convert action
- Convert calls repo.convert preview and then apply; dismissing calls neither
- A failed apply shows each failure
- 'current', 'none' and a missing field show nothing extra

### 2.7 TASK-e1bfe4a4e63b6e95-s4-t7 — Offer conversion in the TUI

The TUI add flow reads `conversion` from addRepo; for 'offered' it asks whether to convert and on yes calls repo.convert apply, showing the result or failures; for 'failed' it shows the failures.

**Acceptance checks:**
- addRepo returns the conversion field
- An 'offered' result prompts before any repo.convert call; declining calls nothing
- Accepting calls repo.convert apply and shows converted or the failures

### 2.8 TASK-e1bfe4a4e63b6e95-s4-t8 — Show the conversion status in JetBrains

After the onboarding accept or the Register repo dialog registers the project, the JetBrains plugin reads `conversion` and shows a notice for 'offered' (with a Convert action that calls repo.convert preview then apply) or 'failed' (with the failures).

**Acceptance checks:**
- An 'offered' result shows a notice with Convert; Convert calls repo.convert preview then apply
- A 'failed' result shows the failures
- The plugin's onboarding Gradle tests pass

### 2.9 TASK-e1bfe4a4e63b6e95-s4-t9 — Live check on throwaway repositories

Rebuild and restart the daemon, then under ~/work/tmp: register an older-format repository (with a flat 'applied' amendment) and see the offer, convert it with the user's yes and call insrc_triage on it; register an empty repository and triage it without converting; force a part-way failure on a third and confirm git shows no change. Unregister and delete all three.

**Acceptance checks:**
- repo.add on the older repository returns 'offered' and writes nothing
- After conversion, insrc_triage on it is not refused and the 'applied' amendment reads as approved
- insrc_triage on the empty repository is not refused
- The forced failure leaves `git status --porcelain` empty and reports the failures

### 2.10 TASK-e1bfe4a4e63b6e95-s4-t10 — Convert an already-registered repository from the IDE

Add an 'insrc: Convert workflow records' command in VS Code and a 'Convert insrc Workflow Records' action in JetBrains for the open, registered repository. It runs the repo.convert preview: with nothing to convert it says so; with problems it lists them with repository-relative paths and applies nothing; otherwise it asks Convert and, on yes, runs apply under a progress indicator and reports converted or each failure. The Convert offered at registration also shows progress. The daemon's refusal of an unconverted repository names these commands and the TUI's Repos add instead of 'registering it offers the conversion, or run repo.convert', and a preview refused for uncommitted changes says to commit or stash first and then convert instead of 'cannot be converted'.

**Acceptance checks:**
- VS Code: the command on an older-format registered repository runs the preview, asks Convert, and on yes runs apply with a progress notification; declining applies nothing
- JetBrains: the action does the same with a background progress indicator
- On a current repository the command says there is nothing to convert; preview problems are listed with repository-relative paths and no apply runs
- The registration-time Convert in VS Code and JetBrains shows progress while converting
- The daemon's refusal of an unconverted repository names the VS Code command, the JetBrains action and the TUI Repos add; a preview refused for uncommitted changes tells the user to commit or stash first
- Live: on a throwaway older-format repository that is already registered, the VS Code command converts it with the user's yes

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| flatToHead / convertAll with status 'applied' (appliedAt, note only), and an unknown status still refused (src/workflow/convert/__tests__/convert-amendments.test.ts) | `t1` |
| RepoSchemaGate.read: no marker and no heads reads as current; any head and no marker reads as 1 (src/workflow/artifact-core/__tests__/repo-schema.test.ts) | `t4` |
| The store writes the version-2 marker with the first head of a repository with neither (src/workflow/artifact-core/__tests__/store-write.test.ts) | `t4` |
| repo.add's conversion classification: current, none, older-offered, older-failed with failures, preview throwing reported as failed (src/daemon/__tests__/repo-add-conversion.test.ts, new) | `t5` |
| apply on a repository with no .insrc writes only the marker (src/workflow/convert/__tests__/convert-apply.test.ts) | `t2` |
| apply on a repository with lifecycle-shaped heads and no marker succeeds (convert-apply.test.ts) | `t2` |
| apply on a legacy repository with flat 'applied' amendments converts them, and the amendment readers and staleness read them without driftTargeted (convert-amendments.test.ts) | `t1` |
| apply failing part-way (a step forced to throw after writes) leaves `git status --porcelain` empty under the protected paths, no progress file and no marker, and its error lists the records (convert-apply.test.ts) | `t3` |
| handleRepoConvert returns { error, failures } for that failure (src/daemon/__tests__/repo-convert.test.ts) | `t3` |
| After apply, repoSchemaRefusal admits the repository and re-running repo.add reports current/not-needed (src/daemon/__tests__/repo-schema-entry-points.test.ts) | `t5` |
| repo.add audit row unchanged (daemon-store, writes no repository file) and its result includes conversion (src/daemon/__tests__/repo-call-audit.test.ts) | `t5` |
| VS Code registrar shows the offer and calls repo.convert preview then apply only on the user's Convert (vscode-plugin registrar tests) | `t6` |
| TUI addRepo surfaces conversion and asks before calling repo.convert (src/cli tests) | `t7` |
| JetBrains onboarding reads conversion and shows the notice (jetbrains-plugin onboarding tests) | `t8` |
| Register a throwaway older repository under ~/work/tmp, see the offer, convert on yes, then call insrc_triage on it successfully; register a throwaway empty repository and call triage without converting | `t9` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s4 storyContract`
- **[[c2]]** `prior-artifact` `LLD s4 dataModel`
- **[[c3]]** `prior-artifact` `LLD s4 errorPaths`
- **[[c4]]** `prior-artifact` `LLD s4 testStrategy`
- **[[c5]]** `prior-artifact` `LLD s4 migration`
- **[[c6]]** `prior-artifact` `LLD s4 sequence`
