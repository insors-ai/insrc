<!-- insrc:artifact PLAN-639cd2159a87aedb-s4 -->

# Plan: STORY-639cd2159a87aedb-s4

## Summary

**Epic:** `unify-vibe-one-plain-cli-adapter`
**LLD run:** `wf-1795776608768-2qq4yr`
**LLD effective hash:** `67d59677de6a...`

This Story replaces the hand-written, line-based regex parsing both the daemon's MCP registration and the VS Code plugin's config writer use for Vibe's config.toml with one real-TOML-parsing shared module, and closes a genuine data race: three independent writers (the plugin's writer, the daemon's registration precheck+external-add, and the daemon's own per-repo cleanup) could corrupt or lose each other's edits with no shared lock. The build adds a PID-liveness lock primitive (reusing this codebase's existing ESRCH-liveness convention), a byte-preserving surgical edit engine with a corrected field-merge rule, and rewires all three write paths onto it before deleting the old line-based helper outright.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`

s1 built the shared Vibe execution adapter (argv/dispatch/process-group/approval-mapping); s2 built the fail-closed read-only qualification; s3 migrated the VS Code plugin chat onto the adapter and deleted the old worker route. None of the three touch Vibe TOML config-file parsing, locking, or the external `vibe mcp add` registration path -- confirmed directly: mcp-register.ts and toml-mcp-writer.ts (s4's own files) were not among any of s1/s2/s3's changed-files lists in their BUILD records. s4's boundary (depends: []) and sc4 (consumedByStories: []) remain genuinely independent of everything built so far in this Epic.

**Sources:**
- .insrc/artifacts/BUILD-639cd2159a87aedb-s1.json
- .insrc/artifacts/BUILD-639cd2159a87aedb-s2.json
- .insrc/artifacts/BUILD-639cd2159a87aedb-s3.json

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Expose defaultVibeConfigPath() | S | — | — | unit: defaultVibeConfigPath() returning the same string from every call site | [[c3]] [[c4]] [[c5]] |
| 2 | **`t2`** VibeConfigAccess read side: real-TOML parse for understanding | M | — | — | unit: declaresServer/entries answering correctly against configs with quoted table names, inline tables, multiline strings and comments (carried from prior rounds) | [[c6]] [[c7]] |
| 3 | **`t3`** acquireVibeConfigLock/release: PID-liveness lock primitive | M | — | — | unit: A paused-but-alive holder (live pid) is never reclaimed regardless of lock age; unit: A genuinely dead holder (process.kill throws ESRCH) is reclaimed via unlink-then-exclusive-create; unit: Two simulated reclaimers racing the post-unlink exclusive-create: the loser refuses busy, never retries a steal in the same attempt; unit: release() refusing to unlink when the lock's token no longer matches what was written at acquisition; unit: Lock-file creation creating its parent directory first when absent | [[c8]] [[c9]] [[c10]] [[c11]] [[c2]] [[c12]] |
| 4 | **`t4`** VibeConfigAccess write side: upsertServer/removeServer surgical edits | M | — | `t2`, `t3` | unit: command/args retain (key absent) vs set (key present, defined) vs clear (key present, explicit undefined) as three distinct, correctly-ordered cases; unit: an incoming property outside name/command/args is read by nothing and never errors; unit: upsertServer/removeServer hold acquireVibeConfigLock for their own edit window and release it regardless of outcome | [[c13]] [[c14]] [[c15]] [[c16]] [[c17]] [[c18]] |
| 5 | **`t5`** Rewire createTomlMcpConfigWriter onto createVibeConfigAccess | M | — | `t4` | unit: createTomlMcpConfigWriter accepting an injected VibeConfigFs fixture distinct from its HostFileSystem parameter; unit: writeInsrcServer/removeInsrcServer never-clobber behavior preserved through the new real-TOML path | [[c19]] [[c20]] [[c21]] |
| 6 | **`t6`** Lock registerOne's vibe-branch precheck + external vibe mcp add call | M | — | `t1`, `t3` | unit: registerOne's vibe branch acquiring the lock before its precheck and the external add call, and releasing it in a finally regardless of the subprocess outcome; unit: registerOne reporting busy/failed when the lock cannot be acquired, without attempting the precheck or the external add | [[c22]] [[c23]] [[c24]] [[c25]] [[c1]] |
| 7 | **`t7`** Rewire removeVibeProjectServer onto createVibeConfigAccess | M | — | `t4` | unit: removeVibeProjectServer preserves its absent/removed return shape (incl. empty-result-removes-the-file) through the new real-TOML path | [[c26]] |
| 8 | **`t8`** Delete the superseded line-based TOML helper | S | — | `t5`, `t7` | unit: no production or test file under src/ or vscode-plugin/src/ references moveInlineListToTables, TomlInlineListError, or toml-inline-list.ts | [[c26]] |
| 9 | **`t9`** Integration coverage: real-file race, fresh-parent registration, residual-window documentation | M | — | `t5`, `t6`, `t7` | integration: registerOne's full vibe branch against a real temp-file config.toml, confirming the lock is held across the precheck and the simulated external add, then released; integration: A real-file race between registerOne's lock-wrapped registration and the plugin's own upsertServer against the same path, confirming no lost update; integration: createTomlMcpConfigWriter with its default production VibeConfigFs against a real temp-file config on a freshly-created parent directory | [[c27]] [[c28]] [[c18]] [[c29]] |

### 2.1 TASK-639cd2159a87aedb-s4-t1 — Expose defaultVibeConfigPath()

Add defaultVibeConfigPath() to mcp-register.ts, exposing the path defaultVibeConfigText/defaultVibeHome already compute inline, so registerOne and the new lock primitive agree on one path.

**Acceptance checks:**
- defaultVibeConfigPath() returns the same string every call, matching defaultVibeHome's own existing path computation
- registerOne is updated to call it instead of recomputing the path inline

### 2.2 TASK-639cd2159a87aedb-s4-t2 — VibeConfigAccess read side: real-TOML parse for understanding

New shared module exporting VibeConfigEntry/VibeConfigEditOutcome types and createVibeConfigAccess(path, fs)'s read-only declaresServer/entries, parsing with smol-toml (already a dependency) rather than line-based heuristics.

**Acceptance checks:**
- ac1: declaresServer/entries answer correctly against configs with quoted table names, inline tables, multiline strings and comments

### 2.3 TASK-639cd2159a87aedb-s4-t3 — acquireVibeConfigLock/release: PID-liveness lock primitive

Exported acquire/release pair keyed on a {pid, token, acquiredAt} lock file: reclaim attempted only when process.kill(recordedPid, 0) throws ESRCH (the existing approval-owner.ts/installation-mutation-gate.ts convention), age used only as a cheap pre-filter; a reclaim that loses the post-unlink exclusive-create race refuses busy rather than retrying a steal; release re-reads and verifies its own token before unlinking; the lock file's parent directory is created first when absent.

**Acceptance checks:**
- ac3: a paused-but-alive holder (live pid) is never reclaimed regardless of lock age
- ac3: a genuinely dead holder (ESRCH) is reclaimed via unlink-then-exclusive-create
- ac3: two racing reclaimers never both believe they hold the lock; the loser refuses busy, never retries a steal in the same attempt
- ac3: release() does not unlink when its own token no longer matches the lock file's current content
- a first-ever registration (parent directory absent) succeeds without an ENOENT failure

### 2.4 TASK-639cd2159a87aedb-s4-t4 — VibeConfigAccess write side: upsertServer/removeServer surgical edits

Byte-preserving surgical edit engine over the parsed structure (unrelated servers/settings/comments survive verbatim): 'unchanged' | 'written' | 'refused' outcomes, the corrected three-case field-merge rule (key omitted retains, key present with a defined value sets, key present but explicit undefined clears; any incoming property outside name/command/args is never read), the lstat+re-read check immediately before the atomic rename (content-only comparison; the residual check-to-rename window documented as an accepted, bounded limit), using acquireVibeConfigLock/release internally for its own held-lock window.

**Acceptance checks:**
- ac2: command/args retain (key absent) vs set (key present, defined) vs clear (key present, explicit undefined) as three distinct, correctly-ordered cases, never clearing a caller-supplied value
- upsertServer/removeServer hold acquireVibeConfigLock for their own edit window and release it regardless of outcome
- an incoming property outside name/command/args is read by nothing and never errors

### 2.5 TASK-639cd2159a87aedb-s4-t5 — Rewire createTomlMcpConfigWriter onto createVibeConfigAccess

Replace the entire line-based regex implementation (HEADER_RE/parseSections/moveInlineListToTables) with thin calls to createVibeConfigAccess(path, vibeFs ?? defaultPluginVibeConfigFs).upsertServer/removeServer; add the optional vibeFs?: VibeConfigFs parameter (defaulting to the production node:fs-backed plugin adapter) for fixture injection.

**Acceptance checks:**
- createTomlMcpConfigWriter's writeInsrcServer/removeInsrcServer behavior (never-clobber, preserves unrelated content) is preserved end to end through the new real-TOML path
- createTomlMcpConfigWriter accepts an injected VibeConfigFs fixture distinct from its HostFileSystem parameter

### 2.6 TASK-639cd2159a87aedb-s4-t6 — Lock registerOne's vibe-branch precheck + external vibe mcp add call

Wrap the existing precheck (vibeConfigText + vibeConfigHasServer) and the external `vibe mcp add` subprocess call in acquireVibeConfigLock(defaultVibeConfigPath(), fs), releasing in a finally regardless of the subprocess outcome; report action:'failed' with a busy reason when the lock cannot be acquired, without attempting the precheck or the add.

**Acceptance checks:**
- ac3: registerOne's vibe branch holds the lock across its precheck and the external add, releasing it in a finally regardless of the subprocess's own outcome
- ac3: registerOne reports busy/failed cleanly when the lock cannot be acquired, without attempting the precheck or the external add
- the existing parse-failure vs. genuinely-absent-config distinction in registerOne's outer try/catch is preserved unchanged (c1)

### 2.7 TASK-639cd2159a87aedb-s4-t7 — Rewire removeVibeProjectServer onto createVibeConfigAccess

Found during this Story's own critique: the LLD's boundary names the daemon's registration checks AND cleanup (removeVibeProjectServer, mcp-register.ts:259-324) as in scope for rewiring onto sc4, and it is a second, independent moveInlineListToTables consumer beyond createTomlMcpConfigWriter. Replace its hand-written removal logic with createVibeConfigAccess(vibeProjectConfigPath(repoPath), vibeFs).removeServer, preserving its existing 'absent' | 'removed' return shape and its own deps.removeVibeProjectConfig/writeVibeProjectConfig seams (this path is per-repo, distinct from defaultVibeConfigPath(), and is not lock-protected by t6 -- only one writer, the daemon itself, ever touches a given repo's project config).

**Acceptance checks:**
- removeVibeProjectServer's existing 'absent'/'removed' behavior (including the empty-result-removes-the-file case) is preserved end to end through the new real-TOML path
- removeVibeProjectServer no longer calls moveInlineListToTables

### 2.8 TASK-639cd2159a87aedb-s4-t8 — Delete the superseded line-based TOML helper

Delete src/shared/toml-inline-list.ts and its test, now that both consumers (createTomlMcpConfigWriter and removeVibeProjectServer) are rewired; update every remaining reference (commands.test.ts's allowedShared list).

**Acceptance checks:**
- src/shared/toml-inline-list.ts and its test no longer exist
- no production or test file references moveInlineListToTables/TomlInlineListError

### 2.9 TASK-639cd2159a87aedb-s4-t9 — Integration coverage: real-file race, fresh-parent registration, residual-window documentation

Integration tests against a real temp-file config.toml: registerOne's full vibe branch held across precheck+add then released; a real-file race between registerOne's lock-wrapped registration and the plugin's own upsertServer against the same path confirming no lost update; createTomlMcpConfigWriter's default production VibeConfigFs against a real temp-file config on a freshly-created parent directory; removeVibeProjectServer against a real temp-file project config. Document the residual check-to-rename window and the content-only comparison guarantee (inode/mode identity across an external byte-identical replacement is out of scope) alongside the sc4 contract.

**Acceptance checks:**
- ac4: registerOne's vibe branch exercised end to end against a real temp-file config with no remaining unlocked write path
- ac3: a real-file race between registerOne's lock-wrapped registration and the plugin's writer confirms no lost update
- a freshly-created (non-existent) parent directory registration succeeds via createTomlMcpConfigWriter's default production VibeConfigFs
- the residual check-to-rename window and content-only comparison guarantee are documented alongside sc4

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| A paused-but-alive holder (live pid) is never reclaimed regardless of lock age | `t3` |
| A genuinely dead holder (process.kill throws ESRCH) is reclaimed via unlink-then-exclusive-create | `t3` |
| Two simulated reclaimers racing the post-unlink exclusive-create: the loser refuses busy, never retries a steal in the same attempt | `t3` |
| release() refusing to unlink when the lock's token no longer matches what was written at acquisition | `t3` |
| registerOne's vibe branch acquiring the lock before its precheck and the external add call, and releasing it in a finally regardless of the subprocess outcome | `t6` |
| registerOne reporting busy/failed when the lock cannot be acquired, without attempting the precheck or the external add | `t6` |
| command/args retain (key absent) vs set (key present, defined) vs clear (key present, explicit undefined) as three distinct, correctly-ordered cases | `t4` |
| defaultVibeConfigPath() returning the same string from every call site | `t1` |
| Lock-file creation creating its parent directory first when absent | `t3` |
| createTomlMcpConfigWriter accepting an injected VibeConfigFs fixture distinct from its HostFileSystem parameter | `t5` |
| registerOne's full vibe branch against a real temp-file config.toml, confirming the lock is held across the precheck and the simulated external add, then released | `t9` |
| A real-file race between registerOne's lock-wrapped registration and the plugin's own upsertServer against the same path, confirming no lost update | `t9` |
| createTomlMcpConfigWriter with its default production VibeConfigFs against a real temp-file config on a freshly-created parent directory | `t9` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s4 invariantsToPreserve[0]: registerOne's existing outer try/catch already distinguishes a config-parse failure from a genuinely absent config`
- **[[c2]]** `prior-artifact` `LLD s4 invariantsToPreserve[1]: a lock is never reclaimed on the basis of age alone; abandonment is proven only by a dead-pid liveness check`
- **[[c3]]** `prior-artifact` `LLD s4 contractDetails.api.defaultVibeConfigPath`
- **[[c4]]** `prior-artifact` `LLD s4 dataModelChanges: defaultVibeConfigPath (new, mcp-register.ts)`
- **[[c5]]** `prior-artifact` `LLD s4 migration.migrationSteps[0] (order 1): add defaultVibeConfigPath()`
- **[[c6]]** `prior-artifact` `LLD s4 contractDetails.api.VibeConfigAccess (upsertServer/removeServer interfaceSketch and the sc4 ownedContract)`
- **[[c7]]** `prior-artifact` `LLD s4 summary.prose`
- **[[c8]]** `prior-artifact` `LLD s4 contractDetails.api.acquireVibeConfigLock`
- **[[c9]]** `prior-artifact` `LLD s4 dataModelChanges: VibeConfigAccess's lock protocol (createVibeConfigAccess/acquireVibeConfigLock)`
- **[[c10]]** `prior-artifact` `LLD s4 errorPaths.errorCases[0],[1],[2],[3],[7]`
- **[[c11]]** `prior-artifact` `LLD s4 migration.migrationSteps[1-3],[5] (orders 2,3,4,6)`
- **[[c12]]** `prior-artifact` `LLD s4 migration.migrationSteps[4] (order 5): expose the acquire/release pair as acquireVibeConfigLock, usable independently of upsertServer/removeServer`
- **[[c13]]** `prior-artifact` `LLD s4 contractDetails.api.VibeConfigAccess.upsertServer`
- **[[c14]]** `prior-artifact` `LLD s4 contractDetails.api.VibeConfigAccess.removeServer`
- **[[c15]]** `prior-artifact` `LLD s4 dataModelChanges: VibeConfigAccess.upsertServer's field-merge rule`
- **[[c16]]** `prior-artifact` `LLD s4 errorPaths.errorCases[6]: a caller's incoming VibeConfigEntry has command explicitly set to undefined`
- **[[c17]]** `prior-artifact` `LLD s4 errorPaths.edgeCases`
- **[[c18]]** `prior-artifact` `LLD s4 migration.migrationSteps[7],[9] (orders 8,10)`
- **[[c19]]** `prior-artifact` `LLD s4 contractDetails.api.createTomlMcpConfigWriter`
- **[[c20]]** `prior-artifact` `LLD s4 dataModelChanges: createTomlMcpConfigWriter (toml-mcp-writer.ts)`
- **[[c21]]** `prior-artifact` `LLD s4 migration.migrationSteps[8] (order 9): add an optional vibeFs parameter to createTomlMcpConfigWriter`
- **[[c22]]** `prior-artifact` `LLD s4 contractDetails.api.registerOne`
- **[[c23]]** `prior-artifact` `LLD s4 dataModelChanges: registerOne (mcp-register.ts:466-538)`
- **[[c24]]** `prior-artifact` `LLD s4 errorPaths.errorCases[4],[5]`
- **[[c25]]** `prior-artifact` `LLD s4 migration.migrationSteps[6] (order 7): wrap registerOne's vibe-branch precheck and external vibe mcp add call`
- **[[c26]]** `prior-artifact` `LLD s4 hldContextSlice.boundary.internal`
- **[[c27]]** `prior-artifact` `LLD s4 testStrategy.testLevels[integration]`
- **[[c28]]** `prior-artifact` `LLD s4 testStrategy.acceptanceMapping`
- **[[c29]]** `prior-artifact` `LLD s4 errorPaths.edgeCases[0]: registerOne's lock-wrapped precheck+add and the plugin's own upsertServer racing`
