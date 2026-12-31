<!-- insrc:artifact PLAN-e1bfe4a4e63b6e95-s5 -->

# Plan: STORY-e1bfe4a4e63b6e95-s5

## Summary

**Epic:** `close-workflow-lifecycle-approval-gaps`
**LLD run:** `wf-1798531079452-4gesyo`
**LLD effective hash:** `a43a397fc83e...`

Building s5 makes the daemon keep in-progress workflow, analysis and security-review runs in small files under ~/.insrc/step-state, written before each token is handed back and read back when the daemon starts, so a restart no longer loses a run. The store also remembers runs that finished or expired, so a stale token gets a plain answer instead of a message blaming a restart, and a run saved by another insrc version is refused rather than misread. Tests keep the memory-only store; only the daemon turns the files on.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`

s1-s4 did not touch the step-state store, its three loaders, the codecs or main.ts's ThreadServices construction. Their daemon calls are single-shot and hold no step state. s4's lesson carries over: tests must never write under ~/.insrc, so the durable directory is opt-in and only main.ts passes it. The audit tables s2-s4 edited (handler-runtime, repo-call-audit, docs/daemon.md) need no change because s5 adds no daemon call.

**Sources:**
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s1.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s2.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s3.json
- .insrc/artifacts/BUILD-e1bfe4a4e63b6e95-s4.json
- .insrc/artifacts/LLD-e1bfe4a4e63b6e95-s5.json

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Miss records and StepLookupMiss in the store | M | — | — | unit: src/daemon/threads/__tests__/step-state-misses.test.ts: finished, expired, evicted and pruned lookups; unit: src/daemon/threads/__tests__/step-state-misses.test.ts: hub round trip returns the same miss; unit: src/daemon/threads/__tests__/step-state.test.ts (existing, unchanged) | [[c1]] [[c3]] |
| 2 | **`t2`** Durable write path | M | — | `t1` | unit: src/daemon/threads/__tests__/step-state-durable.test.ts: write path (files, supersedes, miss rewrites, eviction, touchedAt throttle); unit: src/daemon/threads/__tests__/step-state-durable.test.ts: unsafe payload and failed write stay in memory; unit: src/daemon/threads/__tests__/step-state-durable.test.ts: no durableDir writes nothing | [[c2]] [[c4]] [[c5]] |
| 3 | **`t3`** Reload on start | M | — | `t2` | unit: src/daemon/threads/__tests__/step-state-durable.test.ts: reload (same token in a new store, leftovers, supersedes, ageing, bad files, pruning, missing directory) | [[c2]] [[c5]] |
| 4 | **`t4`** Plain miss messages and version check in the three loaders | M | — | `t1` | unit: src/daemon/steps/__tests__/step-lookup-messages.test.ts: workflow, analyze and security-review miss messages; unit: src/daemon/steps/__tests__/step-lookup-messages.test.ts: version check on load and analyze 'not-found'; integration: src/mcp/__tests__/mcp-process-e2e.test.ts (updated wording) | [[c3]] [[c6]] |
| 5 | **`t5`** Daemon wiring and restart integration tests | M | — | `t3`, `t4` | integration: src/daemon/steps/__tests__/workflow-step-restart.test.ts; integration: src/daemon/steps/__tests__/analyze-step-restart.test.ts | [[c2]] [[c7]] |
| 6 | **`t6`** Live restart check | S | — | `t5` | smoke: live restart check on the installed daemon (evidence t6-smoke.md) | [[c7]] |

### 2.1 TASK-e1bfe4a4e63b6e95-s5-t1 — Miss records and StepLookupMiss in the store

Widen read/take to return StepEntry | StepLookupMiss | undefined. The in-memory store keeps finished records (release, take) and expired records (TTL sweep) per kind, retained 7 days and at most 1,000 per kind; LRU eviction keeps no record. The hub passes the value through unchanged. Memory-only behaviour is otherwise unchanged.

**Acceptance checks:**
- release then read returns { error: 'step-finished' }; a second take returns step-finished
- an entry swept past the TTL reads as { error: 'step-expired', touchedAt }
- an LRU-evicted token reads as undefined
- miss records older than 7 days or beyond 1,000 per kind are pruned
- a worker-side HubStepStateStore read of a released token returns the same step-finished miss as the main-thread store
- the existing step-state tests pass unchanged

### 2.2 TASK-e1bfe4a4e63b6e95-s5-t2 — Durable write path

Add PATHS.stepState and an optional durableDir to LocalStepStateStore. With it set, mint/update write <kind>/<token>.json ({ format: 1, entry, supersedes? }) by temp file ('.tmp-' prefix), fsync and rename before returning the token; update deletes the superseded file after the rename; release, take and the TTL sweep rewrite the file as a finished or expired miss with no payload; LRU eviction deletes the file; reads persist touchedAt at most once a minute per token. A JSON-safety walker keeps an unsafe payload in memory only with a warning naming the kind and first offending path; a failed write keeps the entry in memory and logs the error. Without durableDir nothing touches disk.

**Acceptance checks:**
- mint and update leave exactly one entry file per live run, written before the token is returned, and the update's file names the token it supersedes
- release, take and a TTL sweep rewrite the file as a miss with no payload; an LRU eviction deletes it
- touchedAt is written to the file at most once a minute per token
- a non-JSON-safe payload and a failed write keep the entry in memory, write no file, and log a warning or error
- a store built without durableDir never touches the filesystem

### 2.3 TASK-e1bfe4a4e63b6e95-s5-t3 — Reload on start

With durableDir set, the LocalStepStateStore constructor synchronously reads every <kind>/*.json: deletes '.tmp-' leftovers, drops a file another file supersedes, ages out active entries past the TTL (rewritten as expired), loads finished and expired miss records, prunes miss records past 7 days or 1,000 per kind, and skips an unreadable, unparsable, wrong-format or mismatched file with a warning naming its path. A missing directory is fine.

**Acceptance checks:**
- an entry minted and updated by one store is read with the same token by a new store over the same directory, payload and meta intact
- a '.tmp-' leftover is removed and a superseded file is dropped at reload without a miss record
- a file aged past the TTL loads as expired; finished files load as finished
- a corrupt, wrong-format or mismatched file is skipped with a warning and left in place
- miss records past 7 days or 1,000 per kind are pruned at reload
- a missing directory loads nothing and throws nothing

### 2.4 TASK-e1bfe4a4e63b6e95-s5-t4 — Plain miss messages and version check in the three loaders

Workflow, analyze and security-review loadState turn a StepLookupMiss or undefined into a message naming finished, expired (with touchedAt) or not known to this daemon (never issued here, superseded by a later turn, or removed because more than 100 newer runs were held), with how to start again and no mention of a restart. Analyze decodeState gets a 'not-found' code. Workflow and analyze check the stored payload's version on load and raise their 'wrong-version' error. Update the e2e test that asserted the old wording.

**Acceptance checks:**
- each loader's finished, expired and not-known messages name that case and do not contain 'restart'
- the not-known message names its three causes and says to start again with phase='start'
- a security-review confirm_wait token used twice reports already used
- analyze decodeState maps a miss to 'not-found'
- a stored payload with another version raises wrong-version
- src/mcp/__tests__/mcp-process-e2e.test.ts asserts the new wording

### 2.5 TASK-e1bfe4a4e63b6e95-s5-t5 — Daemon wiring and restart integration tests

main.ts builds ThreadServices with a durable LocalStepStateStore over PATHS.stepState. Integration tests drive real workflow (stub) and analyze turns, rebuild the store over the same directory, and continue with the same token.

**Acceptance checks:**
- main.ts passes PATHS.stepState and no other ThreadServices construction does
- a stub workflow run continues with the same token after the store is rebuilt
- an analysis part-way through (after plan) continues after the store is rebuilt
- a session-memory analysis writes no file
- the real workflow, analyze and security-review payloads produced in the tests pass the JSON-safety walker (no in-memory-only warning)

### 2.6 TASK-e1bfe4a4e63b6e95-s5-t6 — Live restart check

On the installed daemon: start a workflow stage and an analysis on a throwaway repository under ~/work/tmp, restart the daemon with daemon-ctl.sh, continue both with their tokens, and replay a finished token. Record the evidence, then unregister and delete the throwaway.

**Acceptance checks:**
- a workflow stage continues after daemon-ctl.sh restart
- an analysis continues after daemon-ctl.sh restart
- replaying a finished workflow token reports it finished

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| src/daemon/threads/step-state.ts | `t1`, `t2`, `t3`, `t5` |
| src/daemon/steps/workflow-step/state-store.ts | `t4`, `t5` |
| src/daemon/steps/workflow-step/state.ts | `t4` |
| src/daemon/steps/analyze-step/state-store.ts | `t4`, `t5` |
| src/daemon/steps/analyze-step/state.ts | `t4` |
| src/workflow/security-review/handle-security-review-step.ts | `t4` |
| installed daemon | `t6` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s5 contractDetails: SharedStepStateStore.read/take/release (StepLookupMiss)`
- **[[c2]]** `prior-artifact` `LLD s5 dataModelChanges: DurableStepEntry file envelope and PATHS.stepState`
- **[[c3]]** `prior-artifact` `LLD s5 dataModelChanges: StepLookupMiss on read/take`
- **[[c4]]** `prior-artifact` `LLD s5 contractDetails: LocalStepStateStore durableDir, mint and update`
- **[[c5]]** `prior-artifact` `LLD s5 errorPaths: crash leftovers, supersedes, failed write, unsafe payload, bad file`
- **[[c6]]** `prior-artifact` `LLD s5 contractDetails: loadState and decodeState messages and version check`
- **[[c7]]** `prior-artifact` `LLD s5 migration and testStrategy: main.ts wiring, integration and smoke checks`
