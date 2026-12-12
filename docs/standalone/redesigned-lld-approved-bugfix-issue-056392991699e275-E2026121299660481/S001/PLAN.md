<!-- insrc:artifact PLAN-99660481453d1482-s1 -->

# Plan: STORY-99660481453d1482-s1

## Summary

**Epic:** `redesigned-lld-approved-bugfix-issue-056392991699e275`
**LLD run:** `wf-1797053813098-cf3s5d`
**LLD effective hash:** `99660481453d...`

Building this Story is a small change to one chat module: the owner-identity reader the chat already uses is reimplemented on the chat side so it needs only the process start ticks and boot id on Linux and a UTC start time on macOS, and the identity parser accepts only the marker kinds that reader produces. Everything else of the owner-identity recovery (turn and lock fields, the four gates, the legacy fallback, activation wiring) is already on v2 and is re-validated, ending with a live chat check of the installed extension.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Chat-side owner marker reader in defaultIdentityOf | S | — | — | unit: owner marker reader: linux reads only stat and boot_id; a kernel thread (empty cmdline) yields its own start marker; unit: owner marker reader: linux ENOENT and zombie yield undefined; EACCES, blank boot_id and a tick change between reads throw; unit: owner marker reader: darwin runs ps with TZ=UTC and LC_ALL=C and returns 'darwin-utc:<lstart>'; absent yields undefined; unparsable while present throws; unit: owner marker reader: other platforms and invalid pids throw; live: owner marker reader live: this process and a real kernel thread pid yield linux markers on this host | [[c1]] [[c3]] [[c6]] |
| 2 | **`t2`** Accept only reader-produced marker kinds in parseOwnerIdentity | S | — | `t1` | unit: owner identity: parse accepts linux: and darwin-utc: markers and rejects a superseded 'darwin:' marker; unit: processAliveCheck: an identity whose marker kind is rejected behaves as no identity; unit: owner marker reader: a kernel thread (empty cmdline) yields its own start marker, so a recorded owner identity on that pid reads departed | [[c2]] [[c4]] |
| 3 | **`t3`** Re-validate the retained owner-identity behaviour and activation | S | — | `t1`, `t2` | unit: retained ac1: the observer finalizes a turn whose owner identity departed and leaves a matching owner alone; unit: retained ac2: the follow gate takes over a departed owner and skips a matching one; unit: retained ac3: a host-only lock with a departed identity is replaced; a legacy lock keeps the bare probe; unit: retained ac4: a legacy liveTurn is finalized only after the grace period; unit: retained ac5/ac6: processAliveCheck legacy calls unchanged, throwing reader alive, identity bound to another pid ignored; unit: retained Stop: a detached turn with a departed owner identity and dead CLI ends without the 'Could not confirm' loop; unit: retained wiring: hostStartedAt is passed wherever hostPid: process.pid is passed, with the identity-aware isAlive; smoke: plugin build + typecheck passes and a live chat turn and lock carry '<extension host pid>@linux:<boot_id>:<ticks>' | [[c4]] [[c5]] |

### 1.1 TASK-99660481453d1482-s1-t1 — Chat-side owner marker reader in defaultIdentityOf

Replace defaultIdentityOf in vscode-plugin/src/chat/chat-queue-setup.ts with the chat-side reader taking optional deps (platform, readFile, runPs, probe). Linux: stat (ENOENT -> undefined), linuxProcessStart ticks and zombie, boot_id (blank/unreadable -> throw), second stat read must match (else throw), no cmdline; returns 'linux:<boot>:<ticks>'. darwin: ps -o lstart=,stat= with TZ=UTC and LC_ALL=C; zombie -> undefined; parse failure -> probe absent ? undefined : throw; returns 'darwin-utc:<lstart>'. Other platforms and invalid pids throw. The chat no longer imports readProcessIdentity. darwin is proven by injected fixtures only (no macOS host).

**Acceptance checks:**
- A kernel-thread stat (empty cmdline) yields 'linux:<boot>:<its ticks>' and never reads /proc/<pid>/cmdline
- ENOENT and zombie yield undefined; EACCES, blank boot_id and a tick change between reads throw
- darwin runs ps with TZ=UTC and LC_ALL=C and returns 'darwin-utc:<lstart>'; absent -> undefined; unparsable while present -> throws
- Other platforms throw; captureOwnerIdentity and processAliveCheck keep their contracts with the new default reader
- On this Linux host defaultIdentityOf(process.pid) equals 'linux:<boot_id>:<stat field 22>', and a kernel thread found at run time by an empty /proc/<pid>/cmdline yields a marker

### 1.2 TASK-99660481453d1482-s1-t2 — Accept only reader-produced marker kinds in parseOwnerIdentity

parseOwnerIdentity returns undefined unless the start marker is 'linux:<boot>:<digits>' or 'darwin-utc:<non-empty>', so a superseded 'darwin:' identity takes the legacy path in processAliveCheck, ownerStillLive and holderAlive. Update the existing chat-queue-setup test that parsed a 'darwin:' marker.

**Acceptance checks:**
- parse accepts 'linux:' and 'darwin-utc:' markers and rejects 'darwin:' and other kinds
- A recorded identity with a rejected marker behaves exactly as no identity (bare probe) in processAliveCheck
- With the production-shaped reader, a recorded owner identity on a pid now held by a kernel thread reads departed

### 1.3 TASK-99660481453d1482-s1-t3 — Re-validate the retained owner-identity behaviour and activation

No new production code: re-run the retained ac1-ac6 tests (observer, follow gate, Stop, lock, legacy fallback, pid-bound identity) against the new reader, typecheck root and plugin, rebuild and package the extension, and confirm in a live VS Code chat (user-installed package; reported smoke with head.json and lock evidence) that the turn and lock carry '<extension host pid>@linux:<boot_id>:<ticks>'.

**Acceptance checks:**
- ac1-ac6 proving tests pass unchanged
- Root and plugin typecheck clean; the extension packages
- A live chat turn and its lock carry the extension host's identity in the linux: format (reported with evidence paths)

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| defaultIdentityOf linux: stat ticks + boot id, no cmdline read; kernel-thread stat (empty cmdline) yields a marker | `t1` |
| defaultIdentityOf linux: ENOENT -> undefined, zombie -> undefined, EACCES/blank boot_id/tick change -> throws | `t1` |
| defaultIdentityOf darwin: ps invoked with TZ=UTC and LC_ALL=C, marker 'darwin-utc:<lstart>', absent -> undefined, unparsable+present -> throws | `t1` |
| defaultIdentityOf: other platform throws | `t1` |
| parseOwnerIdentity accepts linux:/darwin-utc: markers and rejects a 'darwin:' marker | `t2` |
| processAliveCheck with a real-shaped kernel-thread reader: recorded identity departs | `t2` |
| processAliveCheck identity and legacy paths | `t2`, `t3` |
| turn-lifecycle follow gate | `t3` |
| session-lock holderAlive | `t3` |
| chat-panel observer, legacy fallback and Stop crash tests | `t3` |
| extension wiring passes the identity-aware isAlive and hostStartedAt | `t3` |
| defaultIdentityOf(process.pid) equals 'linux:<boot_id>:<stat field 22>' | `t1` |
| defaultIdentityOf(<a kworker pid>) returns a marker (does not throw) | `t1` |
| plugin build + typecheck passes and a live chat turn and lock carry '<extension host pid>@linux:<boot_id>:<ticks>' | `t3` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD s1 contractDetails defaultIdentityOf`
- **[[c2]]** `prior-artifact` `LLD s1 contractDetails parseOwnerIdentity and processAliveCheck`
- **[[c3]]** `prior-artifact` `LLD s1 errorPaths`
- **[[c4]]** `prior-artifact` `LLD s1 dataModelChanges`
- **[[c5]]** `prior-artifact` `LLD s1 testStrategy`
- **[[c6]]** `prior-artifact` `LLD s1 migration`
