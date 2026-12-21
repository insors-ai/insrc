<!-- insrc:artifact LLD-99660481453d1482-s1 -->

# LLD: STORY-99660481453d1482-s1 — Redesigned LLD for approved bugfix ISSUE-056392991699e275 (supersedes LLD-ef5bf06eac921582-s1, whose self-review found gaps): recover chat turns whose owning window pid was reused after a crash. Owner-host identity for liveTurn and chat lock read by a chat-side reader that needs only boot-qualified start ticks (no cmdline, so kernel-thread pid reuse reads departed) and a time-zone-independent macOS marker.

## Summary

**Epic:** `redesigned-lld-approved-bugfix-issue-056392991699e275`
**HLD base run:** `wf-1797053813098-cf3s5d`
**HLD effective hash:** `99660481453d...`

A VS Code window that crashes can leave a chat turn marked as owned by its old process id; when that id is later reused by any other process, thread or kernel thread, the turn must be recognised as orphaned and recovered. This Story records each owning window's boot-qualified start marker beside its pid on the turn and the chat lock, and reads markers with a chat-side reader that needs only the process start ticks and boot id on Linux (no command line, so kernel threads are covered) and a UTC start time on macOS (unaffected by time-zone changes). The detached observer, the follow-on-reload gate, Stop and the lock all decide by that marker; records without one keep the legacy pid probe with a bounded idle fallback.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [References](#8-references)
9. [Open questions](#9-open-questions)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal

### 2.1 `defaultIdentityOf`

```typescript
function defaultIdentityOf(pid: number, deps?: { readonly platform?: NodeJS.Platform; readonly readFile?: (path: string) => string; readonly runPs?: (pid: number) => string; readonly probe?: (pid: number) => 'present' | 'absent' | 'unknown' }): string | undefined
```

**Parameters:**
- `pid: number` — The owner window's process id to read the start marker of
- `deps: object` _(optional)_ — Test seams: platform, sync file reader, ps runner (darwin, run with TZ=UTC and LC_ALL=C), and a kill(0) presence probe

**Returns:** `string | undefined` — The boot-qualified start marker 'linux:<boot_id>:<ticks>' or 'darwin-utc:<lstart in UTC>'; undefined only when the pid is positively absent or a zombie

**Errors:**
- `Error` when pid is not a positive safe integer
- `Error` when Linux: /proc/<pid>/stat unreadable for a reason other than ENOENT, unparsable, boot_id empty/unreadable, or the start ticks changed between the two stat reads
- `Error` when darwin: ps output unparsable while the presence probe does not report absent
- `Error` when any other platform (identity unsupported)

**Preconditions:**
- Chat-side only: never used to authorise a signal; the daemon's readProcessIdentity in src/shared/daemon-process.ts is not changed or called

**Postconditions:**
- Linux: never reads /proc/<pid>/cmdline, so a kernel thread or a thread id yields a marker (its own start ticks) instead of throwing
- Linux marker format is byte-identical to the one the superseded build recorded, so existing records stay valid
- darwin marker carries the distinct 'darwin-utc:' prefix and is independent of the system time zone

### 2.2 `parseOwnerIdentity`

```typescript
function parseOwnerIdentity(value: string | null | undefined): { readonly pid: number; readonly startedAt: string } | undefined
```

**Parameters:**
- `value: string | null | undefined` — A recorded owner identity '<pid>@<startedAt>'

**Returns:** `{ pid, startedAt } | undefined` — The bound pid and start marker; undefined for a missing or malformed value, or a start marker whose kind this reader never produces (anything other than 'linux:<boot>:<ticks>' or 'darwin-utc:<...>', e.g. a 'darwin:' local-time marker from the superseded build)

**Postconditions:**
- An unusable identity makes every consumer take the legacy path (bare probe, observer idle fallback), never the identity path

### 2.3 `captureOwnerIdentity`

```typescript
function captureOwnerIdentity(pid: number, warn: (message: string) => void, identityOf?: (pid: number) => string | undefined): string | undefined
```

**Parameters:**
- `pid: number` — This window's pid (process.pid)
- `warn: (message: string) => void` — Logs one warning when the identity cannot be read
- `identityOf: (pid: number) => string | undefined` _(optional)_ — Reader; defaults to defaultIdentityOf

**Returns:** `string | undefined` — '<pid>@<marker>', or undefined (with one warning) when unreadable

**Postconditions:**
- Unchanged contract; now backed by the chat-side reader

### 2.4 `processAliveCheck`

```typescript
function processAliveCheck(isAlive: (pid: number) => boolean, startTimeOf: (pid: number) => number | undefined, identityOf?: (pid: number) => string | undefined): (pid: number, startedAt?: number, identity?: string) => boolean
```

**Parameters:**
- `isAlive: (pid: number) => boolean` — Bare presence probe
- `startTimeOf: (pid: number) => number | undefined` — CLI start-tick reader
- `identityOf: (pid: number) => string | undefined` _(optional)_ — Owner marker reader (defaultIdentityOf in production)

**Returns:** `(pid, startedAt?, identity?) => boolean` — With a usable identity bound to the same pid: alive iff the current marker equals the recorded one; departed when absent or different; alive when the read throws. Otherwise exactly the previous behaviour

**Postconditions:**
- Usability of the identity is decided by parseOwnerIdentity, so a superseded 'darwin:' marker takes the legacy path

### 2.5 `ownerStillLive`

```typescript
const ownerStillLive: (isAlive: (pid: number, startedAt?: number, identity?: string) => boolean, s: ChatSession, live: LiveTurn) => boolean
```

**Parameters:**
- `isAlive: identity-aware liveness` — processAliveCheck result
- `s: ChatSession` — For lastActivityAt (idle fallback)
- `live: LiveTurn` — The detached turn

**Returns:** `boolean` — Retained from the built design: identity path when usable; else bare probe, released once the CLI is verifiably gone and the chat idle for 2 x observerTimerMs

**Postconditions:**
- Unchanged

### 2.6 `withOwner`

```typescript
function withOwner(live: LiveTurn, hostPid: number, hostStartedAt: string | undefined): LiveTurn
```

**Parameters:**
- `live: LiveTurn` — Turn being claimed
- `hostPid: number` — Claiming window pid
- `hostStartedAt: string | undefined` — Claiming window identity

**Returns:** `LiveTurn` — Retained: owner set, stale identity dropped

**Postconditions:**
- Unchanged

## 3. Data model changes

### 3.1 `LiveTurn` — field-add

Retained from the built design: optional ownerHostStartedAt '<pid>@<marker>' written and cleared with ownerHostPid. Marker kinds accepted: 'linux:<boot_id>:<ticks>', 'darwin-utc:<lstart UTC>'. A 'darwin:' marker written by the superseded build is treated as absent.

```
+ ownerHostStartedAt?: string | undefined
```

**Call sites:**
- `vscode-plugin/src/chat/session-store.ts:313`
- `vscode-plugin/src/chat/turn-lifecycle.ts:225-233`
- `vscode-plugin/src/chat/turn-lifecycle.ts:627`
- `vscode-plugin/src/chat/chat-panel.ts:863-886`

### 3.2 `LockFileRecord` — field-add

Retained: optional hostStartedAt '<pid>@<marker>' (null on legacy locks); holderAlive judges a host-only holder by it. Same accepted marker kinds as LiveTurn.

```
+ hostStartedAt?: string | null | undefined
```

**Call sites:**
- `vscode-plugin/src/chat/session-lock.ts:440`

### 3.3 `owner start marker` — invariant-change

The marker is now produced by the chat-side defaultIdentityOf instead of readProcessIdentity: Linux keeps the same format but no longer requires a command line; darwin changes from 'darwin:<local lstart>' to 'darwin-utc:<UTC lstart>'.

**Call sites:**
- `vscode-plugin/src/chat/chat-queue-setup.ts:81-83`
- `vscode-plugin/src/extension.ts:1020-1021`

## 4. Error paths

**Error cases**

- **Linux /proc/<pid>/stat cannot be read for a reason other than ENOENT (EACCES under a hidepid mount, EIO)** (recoverable)
  - Detection: defaultIdentityOf's readFile throws an errno other than ENOENT
  - Response: defaultIdentityOf rethrows; processAliveCheck catches and answers alive; captureOwnerIdentity warns once and records no identity
  - User impact: Never steals from a possibly live window; a crashed owner may stay blocked until the legacy fallback (observer) applies
- **Linux boot_id unreadable or empty** (recoverable)
  - Detection: readFile of /proc/sys/kernel/random/boot_id throws or returns blank
  - Response: throw (unverifiable) -> alive / no identity captured
  - User impact: Same as above
- **pid exits or is replaced between the two stat reads** (recoverable)
  - Detection: second stat read gives ENOENT (-> absent, undefined) or different ticks
  - Response: ENOENT -> undefined (departed); different ticks -> throw (unverifiable, alive this pass, re-read next pass)
  - User impact: At most one observer interval of delay
- **darwin ps fails or prints nothing** (recoverable)
  - Detection: runPs throws or its output does not match the lstart/stat pattern
  - Response: probe(pid) absent -> undefined; otherwise throw (alive)
  - User impact: No false departure on macOS
- **Unsupported platform (Windows) at activation** (recoverable)
  - Detection: platform is neither linux nor darwin
  - Response: defaultIdentityOf throws; captureOwnerIdentity warns once; records stay legacy
  - User impact: Behaviour as before the fix on that platform

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Owner pid now held by a kernel thread (empty /proc/<pid>/cmdline) | Marker is 'linux:<boot>:<kthread ticks>' != recorded -> departed; observer, follow gate, Stop and lock all release |
| Owner pid now a thread id of another process | /proc/<tid>/stat gives the thread's own start ticks -> departed |
| Owner pid now a zombie | undefined -> departed |
| Recorded marker from a previous boot ('linux:<old boot>:<ticks>') | Current boot id differs -> departed even if ticks coincide |
| Recorded 'darwin:<local lstart>' marker from the superseded build | parseOwnerIdentity returns undefined -> legacy path (bare probe + observer idle fallback) |
| System time zone changes while windows run (macOS) | 'darwin-utc:' marker unchanged -> live windows stay alive |
| Identity bound to a different pid than ownerHostPid | Ignored (legacy path), as in the built design (ac6) |
| Process command name contains ')' or spaces | Stat parsed from the last ')' (linuxProcessStart), ticks correct |

**Invariants to preserve**

- The daemon's readProcessIdentity and its kill-safe semantics (cmdline required, unverifiable throws) are unchanged; the chat-side reader never authorises a signal [[c2]]
- An unverifiable identity read is treated as alive: the chat never takes over from a window that might be live [[c1]]
- Liveness calls without an identity behave exactly as before (CLI start-tick path, bare probe) [[c1]]
- Linux owner identities already recorded by the current build ('<pid>@linux:<boot>:<ticks>') remain valid and compare equal for the same live window [[c3]]
- Every owner write goes through withOwner/orphaned and keeps no previous owner's identity [[c3]]

## 5. Test strategy

**Test framework:** `node:test via npx tsx --test (vscode-plugin/src/chat/__tests__/*.test.ts)`

**Test levels**

- **unit** — The chat-side marker reader with injected platform, file reader, ps runner and probe
  - Subjects: `defaultIdentityOf linux: stat ticks + boot id, no cmdline read; kernel-thread stat (empty cmdline) yields a marker`, `defaultIdentityOf linux: ENOENT -> undefined, zombie -> undefined, EACCES/blank boot_id/tick change -> throws`, `defaultIdentityOf darwin: ps invoked with TZ=UTC and LC_ALL=C, marker 'darwin-utc:<lstart>', absent -> undefined, unparsable+present -> throws`, `defaultIdentityOf: other platform throws`, `parseOwnerIdentity accepts linux:/darwin-utc: markers and rejects a 'darwin:' marker`, `processAliveCheck with a real-shaped kernel-thread reader: recorded identity departs`
  - Fixtures: `fake /proc stat lines (incl. kworker with ')' handling)`, `fake ps output lines`
- **unit** — Retained gate behaviour (already built) stays green with the new reader
  - Subjects: `processAliveCheck identity and legacy paths`, `turn-lifecycle follow gate`, `session-lock holderAlive`, `chat-panel observer, legacy fallback and Stop crash tests`, `extension wiring passes the identity-aware isAlive and hostStartedAt`
- **live** — On this Linux host, the production reader against a real kernel thread and this process
  - Subjects: `defaultIdentityOf(process.pid) equals 'linux:<boot_id>:<stat field 22>'`, `defaultIdentityOf(<a kworker pid>) returns a marker (does not throw)`
- **smoke** — Installed extension records the identity in a live chat
  - Subjects: `plugin build + typecheck passes and a live chat turn and lock carry '<extension host pid>@linux:<boot_id>:<ticks>'`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `chat-panel observer: finalizes a detached turn whose owner pid is held by a different live identity (status done, liveTurn cleared, checkpoint advanced)`, `chat-panel observer: leaves a detached turn alone while its owner identity still matches` |
| `ac2` | `turn-lifecycle: follow takes over a turn whose owner pid now carries a different identity`, `turn-lifecycle: follow still skips a turn whose owner identity matches a live window` |
| `ac3` | `session-lock: a host-only lock (cliPid null) whose hostPid now carries a different identity is replaced as stale`, `session-lock: a legacy lock without hostStartedAt keeps the bare-probe behaviour and parses` |
| `ac4` | `chat-panel observer: a legacy liveTurn (no ownerHostStartedAt) with a verifiably dead CLI is finalized only after the grace period, not before` |
| `ac5` | `processAliveCheck: calls without an identity argument behave exactly as before (CLI start-tick path and bare path)`, `processAliveCheck: an identity reader that throws yields alive` |
| `ac6` | `processAliveCheck: an identity bound to a different pid is ignored (legacy path) (ac6)` |
| `ac7` | `owner marker reader: a kernel thread (empty cmdline) yields its own start marker, so a recorded owner identity on that pid reads departed`, `owner marker reader live: a real kernel thread pid yields a marker on this host` |
| `ac8` | `owner marker reader: darwin runs ps with TZ=UTC and LC_ALL=C and returns 'darwin-utc:<lstart>'`, `owner identity: parse accepts linux: and darwin-utc: markers and rejects a superseded 'darwin:' marker` |

## 6. Migration

**State before:** On v2 (superseded build of LLD-ef5bf06eac921582-s1): owner identities are recorded on LiveTurn and chat locks and read through defaultIdentityOf -> readProcessIdentity (vscode-plugin/src/chat/chat-queue-setup.ts:81-83, src/shared/daemon-process.ts:37-69). Linux markers 'linux:<boot>:<ticks>'; the read throws for kernel threads (empty cmdline), so such a reused pid reads alive. darwin markers 'darwin:<local lstart>' change with the time zone.

**State after:** defaultIdentityOf is a chat-side reader: Linux 'linux:<boot>:<ticks>' from stat + boot_id only (no cmdline); darwin 'darwin-utc:<UTC lstart>'. parseOwnerIdentity accepts only those two marker kinds. All gates, fields, the legacy fallback and the activation wiring are unchanged.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Replace defaultIdentityOf's body with the chat-side reader (injectable deps); stop calling readProcessIdentity from the chat — ↩ rollbackable
2. Restrict parseOwnerIdentity to 'linux:' and 'darwin-utc:' markers so records carrying a superseded 'darwin:' marker take the legacy path — ↩ rollbackable
3. No data rewrite: Linux records already on disk compare equal; darwin records are rewritten naturally the next time a window takes or follows the turn or lock — ↩ rollbackable

**Backward compat:** Internal plugin surface only. Linux records written by the superseded build remain valid (identical format). darwin 'darwin:' records degrade to the legacy path (bare probe + observer idle fallback), the same behaviour as records written before the fix. Older plugin versions reading new records ignore the optional field as before.

## 7. Alternatives considered

### 7.1 a1: Chat-side owner-start reader — **CHOSEN**

A new chat-only reader readOwnerStart(pid) replaces defaultIdentityOf: Linux = boot id + stat start ticks (no cmdline), darwin = ps lstart under TZ=UTC with a distinct 'darwin-utc:' prefix; everything else of the built design stays.

Add readOwnerStart(pid, deps?) in vscode-plugin/src/chat/chat-queue-setup.ts with injectable file and ps readers. Linux: read /proc/<pid>/stat (ENOENT -> undefined = absent), parse field 22 and state via the existing linuxProcessStart; zombie/dead -> undefined; read boot_id (empty/unreadable -> throw); re-read stat and require equal ticks (else throw); return 'linux:<boot>:<ticks>'. darwin: ps -o lstart=,stat= with env TZ=UTC, LC_ALL=C; ESRCH -> undefined; zombie -> undefined; parse failure -> throw; return 'darwin-utc:<lstart>'. Other platforms throw. defaultIdentityOf delegates to it. processAliveCheck additionally treats a recorded identity whose marker prefix the reader cannot produce (e.g. a 'darwin:' record from the superseded build) as no identity, i.e. the legacy path. LiveTurn/lock fields, gates, legacy fallback and activation wiring are unchanged.

### 7.2 a2: Relax the shared readProcessIdentity

Make readProcessIdentity accept an empty cmdline and run ps under TZ=UTC, keeping defaultIdentityOf as is.

Change src/shared/daemon-process.ts so an empty cmdline is returned as '' instead of throwing, and set TZ=UTC for the darwin ps call. The chat keeps calling readProcessIdentity via defaultIdentityOf.

**Rejected because:** Fixes the chat but violates scope and breaks persisted daemon identities.

### 7.3 a3: Treat unverifiable owners as departed after a grace period

Keep readProcessIdentity; when the identity read throws for an identity-bound owner, apply the legacy idle-grace fallback instead of 'alive'.

In processAliveCheck/ownerStillLive, an identity read that throws no longer returns alive outright; the observer applies the CLI-gone + 2x observer interval idle rule used for legacy records.

**Rejected because:** Partial fix and weakens the no-steal rule.

## 8. References

- **[[c1]]** `analyze-bundle` `s1 symbol.locate: processAliveCheck treats a throwing identity reader as alive; readProcessIdentity throws for an empty cmdline (kernel thread), verified live on kworker pid 4`
- **[[c2]]** `analyze-bundle` `s1 usage.example: readProcessIdentity callers outside the chat (release bootstrap, source control, CLI lifecycle, managed-temp, daemon guards)`
- **[[c3]]** `analyze-bundle` `s1 usage.example: chat owner-liveness consumers already built under LLD-ef5bf06eac921582-s1`
- **[[c4]]** `code` `src/shared/daemon-process.ts`
- **[[c5]]** `code` `vscode-plugin/src/chat/chat-queue-setup.ts`
- **[[c6]]** `prior-artifact` `LLD-ef5bf06eac921582-s1`

## 9. Open questions

- alt1 (partial): alternative a1's text names the reader 'readOwnerStart', while the contract reshapes the existing defaultIdentityOf instead of adding a new name. Confirm the contract (defaultIdentityOf with injectable deps) is authoritative.

## Resolved questions

- `qe8c93eb4` — alt1 (partial): alternative a1's text names the reader 'readOwnerStart', while the contract reshapes the existing defaultIdentityOf instead of adding a new name. Confirm the contract (defaultIdentityOf with injectable deps) is authoritative.
  - **resolved**: Contract is authoritative — User approved the LLD after being told the recommendation (keep defaultIdentityOf, per the contract) would be applied. _(2026-12-12T05:43:07.331Z)_

## Citations

- **[[c1]]** `analyze-bundle` `s1 symbol.locate: processAliveCheck treats a throwing identity reader as alive; readProcessIdentity throws for an empty cmdline (kernel thread), verified live on kworker pid 4`
- **[[c2]]** `analyze-bundle` `s1 usage.example: readProcessIdentity callers outside the chat (release bootstrap, source control, CLI lifecycle, managed-temp, daemon guards)`
- **[[c3]]** `analyze-bundle` `s1 usage.example: chat owner-liveness consumers already built under LLD-ef5bf06eac921582-s1`
- **[[c4]]** `code` `src/shared/daemon-process.ts`
- **[[c5]]** `code` `vscode-plugin/src/chat/chat-queue-setup.ts`
- **[[c6]]** `prior-artifact` `LLD-ef5bf06eac921582-s1`
