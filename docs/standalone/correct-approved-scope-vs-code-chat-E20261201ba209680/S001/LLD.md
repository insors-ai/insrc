<!-- insrc:artifact LLD-ba209680a7e3a826-s1 -->

# LLD: STORY-ba209680a7e3a826-s1 — Correct the approved scope for VS Code chat storage and replay recovery

## Summary

**Epic:** `correct-approved-scope-vs-code-chat`
**HLD base run:** `wf-1796152466017-seyndx`
**HLD effective hash:** `9f78e30fdf7b...`

Keep chat history scoped to the workspace while preserving legacy reads. A Git-verified directory is the preferred home. A canonical-workspace private fallback owns sessions after durable handoff. A replay replacement becomes visible at head publication. An interrupted writer leaves the previous complete revision recoverable.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `createVerifiedStore`

```typescript
createVerifiedStore(deps: VerifiedStoreDeps): ChatSessionStore
```

**Parameters:**
- `deps: VerifiedStoreDeps` — Provide workspace-local and private stores, Git state and durable ownership evidence.

**Returns:** `ChatSessionStore` — One logical workspace store for opens, listings and writes.

**Errors:**
- `WriteRefusedError` when The workspace Git guard rejects a write and routing must use the private fallback.

**Preconditions:**
- The fallback root is keyed to the canonical workspace.

**Postconditions:**
- Opens and listings use one revision rule. A later replay turn keeps its transcript and cursor. Active filtering follows ownership.

### 3.2 `createFileChatSessionStore`

```typescript
createFileChatSessionStore(deps: FileStoreDeps): ChatSessionStore & { hasHead(id: string): boolean }
```

**Parameters:**
- `deps: FileStoreDeps` — Supply the storage root and writer lock and verification policy.

**Returns:** `ChatSessionStore` — Head-only listings, incremental append and recoverable transcript replacement.

**Errors:**
- `Error` when Lock contention exceeds the bounded wait or the replacement fails to publish.

**Preconditions:**
- Verify the local head, rows file, recovery sidecar and temporary paths before mutating workspace storage.

**Postconditions:**
- A successful replay publishes one complete transcript and cursor. An interrupted replacement leaves the prior head and rows readable.

## 4. Data model changes

### 4.1 `SessionHead and transcript rows` — invariant-change

One head owns one canonical transcript per physical store. A prepared replacement may retain one recovery sidecar keyed to the previous head. Publish the head last under the per-session writer lock. A matching sidecar supplies the old rows until publication. Ordinary saves append rows.

**Call sites:**
- `vscode-plugin/src/chat/session-file-store.ts`
- `vscode-plugin/src/chat/project-local-store.ts`

### 4.2 `ObserverCheckpoint` — field-add

One optional checkpoint can accompany a session head. Its optional replay cut protects against stale rows. Compare replay offsets within a turn and use persisted turn or revision evidence across turns. Old heads can omit replay metadata.

```
Optional observerCheckpoint.replayFrom. Existing head and row formats remain readable.
```

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

### 4.3 `Workspace ownership and asset registries` — invariant-change

One canonical workspace maps to one local root and one private fallback root. A session may have sibling copies across those roots. Positive handoff and eviction evidence drive suppression. Shared assets are session-keyed and are retained if any owner is possible. Global legacy sessions keep their address.

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts`
- `vscode-plugin/src/extension.ts`

## 5. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 6. Error paths

**Error cases**

- **Git cannot verify one of the workspace paths** (recoverable)
  - Detection: The anchored exclusion, tracked-file scan or exact path check fails.
  - Response: Refuse workspace mutation and route the write to the workspace-private fallback.
  - User impact: The chat stays available in the workspace.
- **A replay stops after replacing canonical rows** (recoverable)
  - Detection: The recovery sidecar still matches the committed head.
  - Response: Read the prior complete revision. Settle the interrupted replacement under the write lock before retrying.
  - User impact: The transcript and cursor remain readable.
- **A competing writer holds the lock** (recoverable)
  - Detection: The lock cannot be acquired within the bounded wait.
  - Response: Fail the save without publishing a partial replacement.
  - User impact: The last committed chat remains readable.
- **Asset ownership or durable eviction cannot be established** (recoverable)
  - Detection: A surviving head, a retained ID or incomplete evidence prevents confirmation.
  - Response: Retain assets and avoid suppressing the healthy sibling copy.
  - User impact: Output and attachments remain accessible.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Two copies marked at different offsets in different replay turns | Newer turn evidence determines the base. Replay offsets only determine which sibling rows may be stale. |
| The owning head is done and aged out of active chats | Its stale running sibling does not appear in the active list. |
| The old head lacks replay metadata | It remains readable with normal legacy compatibility. |

**Invariants to preserve**

- Existing heads and row files remain readable. [[c1]]
- Workspace-private stores stay separated by canonical root. [[c2]]
- Head-only history avoids transcript reads. [[c3]]

## 7. Test strategy

**Test framework:** `Node.js node:test via tsx, using the repository VS Code test harness for file-based suites.`

**Test levels**

- **unit** — Exercise replay, duplicate ownership, and promotion reads deterministically.
  - Subjects: `Interrupted replay preserves the previous transcript and cursor before retry.`, `A later replay turn wins in either root, including a promoted fallback write.`, `A purged done owner suppresses a stale running sibling.`, `History and message filtering read durable promotion once per batch.`
- **integration** — Exercise the actual file store and temporary Git repositories.
  - Subjects: `An unignored recovery sidecar refuses project-local writes.`, `A held session-file lock prevents another writer from mutating the session.`, `Legacy sessions remain readable and retain their write owner.`
- **contract** — Verify the activation wiring that protects shared assets.
  - Subjects: `Startup never age-sweeps shared chat output or attachments.`, `The guarded eviction hook protects retained migration IDs and shared owners.`
- **smoke** — Close the limits of the existing candidate evidence before marking the design validated.
  - Subjects: `Exercise packaged VS Code in two workspaces, including an unregistered sibling workspace with aged assets and an unsafe project-local Git root.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Project-local Git verification and workspace-private fallback regressions.`, `Legacy read and ownership regressions.` |
| `ac2` | `Interrupted replay with a head publication fault and a fresh store retry.`, `Concurrent writer refuses a check-pointed replacement while the first writer holds its lock.` |
| `ac3` | `Later replay turn in both roots.`, `Aged done owner with a stale running fallback.`, `Promotion registry read count across list and message filters.` |
| `ac4` | `Activation and eviction wiring tests.`, `Two-workspace packaged smoke test retaining aged shared files.` |

## 8. Migration

**State before:** The s1 persistence bundle identifies the existing file-backed heads and row logs and the checkpoint interface. Historical records can predate the replay cut and private fallback registries.

**State after:** The same files remain readable. New saves can record a replay cut and recover interrupted replacements. Durable ownership records arise on handoff and eviction.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Read existing heads and rows in place and accept any absent optional replay field. — ↩ rollbackable
2. Create private workspace storage and ownership records as needed during verified routing. — ↩ rollbackable
3. Use the recovery sidecar only for whole transcript replacements. Settle any outstanding replay with the updated writer before downgrading. — ↩ rollbackable

**Backward compat:** The upgraded reader opens existing sessions without a rewrite. A downgrade during a prepared replacement is unsafe until the updated writer settles it. Private fallback sessions require a version that understands the fallback.

## 9. Alternatives considered

### 9.1 a1: Existing heads with recoverable replacement — **CHOSEN**

Keep the head and append log with recoverable replay publication.

Reuse the store interfaces, workspace routing and durable registries. Define the existing head as the replay commit point and keep the previous complete revision recoverable until publication.

### 9.2 a2: Immutable transcript generations

Publish a new transcript generation by changing its head reference.

Keep workspace routing and published heads. Give each replay an immutable rows generation and retain the prior generation until the replacement becomes visible.

**Rejected because:** Can satisfy isolation and recovery but expands file-path compatibility and cleanup requirements without an acceptance benefit for this story.

## 10. References

- **[[c1]]** `code` `vscode-plugin/src/chat/session-file-store.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/project-local-store.ts`
- **[[c3]]** `code` `vscode-plugin/src/chat/session-store.ts`
- **[[c4]]** `code` `vscode-plugin/src/extension.ts`
- **[[c5]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c6]]** `prior-artifact` `docs/standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/ISSUE.md`
- **[[c7]]** `prior-artifact` `docs/standalone/chat-history-dropdown-shows-sessions-from-E20261130b16c94b4/S001/TESTS.md`
