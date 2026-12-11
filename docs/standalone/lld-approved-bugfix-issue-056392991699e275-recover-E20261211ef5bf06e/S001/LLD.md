<!-- insrc:artifact LLD-ef5bf06eac921582-s1 -->

# LLD: STORY-ef5bf06eac921582-s1 — LLD for approved bugfix ISSUE-056392991699e275: recover chat turns whose owning window pid was reused after a crash (VS Code plugin chat; owner-host identity for liveTurn and chat lock).

## Summary

**Epic:** `lld-approved-bugfix-issue-056392991699e275-recover`
**HLD base run:** `wf-1797002658142-zfn2hl`
**HLD effective hash:** `ef5bf06eac92...`

A chat turn records which VS Code window owns it, today by process id alone. This Story adds a boot-qualified identity for that owning window (the same 'linux:<boot_id>:<ticks>' / 'darwin:<lstart>' marker the backend already uses) to the saved turn and to the chat lock, and makes every 'is the owner still alive?' check compare identities instead of just probing the pid. A dead window whose pid was reused by another process, or by any process after a reboot, is then recognised as gone, so the recovery observer, reopening the chat, and Stop can all finalize or take over the turn. Records written before the fix still recover through a bounded fallback once the turn's CLI is verifiably gone.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)
10. [Open questions](#10-open-questions)

## 1. Epic impact analysis

**Does not apply**: Standalone bugfix Story; no other Story of this Epic has a BUILD.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal

### 3.1 `processAliveCheck`

```typescript
function processAliveCheck(isAlive: (pid: number) => boolean, startTimeOf: (pid: number) => number | undefined, identityOf?: (pid: number) => string | undefined): (pid: number, startedAt?: number, identity?: string) => boolean
```

**Parameters:**
- `isAlive: (pid: number) => boolean` — Existing bare presence probe (unchanged).
- `startTimeOf: (pid: number) => number | undefined` — Existing CLI start-tick reader (unchanged; still used when `startedAt` is given).
- `identityOf: (pid: number) => string | undefined` _(optional)_ — New: boot-qualified identity reader for host pids, backed by readProcessIdentity(pid)?.startedAt; returns undefined when the pid is positively absent and throws when unverifiable. Injectable for tests.

**Returns:** `(pid: number, startedAt?: number, identity?: string) => boolean` — true = the recorded process is (or cannot be shown not to be) still running. When `identity` is given: false if the pid is gone or now carries a different identity; true if the identity matches; true if the identity cannot be read (conservative). Without `identity`, behaviour is exactly as today (CLI start-tick check when `startedAt` is given, bare probe otherwise).

**Preconditions:**
- `identity`, when given, is a value previously produced by the same identityOf for the owning host.

**Postconditions:**
- Never throws: an unreadable identity yields true (alive), never false.
- Calls without the third argument are byte-for-byte equivalent to the current function, so existing callers (chat queue worker) are unaffected.

### 3.2 `readProcessIdentity`

```typescript
function readProcessIdentity(pid: number): ProcessIdentity | undefined  // consumed unchanged from src/shared/daemon-process.ts
```

**Parameters:**
- `pid: number` — Process (or, on Linux, thread) id to identify.

**Returns:** `ProcessIdentity | undefined` — `startedAt` is the boot-qualified start marker used as the owner-host identity token; undefined means positively absent.

**Errors:**
- `Error` when Identity cannot be verified (unsupported platform, unreadable /proc, process changed mid-read); callers treat this as 'unknown', never 'departed'.

**Postconditions:**
- Consumed as-is; no change to src/shared/daemon-process.ts.

## 4. Data model changes

### 4.1 `LiveTurn (persisted in the chat session head)` — field-add

Add optional `ownerHostStartedAt?: string | undefined`: the boot-qualified identity of the window named by `ownerHostPid`, written together with ownerHostPid whenever a window takes ownership (turn start and follow claim), and removed together with it when a detach orphans the turn (ownerHostPid 0). Relationship: LiveTurn 0..1 -> 1 owning extension host, identified by (ownerHostPid, ownerHostStartedAt); direction LiveTurn -> host; the host does not own the record (records are shared by all windows). Compatibility: optional and additive. Old windows ignore it; records without it are treated as legacy (bare pid) by the new code. mergeActiveChatFields carries liveTurn as a whole object, so the field travels with it without merge changes.

```
LiveTurn { ownerHostPid: number; + ownerHostStartedAt?: string | undefined; pid?: number; startedAt?: number | null; ... }
```

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts:300-322`
- `vscode-plugin/src/chat/turn-lifecycle.ts:471`
- `vscode-plugin/src/chat/turn-lifecycle.ts:529`
- `vscode-plugin/src/chat/turn-lifecycle.ts:607`
- `vscode-plugin/src/chat/turn-lifecycle.ts:619`
- `vscode-plugin/src/chat/turn-lifecycle.ts:772`
- `vscode-plugin/src/chat/chat-panel.ts:864`

### 4.2 `LockFileRecord (~/.insrc/chat-locks/<sessionId>.lock)` — field-add

Add optional `hostStartedAt: string | null`: the lease-taking host's identity, written with hostPid. The host-only holder check (cliPid null) compares it via processAliveCheck's identity path; parseRecord accepts its absence (legacy lock files) and keeps the bare probe for them. Compatibility: additive; an old window reading a new lock ignores the field.

```
LockFileRecord { sessionId; cliPid: number | null; hostPid: number; + hostStartedAt: string | null; startedAt: number | null; token; output }
```

**Call sites:**
- `vscode-plugin/src/chat/session-lock.ts:252-265`
- `vscode-plugin/src/chat/session-lock.ts:371-390`
- `vscode-plugin/src/chat/session-lock.ts:422`
- `vscode-plugin/src/chat/session-lock.ts:431`

### 4.3 `TurnLifecycleDeps / chat panel host deps / file session-lock deps` — field-add

Each dependency bag that already carries `hostPid` gains an optional `hostStartedAt?: string | undefined` (this window's own identity, captured once at activation from readProcessIdentity(process.pid)?.startedAt, undefined when unreadable), and the injected isAlive gains the optional identity argument from processAliveCheck. Wiring: vscode-plugin/src/extension.ts passes it next to process.pid.

**Call sites:**
- `vscode-plugin/src/chat/turn-lifecycle.ts:72`
- `vscode-plugin/src/extension.ts:1089`
- `vscode-plugin/src/extension.ts:1106`

### 4.4 `Owner-departure rule (invariant used by the four gates)` — invariant-change

Old invariant: an owner host is alive iff its pid answers process.kill(pid, 0). New invariant: (1) ownerHostPid 0 = orphaned (unchanged). (2) With an identity token: the owner is alive iff the pid currently carries the same identity; a different identity or an absent pid = departed; unreadable = alive. (3) Legacy record (no token): bare probe as before, EXCEPT in the detached-chat observer, which treats the owner as departed when the turn's CLI is verifiably departed (liveTurn.pid with liveTurn.startedAt) and the session has had no activity for at least a grace period of two observer intervals, so a dead legacy owner blocks for a bounded time only. Applied at: observer skip (vscode-plugin/src/chat/chat-panel.ts:864), follow refusal (vscode-plugin/src/chat/turn-lifecycle.ts:607, which also governs Stop's re-follow at vscode-plugin/src/chat/chat-panel.ts:3728-3733), and chat-lock holder liveness (vscode-plugin/src/chat/session-lock.ts:431). The same-window short-circuit (vscode-plugin/src/chat/chat-panel.ts:863) and queue recoverCli pid comparison (vscode-plugin/src/chat/chat-panel.ts:4145) are identity comparisons with this window and stay pid-based.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:863`
- `vscode-plugin/src/chat/chat-panel.ts:864`
- `vscode-plugin/src/chat/chat-panel.ts:4145`
- `vscode-plugin/src/chat/turn-lifecycle.ts:607`
- `vscode-plugin/src/chat/session-lock.ts:431`

## 5. Error paths

**Error cases**

- **The window cannot read its own identity at activation (unsupported platform such as Windows, /proc unreadable, process changed mid-read).** (recoverable)
  - Detection: readProcessIdentity(process.pid) throws during activation wiring; the wrapper catches it and yields undefined.
  - Response: hostStartedAt is left undefined; this window writes records without an identity token, so other windows treat them as legacy (bare probe plus the observer's bounded fallback). Logged once at warn.
  - User impact: None beyond today's behaviour on that platform; recovery after pid reuse falls back to the bounded legacy rule.
- **A gate cannot verify the recorded owner's identity (identity read throws for a present pid, e.g. permission denied or a race while the process exits).** (recoverable)
  - Detection: identityOf(pid) throws inside processAliveCheck's identity path.
  - Response: Treat the owner as alive for this evaluation (conservative, as processPresence does for EPERM today); the next observer tick re-evaluates.
  - User impact: Recovery is delayed by at most a few observer intervals in a transient race; never steals a turn from a live window.
- **On macOS, the identity read spawns `ps` and it times out or fails.** (recoverable)
  - Detection: readProcessIdentity's execFileSync throws; it then probes with process.kill and returns undefined only on ESRCH.
  - Response: Same as the unverifiable case: alive unless positively absent.
  - User impact: At most a delayed recovery; no ownership theft.
- **A legacy record (no ownerHostStartedAt) whose owner window is genuinely alive, while its CLI has exited and the window has not yet finalized.** (recoverable)
  - Detection: Observer legacy fallback sees CLI verifiably departed but lastActivityAt is within the grace period.
  - Response: Observer does not take over; the live owner finalizes as it does today. Only after the grace period with no activity may the observer finalize, and it then uses the existing stillSameTurn re-check before writing.
  - User impact: None: a live owner finalizes immediately at its terminal event, well inside the grace period.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| ownerHostPid is reused by a thread id of another process (the observed crash case: /proc/<pid> exists, Tgid differs). | Identity of that thread differs from the recorded token (different start ticks, possibly different boot id), so the owner is departed; observer finalizes or follow takes over. |
| Machine rebooted and ownerHostPid is reused by an unrelated process whose start ticks happen to equal the recorded ticks. | The boot id in the token differs, so the owner is departed. |
| ownerHostPid is 0 (orphaned by a detach). | Unchanged: any window may follow; no identity is consulted and ownerHostStartedAt is absent. |
| ownerHostPid equals this window's own pid. | Unchanged same-window short-circuit (pid comparison with this host); the lifecycle owns it. |
| A new window writes a record and an old (pre-fix) window reads it. | The old window ignores ownerHostStartedAt and behaves as today; no parse failure. |
| Lock file written by a pre-fix window (no hostStartedAt) with cliPid null. | parseRecord yields hostStartedAt null; the holder check keeps the bare probe for that record (existing stale-lock timeout still applies). |
| Legacy record whose CLI pid has no recorded startedAt (null/undefined). | CLI departure cannot be verified by identity, so the legacy fallback does not fire; behaviour is as today. (The observed record had startedAt, so it is covered.) |
| Window A follows (claims) a turn: ownership moves from a dead owner to A. | ownerHostPid and ownerHostStartedAt are written together from A's deps in one save; never a pid with another window's token. |

**Invariants to preserve**

- A turn whose owner window is genuinely alive is never finalized, followed or stolen by another window (the observer and follow skip it). [[c1]]
- ownerHostPid 0 means orphaned by a detach: any window may follow without consulting liveness. [[c2]]
- The CLI pid is identity-checked by its recorded start ticks (processDeparted with startedAt); that behaviour and the chat queue worker's use of processAliveCheck(pid, startedAt) stay unchanged. [[c4]]
- Persisted head and lock formats stay backward compatible: parseRecord accepts records with only a numeric hostPid, and LiveTurn fields remain optional for back-compat. [[c3]]
- The observer finalizes only when caught up, its checkpoint saved, the CLI verified dead, and liveTurn unchanged since the pass began (stillSameTurn / same re-checks). [[c1]]

## 6. Test strategy

**Test framework:** `node:test with node:assert/strict, run by the repository test coordinator (npm test -- 'vscode-plugin/src/chat/__tests__/*.test.ts'), matching vscode-plugin/src/chat/__tests__/chat-panel.test.ts, turn-lifecycle.test.ts and session-lock.test.ts`

**Test levels**

- **unit** — Pin the owner-departure rule in processAliveCheck: identity given -> gone/different = departed, same = alive, unreadable = alive; identity absent -> today's behaviour unchanged.
  - Subjects: `processAliveCheck (vscode-plugin/src/chat/chat-queue-setup.ts)`
  - Fixtures: `Injected isAlive / startTimeOf / identityOf fakes (identityOf that returns a value, returns undefined, and throws)`
- **unit** — Lifecycle gates: follow refuses a turn whose owner identity still matches, takes over when the owner pid is present with a different identity, writes ownerHostPid and ownerHostStartedAt together on start/claim and clears both on detach.
  - Subjects: `turn-lifecycle follow / start / detach (vscode-plugin/src/chat/turn-lifecycle.ts)`
  - Fixtures: `Existing turn-lifecycle.test.ts harness extended with a hostStartedAt dep and an identity-aware isAlive fake`
- **unit** — Chat lock: a lock with cliPid null and a hostPid now held by a different identity is replaced as stale; a legacy lock without hostStartedAt keeps the bare probe; the new field round-trips through parseRecord.
  - Subjects: `createFileSessionLocks holder liveness and parseRecord (vscode-plugin/src/chat/session-lock.ts)`
  - Fixtures: `session-lock.test.ts temp lock dir; injected identity reader`
- **integration** — Regression for ISSUE-056392991699e275: the detached-chat observer finalizes a crashed turn whose owner pid is held by an unrelated live process (dead CLI with start ticks, checkpoint on an older turn, no turn-end marker), and does NOT finalize when the owner identity still matches. Plus the legacy fallback: a record without ownerHostStartedAt finalizes only after the grace period once the CLI is departed.
  - Subjects: `createChatPanelHost observer pass (vscode-plugin/src/chat/chat-panel.ts) with createSessionOutput and a real provider adapter resume`
  - Fixtures: `Temp session-output root with a turn segment lacking a turn-end`, `In-memory chat session store seeded with liveTurn {ownerHostPid: <alive pid, different identity>, pid: <dead>, startedAt}`, `observerTimerMs/observerTickBudgetMs shortened as in existing observer tests`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `chat-panel observer: finalizes a detached turn whose owner pid is held by a different live identity (status done, liveTurn cleared, checkpoint advanced)`, `chat-panel observer: leaves a detached turn alone while its owner identity still matches` |
| `ac2` | `turn-lifecycle: follow takes over a turn whose owner pid now carries a different identity`, `turn-lifecycle: follow still skips a turn whose owner identity matches a live window` |
| `ac3` | `session-lock: a host-only lock (cliPid null) whose hostPid now carries a different identity is replaced as stale`, `session-lock: a legacy lock without hostStartedAt keeps the bare-probe behaviour and parses` |
| `ac4` | `chat-panel observer: a legacy liveTurn (no ownerHostStartedAt) with a verifiably dead CLI is finalized only after the grace period, not before` |
| `ac5` | `processAliveCheck: calls without an identity argument behave exactly as before (CLI start-tick path and bare path)`, `processAliveCheck: an identity reader that throws yields alive` |

## 7. Migration

**State before:** Per the s1 bundles: LiveTurn and LockFileRecord identify the owning window by a bare pid (ownerHostPid / hostPid). The owner-liveness gates (observer skip at vscode-plugin/src/chat/chat-panel.ts:864, follow refusal at vscode-plugin/src/chat/turn-lifecycle.ts:607, host-only lock holder check at vscode-plugin/src/chat/session-lock.ts:431) probe it with process.kill(pid, 0), so a reused pid or thread id makes a dead window look alive indefinitely. Existing heads and lock files on disk carry no owner identity.

**State after:** New windows write ownerHostStartedAt (LiveTurn) and hostStartedAt (LockFileRecord) next to the pid. Gates decide owner liveness by identity when the token is present; records without a token use the bare probe, plus the observer's bounded legacy fallback (CLI verifiably departed + idle beyond two observer intervals). No on-disk rewrite: legacy records age out naturally as turns end, and stuck legacy records are recovered by the fallback.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the optional identity fields to the LiveTurn and LockFileRecord types and make parseRecord accept their presence or absence. — ↩ rollbackable
2. Capture this window's identity once at activation and thread it through the dependency bags that already carry hostPid; write it wherever ownerHostPid/hostPid is written and drop it wherever ownership is cleared (ownerHostPid 0). — ↩ rollbackable
3. Switch the three owner-liveness gates to the identity-aware check, keeping the bare probe for records without a token. — ↩ rollbackable
4. Enable the observer's legacy fallback for token-less records (CLI verifiably departed and idle past the grace period). — ↩ rollbackable
5. Ship in a plugin release; no data backfill. Rolling back the plugin leaves records with an extra ignored field, which the previous version tolerates. — ↩ rollbackable

**Backward compat:** Additive only. Pre-fix windows ignore the new optional fields (JSON readers keep unknown properties untouched, and parseRecord only requires a numeric hostPid). New windows treat token-less records as legacy. processAliveCheck keeps its existing two-argument behaviour, so the chat queue worker is unaffected. No IPC method names or payloads change.

## 8. Alternatives considered

### 8.1 a1: Boot-qualified owner identity beside the owner pid — **CHOSEN**

Persist an owner-host identity token (boot-qualified start marker) next to ownerHostPid and hostPid, and decide owner liveness by identity, with a bounded fallback for legacy records.

Add an optional owner-host identity field to LiveTurn (alongside ownerHostPid) and to LockFileRecord (alongside hostPid), holding the boot-qualified start marker the backend's src/shared/daemon-process.ts readProcessIdentity already produces ('linux:<boot_id>:<ticks>' / 'darwin:<lstart>'). The extension host captures its own token once at activation and passes it with hostPid wherever hostPid is passed today. One plugin-side predicate answers 'has this owner host departed?' from (pid, token): gone, or present with a different token, means departed; same token means alive; unverifiable keeps today's conservative 'alive'. All four owner-liveness gates use it (observer skip, follow refusal, Stop's re-follow via follow, chat-lock host-only holder check). A record with no token (written before the fix, or on a platform with no identity) keeps the bare probe, except that the observer may finalize it when the turn's CLI is verifiably departed and the record has been idle past a grace window, so a legacy dead owner cannot block forever.

### 8.2 a2: CLI departure overrides owner liveness (no new data)

Keep the data model; when the turn's CLI is verifiably departed, ignore ownerHostPid liveness in the observer and follow gates.

No persisted-shape change. In the observer skip gate and the follow refusal, consult the CLI identity first: if liveTurn.pid with liveTurn.startedAt is verifiably departed, the owner host's liveness is not consulted and the turn may be finalized/followed. The chat-lock host-only check (cliPid null) is left as is because the lock is replaced by a stale check elsewhere.

**Rejected because:** Scored partial on the core constraint (window-died-CLI-alive and chat-lock host-only cases stay broken) and partial on live-owner safety (a live owner whose CLI just exited can be raced).

### 8.3 a3: Per-window owner heartbeat lease

Replace pid-based ownership with a random per-window host id plus a heartbeat file the owner refreshes; a stale heartbeat means the owner departed.

Each extension host generates a random host id at activation and periodically touches a heartbeat file under ~/.insrc/chat-hosts/<hostId>. LiveTurn and LockFileRecord carry ownerHostId; every owner gate reads the heartbeat age instead of probing a pid.

**Rejected because:** Violates live-owner safety under sleep/suspend (stale heartbeat makes a live window look dead), partial on legacy recovery, and L cost for a new subsystem.

## 9. References

- **[[c1]]** `code` `vscode-plugin/src/chat` — "insrc_analyze_step how-does-it-work bundle: detached-turn recovery; liveTurn written by turn-lifecycle, read by chat-panel (observer, Stop, recoverCli), merged by session-store"
- **[[c2]]** `code` `vscode-plugin/src/chat/turn-lifecycle.ts:606-607` — "// ownerHostPid 0 = orphaned by a detach: no window owns it, so any (re)loaded window may follow."
- **[[c3]]** `code` `vscode-plugin/src/chat/session-lock.ts:371-390` — "if (typeof r.hostPid !== 'number') return undefined;"
- **[[c4]]** `code` `vscode-plugin/src/chat/chat-queue-setup.ts:81-83` — "return (pid, startedAt) => !processDeparted(observeProcess(pid, isAlive, startTimeOf), startedAt);"
- **[[c5]]** `code` `src/shared/daemon-process.ts` — "return { pid, startedAt: `linux:${boot}:${first.startedAt}`, commandLine };"
- **[[c6]]** `code` `vscode-plugin/src/chat/chat-panel.ts:864` — "if (deps.isAlive !== undefined && live.ownerHostPid !== 0 && deps.isAlive(live.ownerHostPid)) continue; // another live window owns it"
- **[[c7]]** `code` `vscode-plugin/src/chat/turn-lifecycle.ts:619` — "s.liveTurn = { ...live, ownerHostPid: deps.hostPid };"
- **[[c8]]** `code` `vscode-plugin/src/chat/session-lock.ts:430-431` — "rec.cliPid !== null ? isAlive(rec.cliPid) && sameProcess(rec) : isAlive(rec.hostPid);"
- **[[c9]]** `prior-artifact` `ISSUE-056392991699e275`

## 10. Open questions

- [Resolve before plan; from s8 dm2/mg2 partial] Mixed-version token binding: a pre-fix window that follows a turn rewrites liveTurn by spreading the old object and replacing only ownerHostPid (vscode-plugin/src/chat/turn-lifecycle.ts:619), leaving the previous owner's ownerHostStartedAt beside its own pid, so a fixed window would judge that live old window departed. Recommendation: bind the identity token to its pid (store one value embedding the pid, e.g. '<pid>@<startedAt>', or verify the token's pid equals ownerHostPid) and treat any token whose pid differs from ownerHostPid as absent (legacy rule). Add a proving test: a liveTurn whose token names a different pid than ownerHostPid is evaluated by the legacy rule, never as departed.
- [From s8 ts1 partial] The standalone Story carries no acceptance criteria; ac1-ac5 in the test strategy are derived from the approved ISSUE fix intent: ac1 observer finalizes a detached turn whose owner pid now carries a different identity, and leaves it while the identity matches; ac2 follow (and so Stop's re-follow) takes over from a departed owner identity and still skips a matching one; ac3 the chat lock's host-only holder check uses identity, legacy locks keep the bare probe; ac4 legacy token-less records finalize only after the grace period once the CLI is verifiably departed; ac5 processAliveCheck without an identity argument is unchanged and an unreadable identity yields alive. Confirm these as the Story's acceptance criteria.

## Resolved questions

- `q555d27ca` — [Resolve before plan; from s8 dm2/mg2 partial] Mixed-version token binding: a pre-fix window that follows a turn rewrites liveTurn by spreading the old object and replacing only ownerHostPid (vscode-plugin/src/chat/turn-lifecycle.ts:619), leaving the previous owner's ownerHostStartedAt beside its own pid, so a fixed window would judge that live old window departed. Recommendation: bind the identity token to its pid (store one value embedding the pid, e.g. '<pid>@<startedAt>', or verify the token's pid equals ownerHostPid) and treat any token whose pid differs from ownerHostPid as absent (legacy rule). Add a proving test: a liveTurn whose token names a different pid than ownerHostPid is evaluated by the legacy rule, never as departed.
  - **resolved**: Bind the owner identity to its pid: store one value embedding the pid ('<pid>@<startedAt>') in LiveTurn.ownerHostStartedAt and LockFileRecord.hostStartedAt; a gate uses the identity only when its embedded pid equals ownerHostPid / hostPid, otherwise the record is treated as legacy (bare probe plus the observer's bounded fallback). Add proving test ac6: a liveTurn whose identity names a different pid than ownerHostPid is evaluated by the legacy rule, never as departed. — User chose the recommended option: prevents a pre-fix window that follows a turn (spreading liveTurn, turn-lifecycle.ts:619) from leaving a stale identity that makes fixed windows misjudge a live owner as departed. _(2026-12-11T15:36:16.987Z)_
- `qca20a209` — [From s8 ts1 partial] The standalone Story carries no acceptance criteria; ac1-ac5 in the test strategy are derived from the approved ISSUE fix intent: ac1 observer finalizes a detached turn whose owner pid now carries a different identity, and leaves it while the identity matches; ac2 follow (and so Stop's re-follow) takes over from a departed owner identity and still skips a matching one; ac3 the chat lock's host-only holder check uses identity, legacy locks keep the bare probe; ac4 legacy token-less records finalize only after the grace period once the CLI is verifiably departed; ac5 processAliveCheck without an identity argument is unchanged and an unreadable identity yields alive. Confirm these as the Story's acceptance criteria.
  - **resolved**: Confirm ac1–ac5 — User accepted ac1-ac5 as derived from the approved ISSUE fix intent; ac6 (pid-bound identity) added by the resolution of q555d27ca. _(2026-12-11T15:36:38.953Z)_

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat` — "insrc_analyze_step how-does-it-work bundle: detached-turn recovery; liveTurn written by turn-lifecycle, read by chat-panel (observer, Stop, recoverCli), merged by session-store"
- **[[c2]]** `code` `vscode-plugin/src/chat/turn-lifecycle.ts:606-607` — "// ownerHostPid 0 = orphaned by a detach: no window owns it, so any (re)loaded window may follow."
- **[[c3]]** `code` `vscode-plugin/src/chat/session-lock.ts:371-390` — "if (typeof r.hostPid !== 'number') return undefined;"
- **[[c4]]** `code` `vscode-plugin/src/chat/chat-queue-setup.ts:81-83` — "return (pid, startedAt) => !processDeparted(observeProcess(pid, isAlive, startTimeOf), startedAt);"
- **[[c5]]** `code` `src/shared/daemon-process.ts` — "return { pid, startedAt: `linux:${boot}:${first.startedAt}`, commandLine };"
- **[[c6]]** `code` `vscode-plugin/src/chat/chat-panel.ts:864` — "if (deps.isAlive !== undefined && live.ownerHostPid !== 0 && deps.isAlive(live.ownerHostPid)) continue; // another live window owns it"
- **[[c7]]** `code` `vscode-plugin/src/chat/turn-lifecycle.ts:619` — "s.liveTurn = { ...live, ownerHostPid: deps.hostPid };"
- **[[c8]]** `code` `vscode-plugin/src/chat/session-lock.ts:430-431` — "rec.cliPid !== null ? isAlive(rec.cliPid) && sameProcess(rec) : isAlive(rec.hostPid);"
- **[[c9]]** `prior-artifact` `ISSUE-056392991699e275`
