<!-- insrc:artifact PLAN-ba209680a7e3a826-s1 -->

# Plan: STORY-ba209680a7e3a826-s1

## Summary

**Epic:** `correct-approved-scope-vs-code-chat`
**LLD run:** `wf-1796152466017-seyndx`
**LLD effective hash:** `9f78e30fdf7b...`

Use the existing candidate as the starting point for validation against the approved storage contract. Verify the persisted replay boundary and cross-root ownership through deterministic tests. Exercise asset retention and private fallback in packaged VS Code before closing the follow-up.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Verify workspace routing and legacy compatibility | S | — | — | integration: vscode-plugin/src/chat/__tests__/project-local-store.test.ts: a stageable replay recovery file refuses project-local writes; unit: vscode-plugin/src/chat/__tests__/merged-session-store.test.ts: createVerifiedStore: writes go to the local root while git verification holds, else to the private fallback; unit: vscode-plugin/src/chat/__tests__/merged-session-store.test.ts: writes to an existing legacy session stay in the legacy store (no copy into the project) | [[c1]] [[c2]] [[c3]] |
| 2 | **`t2`** Verify replay publication and session ownership | M | — | `t1` | unit: vscode-plugin/src/chat/__tests__/session-file-store.test.ts: an interrupted replay leaves the previous transcript and cursor readable until the head commits; integration: vscode-plugin/src/chat/__tests__/session-file-store.test.ts: a process holding the file lock prevents another writer from changing the session; unit: vscode-plugin/src/chat/__tests__/merged-session-store.test.ts: a later replay turn owns the full transcript, checkpoint and summary in either root; unit: vscode-plugin/src/chat/__tests__/merged-session-store.test.ts: an unmarked done local head owns its id before the active purge and suppresses a running fallback; unit: vscode-plugin/src/chat/__tests__/merged-session-store.test.ts: merged history and its message filter read the durable promotion file once per batch | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] |
| 3 | **`t3`** Verify shared asset retention in packaged VS Code | M | — | `t1`, `t2` | unit: vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts: the extension builds a session output on ~/.insrc/chat-output, passes it to the provider registry, and reclaims shared assets only through onEvict; unit: vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts: extension.ts runs the migration before it builds the file store over join(PATHS.insrc, 'chat-sessions') with the session cap and the onEvict; smoke: Packaged VS Code two-workspace fallback and shared-asset retention | [[c2]] [[c3]] [[c4]] [[c5]] |

### 2.1 TASK-ba209680a7e3a826-s1-t1 — Verify workspace routing and legacy compatibility

Compare candidate 925b58370 with the approved routing and compatibility contract. Reuse its existing code and regressions. Correct only verified gaps in the existing store and Git seams.

**Acceptance checks:**
- A canonical workspace writes new chats to its Git-verified directory or its isolated private fallback when verification fails.
- Legacy sessions remain readable and existing legacy writes stay at their original store.
- Older heads open in place without a bulk rewrite.

### 2.2 TASK-ba209680a7e3a826-s1-t2 — Verify replay publication and session ownership

Confirm the candidate's previous-revision recovery, lock handling, replay turn authority and bounded history scans using per-test evidence. Close only reproduced discrepancies.

**Acceptance checks:**
- A cold reader can reopen the last committed transcript and cursor after interrupted publication, and a retry commits a complete replacement.
- A competing writer cannot publish a partial replacement.
- Newer replay turns and their checkpoints survive handoff in either root. History, active chats and direct opens agree on ownership.
- Each history batch makes a bounded number of promotion registry reads independent of the number of sessions.
- The rollback procedure requires the current writer to settle any prepared replacement before downgrade. A checkpoint without replay metadata opens under the updated reader.

### 2.3 TASK-ba209680a7e3a826-s1-t3 — Verify shared asset retention in packaged VS Code

Run a packaged local VS Code smoke test with isolated temporary workspaces and extension storage. Exercise startup without prior registry backfill and an unsafe Git target. Record the observed evidence or a concrete blocker before claiming this task passed.

**Acceptance checks:**
- Opening workspace B retains aged output and attachments for a live session in workspace A even before its ID has been registered.
- A workspace whose chat paths Git cannot verify writes to its private fallback and does not expose new chats to a sibling workspace.
- The eviction hook protects retained migration IDs and possible shared owners.
- After creating a chat through the fallback, the unverified workspace directory contains no new session files or recovery sidecars.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Interrupted replay preserves the previous transcript and cursor before retry. | `t2` |
| A later replay turn wins in either root, including a promoted fallback write. | `t2` |
| A purged done owner suppresses a stale running sibling. | `t2` |
| History and message filtering read durable promotion once per batch. | `t2` |
| An unignored recovery sidecar refuses project-local writes. | `t1` |
| A held session-file lock prevents another writer from mutating the session. | `t2` |
| Legacy sessions remain readable and retain their write owner. | `t1` |
| Startup never age-sweeps shared chat output or attachments. | `t3` |
| The guarded eviction hook protects retained migration IDs and shared owners. | `t3` |
| Exercise packaged VS Code in two workspaces, including an unregistered sibling workspace with aged assets and an unsafe project-local Git root. | `t3` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/S001/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/S001/LLD.md#4-data-model-changes`
- **[[c3]]** `prior-artifact` `docs/standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/S001/LLD.md#6-error-paths`
- **[[c4]]** `prior-artifact` `docs/standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/S001/LLD.md#7-test-strategy`
- **[[c5]]** `prior-artifact` `docs/standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/S001/LLD.md#8-migration`
