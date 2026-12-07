<!-- insrc:artifact PLAN-276a059d4e2e93fa-s1 -->

# Plan: STORY-276a059d4e2e93fa-s1

## Summary

**Epic:** `make-tools-their-approvals-work-daemon`
**LLD run:** `wf-1796624599793-iig8ic`
**LLD effective hash:** `b3cc40dfc089...`

Every tool-running daemon thread first gets the full set of tools, tracker rules and database drivers. A small approval proxy and its main-thread host are then built and wired in together, so one exchange serves every caller and every subscribed client. The work ends with the thread-safety records reviewed and a check on a real daemon in a throwaway home; the installed daemon and its terminal UI prompt are checked only after the user updates it.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Register tools, tracker rules and drivers on every tool-running thread | M | approved r1 | — | integration: tools.call of git_status and file_read succeeds on a session worker and on the unattributed worker; integration: A session worker and the shared-state worker report the same tool ids, rules and driver kinds as the main-thread registration; integration: A file-based database tool answers on a session worker; integration: A successful git_push from a worker runs the tracker refresh rule; unit: The start-up function is imported only by the main thread entry and the session worker entry | [[c1]] [[c2]] [[c3]] |
| 2 | **`t2`** The worker-side approval proxy and its main-thread host | M | approved r1 | — | unit: The proxy resolves the broker's outcome and never rejects; unit: A closed channel resolves 'no-client'; unit: Abort before the reply sends cancel, and a cancel ahead of its ask still cancels; unit: Reclaiming a channel cancels only that channel's requests | [[c1]] [[c3]] |
| 3 | **`t3`** One approval exchange for the whole daemon | M | approved r1 | `t1`, `t2` | integration: Client A subscribes, client B deletes a tag: A is asked, approve deletes it, decline leaves it; integration: With no subscriber B is denied as 'no-client' and the tag remains; integration: Closing B's call, and terminating B's worker, each send A a cancel frame; integration: A client subscribing while B waits gets the request replayed; a second answer is not accepted; integration: Subscribing starts no session worker; unit: approval.subscribe and approval.answer are main-thread methods | [[c1]] [[c2]] [[c3]] |
| 4 | **`t4`** Review the module-state entries for approval and tool state | S | approved r1 | `t3` | unit: The module-state inventory reports nothing new, with no PROVISIONAL entry under src/daemon/approval.ts or src/daemon/tools | [[c2]] |
| 5 | **`t5`** Check a real daemon end to end | S | approved r1 | `t4` | smoke: On a built daemon in a temporary HOME, tools.call of git_status answers success; smoke: On that daemon, a delete of a throwaway tag from one client prompts a second subscribed client; smoke: Time to start a session worker, recorded before and after | [[c4]] [[c5]] |

### 1.1 TASK-276a059d4e2e93fa-s1-t1 — Register tools, tracker rules and drivers on every tool-running thread

First record the baseline time to start a session worker. Then add src/daemon/tools/register-daemon-tools.ts (built-in tools, data drivers, tracker refresh rules); the main thread and the session/shared-state worker entry call it before serving. Add a test-only worker method that reports tool ids, rule ids and driver kinds. Classify any new module state the guard finds.

**Acceptance checks:**
- The baseline session worker start time is recorded before the worker entry changes
- tools.call of a read tool succeeds on a session, unattributed and shared-state worker
- Workers report the same tool ids, rule ids and driver kinds as the main-thread registration
- A file database tool answers on a session worker
- A git push from a worker runs the tracker refresh rule
- The start-up function is imported only by the main thread entry and the session worker entry, checked by a test that reads the imports

### 1.2 TASK-276a059d4e2e93fa-s1-t2 — The worker-side approval proxy and its main-thread host

Add src/daemon/threads/approval-hub.ts: a proxy implementing the gate over the hub (approval.ask, approval.cancel) and a host that serves them against a broker, records which channel owns each request, remembers an early cancel and reclaims a channel. Not wired in yet.

**Acceptance checks:**
- The proxy returns the broker's outcome and never rejects
- A closed channel answers 'no-client'
- Abort sends cancel, and a cancel that arrives first still cancels without showing a prompt
- Reclaiming one channel cancels only its requests

### 1.3 TASK-276a059d4e2e93fa-s1-t3 — One approval exchange for the whole daemon

In one commit: serve the hub operations from ThreadServices and reclaim on worker exit; install the proxy in startDaemonWorker; make the local subscribe and answer handlers refuse on a thread with a proxy; serve approval.subscribe and approval.answer on the main thread. Update the router test that assumed the old routing.

**Acceptance checks:**
- With two client identities on real workers, a destructive call from one is answered by the other, and approve and decline both take effect
- No subscriber means 'no-client' and nothing changes
- Cancelling the call or terminating its worker sends a cancel frame
- A late subscriber gets the pending request; a second answer is refused
- Subscribing starts no session worker
- With daemon threads off nothing changes: the existing approval and tool test files, which run without workers, are unmodified and have no failure they did not have before this fix

### 1.4 TASK-276a059d4e2e93fa-s1-t4 — Review the module-state entries for approval and tool state

Replace every PROVISIONAL entry for src/daemon/approval.ts and src/daemon/tools with a reviewed classification and reason, correcting code if a review shows a per-thread copy is wrong.

**Acceptance checks:**
- The module-state inventory test reports nothing it did not report before this fix
- No PROVISIONAL entry remains under src/daemon/approval.ts or src/daemon/tools

### 1.5 TASK-276a059d4e2e93fa-s1-t5 — Check a real daemon end to end

Start the built daemon in a throwaway HOME, call a read tool and a destructive tool over its socket from two clients, and record the time to start a session worker to compare with t1's baseline. Run the full test sweep. The installed daemon is checked only after the user updates it.

**Acceptance checks:**
- The isolated daemon answers a read tool and prompts the other client for a destructive one
- Session worker start time is recorded and compared with the baseline
- The full test sweep result is recorded

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| The proxy resolves the broker's outcome and never rejects | `t2` |
| A closed channel resolves 'no-client' | `t2` |
| Abort before the reply sends cancel, and a cancel ahead of its ask still cancels | `t2` |
| Reclaiming a channel cancels only that channel's requests | `t2` |
| tools.call of git_status and file_read succeeds on a session worker and on the unattributed worker | `t1` |
| A session worker and the shared-state worker report the same tool ids, rules and driver kinds as the main-thread registration | `t1` |
| Client A subscribes, client B deletes a tag: A is asked, approve deletes it, decline leaves it | `t3` |
| With no subscriber B is denied as 'no-client' and the tag remains | `t3` |
| Closing B's call, and terminating B's worker, each send A a cancel frame | `t3` |
| A client subscribing while B waits gets the request replayed; a second answer is not accepted | `t3` |
| Subscribing starts no session worker | `t3` |
| A file-based database tool answers on a session worker | `t1` |
| A successful git_push from a worker runs the tracker refresh rule | `t1` |
| approval.subscribe and approval.answer are main-thread methods | `t3` |
| The module-state inventory passes with no PROVISIONAL entry under src/daemon/approval.ts or src/daemon/tools | `t4` |
| tools.call of git_status answers success on the running daemon | `t5` |
| With the terminal UI open, a delete of a throwaway tag from another client prompts there | `t5` |
| Time to start a session worker, recorded before and after | `t5` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD s1 contractDetails: start-up registration, getApprovalGate and the ask contract`
- **[[c2]]** `prior-artifact` `LLD s1 dataModelChanges: one approval exchange, main-thread methods, per-thread tool set, module-state inventory`
- **[[c3]]** `prior-artifact` `LLD s1 errorPaths: error cases, edge cases and invariants to preserve`
- **[[c4]]** `prior-artifact` `LLD s1 testStrategy: smoke level`
- **[[c5]]** `prior-artifact` `LLD s1 migration: ships by daemon update, no method or stored data changes`
