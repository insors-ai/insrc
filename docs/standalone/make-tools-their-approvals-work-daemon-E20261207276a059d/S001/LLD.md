<!-- insrc:artifact LLD-276a059d4e2e93fa-s1 -->

# LLD: STORY-276a059d4e2e93fa-s1 — Make tools and their approvals work on the daemon's worker threads

## Summary

**Epic:** `make-tools-their-approvals-work-daemon`
**HLD base run:** `wf-1796624599793-iig8ic`
**HLD effective hash:** `b3cc40dfc089...`

Every daemon thread that runs tools registers them for itself, along with the tracker refresh rules and the database drivers. The daemon keeps one approval exchange, on the main thread: a worker asks it and cancels through the channel it already has, and every subscribed client sees every request. Which calls need approval, and how the exchange treats answers, time-outs and replay, do not change.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)
10. [Open questions](#10-open-questions)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal

### 2.1 `registerBuiltinTools`

```typescript
(): void  (unchanged; now reached through one start-up function in src/daemon/tools/register-daemon-tools.ts that also loads the data drivers and registers the tracker refresh rules)
```

**Returns:** `void` — The calling thread has the full built-in tool set.

**Errors:**
- `Error` when A registration or a rule is wrong. On a worker this fails the worker's start, so its waiting requests are answered 'session worker could not start'.

**Preconditions:**
- Called once per thread, before the thread serves its first request.

**Postconditions:**
- The main thread, every session worker, the unattributed worker and the shared-state worker hold the same tool ids, the same two tracker refresh rules and the same driver kinds.
- Admin and indexing workers register nothing: they run no tools.

### 2.2 `getApprovalGate`

```typescript
(): ApprovalGate
```

**Returns:** `ApprovalGate` — On the main thread (and with daemon threads off), the daemon's broker. On a session or shared-state worker, the proxy installed at worker start (src/daemon/threads/approval-hub.ts).

**Preconditions:**
- A worker installs its proxy in startDaemonWorker, before it serves requests.

**Postconditions:**
- No worker ever asks a broker of its own. On a thread with a proxy installed, the local approval.subscribe and approval.answer handlers refuse instead of using the unused local broker.

### 2.3 `ApprovalBroker`

```typescript
ask(request: ApprovalRequest, signal?: AbortSignal): Promise<ApprovalAnswer | ApprovalDenial>  (the contract the worker proxy also implements)
```

**Parameters:**
- `request: ApprovalRequest` — The call to be approved; its id is a random UUID, so requests from different threads never collide.
- `signal: AbortSignal` _(optional)_ — The tool call's cancellation.

**Returns:** `Promise<ApprovalAnswer | ApprovalDenial>` — The first answer, or declined, timed-out, cancelled or no-client, as today.

**Postconditions:**
- ask never rejects, on the broker or on the proxy.
- A proxy whose channel fails resolves 'no-client', so the tool does not run.
- Aborting the signal on a worker closes the prompt on every subscribed client with reason 'cancelled'.

## 3. Data model changes

### 3.1 `Approval exchange ownership` — invariant-change

One ApprovalBroker per daemon, owned by the main thread, instead of one per thread. Relationship: broker (1) to subscribed client streams (0..n) and to pending requests (0..n); each pending request raised by a worker belongs to exactly one worker channel. Two new hub operations carry it: a request 'approval.ask' answered with the outcome, and a one-way 'approval.cancel'. A cancel that arrives before its request is registered is remembered and applied. When a worker's channel is reclaimed (exit, release or failed start), its pending requests are cancelled.

**Call sites:**
- `src/daemon/approval.ts:43`
- `src/daemon/approval-broker.ts`
- `src/daemon/threads/main-services.ts:580-670`
- `src/daemon/threads/workers.ts`
- `src/daemon/threads/worker-entry.ts`
- `src/daemon/tools/executor.ts`

### 3.2 `MAIN_THREAD_STATE_METHODS` — field-add

Add approval.subscribe and approval.answer, so the router serves them on the main thread. A subscriber no longer starts or occupies a session worker. They stay FIFO-exempt and keep the maintenance hold they have today.

**Call sites:**
- `src/daemon/threads/method-class.ts:397-401`
- `src/daemon/threads/router.ts:244-254`
- `src/daemon/handler-runtime.ts:1653`
- `src/daemon/handler-runtime.ts:1844`

### 3.3 `Per-thread tool set` — invariant-change

The tool registry, the tracker refresh rules and the driver registry stay per-thread state, now filled on every tool-running thread. A worker's refresh rules read the registered repositories from its own database handle. tools.config settings are already mirrored to workers.

**Call sites:**
- `src/daemon/index.ts:454`
- `src/daemon/index.ts:459`
- `src/daemon/index.ts:465`
- `src/daemon/threads/session-worker.ts:69-70`
- `src/daemon/db/drivers/index.ts`
- `src/workflow/tracker/refresh-hooks.ts`

### 3.4 `Module-state inventory` — field-modify

Replace the PROVISIONAL entries for approval and tool state with reviewed ones: approvalBroker is one-owner (main); the new installed gate is per-thread by design; the hooks map is a per-thread registry; the executor's gate and commonSetting, shell-helper's timeoutScale and convert-text's attemptDeadlineMs are test seams; call-handler's nextRequestId only numbers frames whose id the socket server rewrites; convert-text's tail keeps model conversions serial within one thread, as other model calls from different sessions already run side by side.

**Call sites:**
- `src/daemon/threads/__tests__/fixtures/module-state-inventory.json:324`
- `src/daemon/tools/hooks.ts`
- `src/daemon/tools/call-handler.ts`
- `src/daemon/tools/convert-text.ts`
- `src/daemon/server.ts:429`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Error paths

**Error cases**

- **The channel between a worker and the main thread fails while an approval is waiting.** (recoverable)
  - Detection: The hub request rejects (the port closed or the message could not be sent).
  - Response: The proxy resolves 'no-client' and logs the reason.
  - User impact: The tool does not run and the caller gets a denial.
- **A worker exits or is released while its request is shown to a client.** (recoverable)
  - Detection: The main thread reclaims the worker's channel and finds pending requests recorded for it.
  - Response: Each is cancelled in the broker, which sends the cancel frame to every subscriber.
  - User impact: The prompt closes; the caller already got 'session worker failed'.
- **Registering tools, rules or drivers throws on a worker (for example a native driver library that cannot load a second time).** (terminal)
  - Detection: The worker exits before it reports ready.
  - Response: The pool's existing start failure path answers the waiting requests; the shared-state worker counts it against its restart limit. No partial tool set is served.
  - User impact: Requests fail with the load error instead of a tool silently being missing.
- **A cancel arrives for a request the main thread has not registered yet.** (recoverable)
  - Detection: No pending entry for that channel and id.
  - Response: The id is remembered for that channel and the ask resolves 'cancelled' without being shown; the memory is dropped with the channel.
  - User impact: No prompt appears for a call already given up.
- **A tracker refresh rule fails on a worker after a pull or push.** (recoverable)
  - Detection: The rule throws, as on the main thread.
  - Response: The git call stays a success and carries hookFailures.
  - User impact: Same message as on the main thread.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No client is subscribed when a worker asks. | 'no-client' at once, as today. |
| A client subscribes while a worker's request is pending. | The request is replayed to it. |
| Two clients answer the same request. | The first answer applies; the second is told it was not accepted. |
| The subscriber and the caller are the same client. | Works: the answer reaches the main thread while the caller's worker waits. |
| A subscriber's process is the only activity of its client. | No session worker is started for it. |
| daemon.threads.enabled is false. | Behaviour is unchanged: one thread, the local broker, one registration. |
| A destructive call with tools.commonApproval set to auto. | Still asks, on a worker as on the main thread. |

**Invariants to preserve**

- Only the approval class, the call's mode and the user's setting decide whether to ask; a destructive call always asks. [[c1]]
- The tool runs only on a matching approve answer; every other outcome denies, and asking never throws. [[c3]]
- No caller can supply or replace the approval gate: it is installed by daemon start-up code only, and no request parameter reaches it. [[c3]]
- No request is persisted; a restart loses pending requests and their calls fail with the connection. [[c3]]
- The repository check of tools.call runs after approval and before the tool, on the thread that runs the tool. [[c1]]
- Tool execution stays off the router's main thread. [[c2]]

## 6. Test strategy

**Test framework:** `node:test with node:assert, run through the test coordinator (npm test)`

**Test levels**

- **unit** — The worker-side gate and its main-thread host, over a real message channel with a real broker.
  - Subjects: `The proxy resolves the broker's outcome and never rejects`, `A closed channel resolves 'no-client'`, `Abort before the reply sends cancel, and a cancel ahead of its ask still cancels`, `Reclaiming a channel cancels only that channel's requests`
- **integration** — Real session and shared-state worker threads behind the router and session pool, with two client identities, so a per-thread copy cannot pass.
  - Subjects: `tools.call of git_status and file_read succeeds on a session worker and on the unattributed worker`, `A session worker and the shared-state worker report the same tool ids, rules and driver kinds as the main-thread registration`, `Client A subscribes, client B deletes a tag: A is asked, approve deletes it, decline leaves it`, `With no subscriber B is denied as 'no-client' and the tag remains`, `Closing B's call, and terminating B's worker, each send A a cancel frame`, `A client subscribing while B waits gets the request replayed; a second answer is not accepted`, `Subscribing starts no session worker`, `A file-based database tool answers on a session worker`, `A successful git_push from a worker runs the tracker refresh rule`
  - Fixtures: `A temporary HOME and a temporary registered git repository with a local bare remote`, `A small CSV file registered as a data source`, `A test-only method on the session worker that reports its tool ids, rule ids and driver kinds`
- **contract** — The guard and routing tables state the new ownership.
  - Subjects: `approval.subscribe and approval.answer are main-thread methods`, `The module-state inventory passes with no PROVISIONAL entry under src/daemon/approval.ts or src/daemon/tools`
- **smoke** — The installed daemon after update.
  - Subjects: `tools.call of git_status answers success on the running daemon`, `With the terminal UI open, a delete of a throwaway tag from another client prompts there`, `Time to start a session worker, recorded before and after`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `tools.call of git_status and file_read succeeds on a session worker and on the unattributed worker`, `A session worker and the shared-state worker report the same tool ids, rules and driver kinds as the main-thread registration`, `A file-based database tool answers on a session worker`, `A successful git_push from a worker runs the tracker refresh rule` |
| `ac2` | `Client A subscribes, client B deletes a tag: A is asked, approve deletes it, decline leaves it`, `A client subscribing while B waits gets the request replayed; a second answer is not accepted`, `Closing B's call, and terminating B's worker, each send A a cancel frame` |
| `ac3` | `With no subscriber B is denied as 'no-client' and the tag remains`, `The proxy resolves the broker's outcome and never rejects`, `A closed channel resolves 'no-client'` |
| `ac4` | `The module-state inventory passes with no PROVISIONAL entry under src/daemon/approval.ts or src/daemon/tools` |

## 7. Migration

**State before:** With daemon threads on, tools.call answers 'No tool registered' for every built-in tool, database drivers are absent on workers, and each worker has its own approval broker (analyze bundles: who calls the registrars; which threads serve what; data drivers).

**State after:** Tool-running threads hold the full tool, rule and driver set; one approval exchange on the main thread serves every caller and every subscriber.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Ship the daemon change; the daemon update restarts it. — ↩ rollbackable
2. Clients that were subscribed reconnect as they do after any restart; pending requests from before the restart are gone, as today. — ↩ rollbackable

**Backward compat:** No change to any socket method, parameter, frame or client. approval.subscribe, approval.answer and tools.call keep their shapes. No stored data changes. One visible difference: calls that always failed now run, so destructive calls from agents will start prompting in the terminal UI and VS Code.

## 8. Alternatives considered

### 8.1 a1: One approval exchange on the main thread; each tool-running thread registers its own tools — **CHOSEN**

Workers register tools, rules and drivers themselves, and ask the main thread's single broker over the existing hub.

One start-up function registers the built-in tools, the tracker refresh rules and the data drivers; the main thread and the session/shared-state worker entry both call it. The existing ApprovalBroker stays unchanged on the main thread. approval.subscribe and approval.answer are served there (added to the main-thread method set). On a worker, the executor's gate is a small proxy that sends ask and cancel over the hub; the main thread drops a worker's pending requests when that worker exits.

### 8.2 a2: Run tool calls on the main thread

Serve tools.call, approval.subscribe and approval.answer on the main thread.

Add the three methods to the main-thread method set so the registry and broker already set up there are used unchanged.

**Rejected because:** Leaves analyze and workflow tool use on workers broken and puts tool work on the routing thread.

### 8.3 a3: Approval exchange on the shared-state worker

Host the broker on the shared-state worker and route to it.

Route approval.subscribe and approval.answer to the shared-state worker; other workers ask through new in-daemon-only methods over the router.

**Rejected because:** Gives one exchange but needs its own cancel protocol and loses pending requests when that worker restarts.

## 9. References

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]`
- **[[c2]]** `analyze-bundle` `s1.analyzeBundles[1]`
- **[[c3]]** `analyze-bundle` `s1.analyzeBundles[2]`
- **[[c4]]** `analyze-bundle` `s1.analyzeBundles[3]`
- **[[c5]]** `analyze-bundle` `s1.analyzeBundles[4]`
- **[[c6]]** `prior-artifact` `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/ISSUE.md`

## 10. Open questions

- By the code, not run: an open approval.subscribe stream holds the daemon's maintenance request hold for as long as it is open, so maintenance cannot get the store while a client is subscribed. This is so today and the fix keeps it. Should it be filed as a separate bug?

## Resolved questions

- `qd81e0461` — By the code, not run: an open approval.subscribe stream holds the daemon's maintenance request hold for as long as it is open, so maintenance cannot get the store while a client is subscribed. This is so today and the fix keeps it. Should it be filed as a separate bug?
  - **deferred**: deferred for review — The user asked to go ahead with the fix; this concern does not change it. Deferred by the agent, to be put to the user after the build. _(2026-12-07T06:36:31.750Z)_

## Citations

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]`
- **[[c2]]** `analyze-bundle` `s1.analyzeBundles[1]`
- **[[c3]]** `analyze-bundle` `s1.analyzeBundles[2]`
- **[[c4]]** `analyze-bundle` `s1.analyzeBundles[3]`
- **[[c5]]** `analyze-bundle` `s1.analyzeBundles[4]`
- **[[c6]]** `prior-artifact` `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/ISSUE.md`
