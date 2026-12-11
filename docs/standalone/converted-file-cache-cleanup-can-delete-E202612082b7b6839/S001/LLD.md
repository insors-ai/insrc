<!-- insrc:artifact LLD-2b7b6839e62fed75-s1 -->

# LLD: STORY-2b7b6839e62fed75-s1 — Converted-file cache cleanup can delete a copy another session is reading

## Summary

**Epic:** `converted-file-cache-cleanup-can-delete`
**HLD base run:** `wf-1796707759628-vp8fi9`
**HLD effective hash:** `e87bf846b366...`

A converted copy is no longer deleted while any session is reading it. Every read of a cached copy holds one cross-thread lock shared, and cleanup deletes only at a moment when nothing holds it, using the daemon's existing lock manager, which also releases the hold of a stopped worker. The price: while reads overlap, cleanup is put off and the cache may stay over its size limit for that long.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [References](#8-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal

### 2.1 `withCacheRead`

```typescript
export function withCacheRead<T>(read: () => Promise<T>): Promise<T>
```

**Parameters:**
- `read: () => Promise<T>` — Resolves cached copies with ensureCached and finishes every read of them before it settles.

**Returns:** `Promise<T>` — What read returned.

**Errors:**
- `LockTimeoutError` when The cache stayed held for deletion for 60 seconds.
- `LockNestedError` when Called from inside another withCacheRead on the same call chain.

**Preconditions:**
- Not already inside withCacheRead.

**Postconditions:**
- No thread deletes any cached copy while read is running.
- The hold is released whether read resolves or rejects, and cleanup is then scheduled.

### 2.2 `ensureCached`

```typescript
export function ensureCached(identity: SavedCacheIdentity, convert: (source: string, dest: string) => Promise<{ rowCount: number; durationMs: number }>): Promise<SavedCacheLease>
```

**Parameters:**
- `identity: SavedCacheIdentity` — Which copy, as today.
- `convert: (source: string, dest: string) => Promise<{ rowCount: number; durationMs: number }>` — The conversion, as today.

**Returns:** `Promise<SavedCacheLease>` — The copy's path, as today.

**Errors:**
- `Error` when As today: the source changed during conversion, or the destination is unsafe.
- `LockTimeoutError` when Another thread held publication for 60 seconds.

**Preconditions:**
- A caller that reads the returned path does so inside withCacheRead.

**Postconditions:**
- Publishing is one thread at a time; a destination that is already a valid copy is kept and the new conversion discarded.
- Only a destination that is not a valid copy is ever replaced.

### 2.3 `clearConnectionCache`

```typescript
export function clearConnectionCache(identity: SavedCacheIdentity): Promise<void>
```

**Parameters:**
- `identity: SavedCacheIdentity` — Which copy's folder to remove.

**Returns:** `Promise<void>` — The folder is gone.

**Errors:**
- `Error` when 'Saved cache generation busy' when any thread is reading, or this thread still holds a lease on it.

**Postconditions:**
- Removes nothing while any thread holds a cache read.

## 3. Data model changes

### 3.1 `Cached copy` — invariant-change

Relationship: one read (held by exactly one thread) may use many copies, and many reads may use one copy. A copy is deleted by cleanup or clearing only while no read exists anywhere in the process. The cleanup scan stays outside the lock; only deletion takes it, exclusive and without waiting, so cleanup never delays a reader. Cleanup is never started from inside a read; it runs when a read ends. The per-thread PINS, INFLIGHT and CLEARING maps stay as that thread's own bookkeeping and are no longer what protects a copy from other threads. Cache layout, sidecar format and identities are unchanged.

**Call sites:**
- `src/daemon/db/converter-cache.ts:28`
- `src/daemon/db/converter-cache.ts:288-331`

### 3.2 `DuckDBFileDriver reads` — invariant-change

For a converted kind with the saved cache, describe, sample, sampleShape, aggregate, distinct and each statement run for histogram, correlationMatrix, outliers and temporalTrend resolve the copy and run the statement inside one withCacheRead. A lease lasts for that read only; the driver no longer keeps leases until it closes, so an idle connection no longer holds copies in the cache. Operations that call describe first finish that read before starting their own. Other file kinds and memory-only connections take no lock and are unchanged.

**Call sites:**
- `src/daemon/db/drivers/duckdb-file.ts:301-482`
- `src/daemon/db/drivers/duckdb-file.ts:517-596`

### 3.3 `Cross-thread lock names` — field-add

Two names are added to the daemon's lock table: 'converter-cache' (shared for reads, exclusive for deletion) and 'converter-cache-publish' (exclusive while a copy is published, held only for the check and rename). Requests that can wait carry a 60 second limit, as required for a request made under the maintenance hold.

**Call sites:**
- `src/shared/locks/lock-manager.ts`

## 4. Error paths

**Error cases**

- **A worker thread stops while it is reading a cached copy.** (recoverable)
  - Detection: The worker starter watches each worker's exit and the lock manager reclaims the exited thread's holds.
  - Response: The holds are released; cleanup runs when the next read ends.
  - User impact: None for other sessions; the stopped session's query was already lost.
- **A read cannot get the cache because deletion has held it for 60 seconds.** (recoverable)
  - Detection: The lock request's timeout expires with LockTimeoutError.
  - Response: The operation fails with that error; nothing is read or deleted.
  - User impact: That query fails and can be run again.
- **A deletion fails part way through cleanup.** (recoverable)
  - Detection: The removal rejects inside the cleanup pass.
  - Response: The exclusive hold is released, a warning is logged and the next read's end tries again, as today.
  - User impact: The cache may stay over its limit until then.
- **A statement on a cached copy fails.** (recoverable)
  - Detection: The statement rejects inside the read.
  - Response: The read hold and the lease are released and the error reaches the caller unchanged.
  - User impact: The same error as today.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Reads from several sessions overlap without a gap while the cache is over its limit. | Cleanup is put off, not queued: it never blocks a reader, and runs at the first read end that finds no other read. |
| Two threads convert the same source at the same time. | Both may convert; publication is one at a time, the second finds a valid copy, discards its own and returns the same path. |
| One read converts a whole directory, or a workbook of many sheets, larger than the limit. | Every copy it resolved is kept until its statement has finished, then cleanup brings the cache down. |
| A converted-file connection stays open and idle. | It holds no copy: its copies may be removed and are converted again at its next read. |
| A cached copy found invalid on disk. | It is replaced by a new conversion, as today. |
| Daemon threads turned off, or a process without a shared lock table. | The same rules apply within the one thread. |

**Invariants to preserve**

- A copy is published by renaming a completed staging output, so a reader never sees a partly written copy. [[c2]]
- Memory-only connections never read or write the saved cache. [[c3]]
- Cache identity, folder layout and sidecar format do not change, so existing copies stay valid. [[c2]]
- A request made under the maintenance hold never waits for another lock without a time limit. [[c4]]

## 5. Test strategy

**Test framework:** `node:test run through the repository's npm test harness`

**Test levels**

- **integration** — Prove the protection across real worker threads that share the lock table, with the cache limit set to almost nothing.
  - Subjects: `A copy being read on one worker survives cleanup forced on another, and is removed once the read ends`, `Terminating a worker that is reading releases its hold and cleanup then removes the copy`, `Two workers converting the same source at once get the same valid copy`, `A converted-file query on a real driver in one worker returns every row while another worker forces cleanup`
  - Fixtures: `A test worker script that loads the source with the development loader, joins the lock table and takes commands`, `A temporary HOME per test`, `A small source file of a converted kind`
- **unit** — The rules of the cache module and the driver in one thread.
  - Subjects: `Every converted-file operation of the driver reads inside a cache read and holds no lease afterwards`, `clearConnectionCache refuses while a read is running`, `Cleanup requested from inside a read does not fail and runs after it ends`, `The existing saved-cache and converted-driver tests pass unchanged`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `A copy being read on one worker survives cleanup forced on another, and is removed once the read ends`, `A converted-file query on a real driver in one worker returns every row while another worker forces cleanup`, `Every converted-file operation of the driver reads inside a cache read and holds no lease afterwards` |
| `ac2` | `Terminating a worker that is reading releases its hold and cleanup then removes the copy` |
| `ac3` | `A copy being read on one worker survives cleanup forced on another, and is removed once the read ends`, `Cleanup requested from inside a read does not fail and runs after it ends` |
| `ac4` | `A copy being read on one worker survives cleanup forced on another, and is removed once the read ends` |

## 6. Migration

**State before:** Each worker thread keeps its own record of which converted copies are in use, while the cache folder is shared. Cleanup on one thread can delete a copy that another thread is reading, and the check that refuses to replace an in-use copy sees only its own thread (src/daemon/db/converter-cache.ts:28, 164-231, 288-331). The driver keeps its leases until it closes (src/daemon/db/drivers/duckdb-file.ts).

**State after:** Every read of a cached copy holds a cross-thread lock shared; cleanup and clearing delete only while nothing holds it; copies are published one thread at a time and a valid copy is never replaced. A lease lasts for one read.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the cache read wrapper and make publication, cleanup and clearing use the two cross-thread locks in the cache module. — ↩ rollbackable
2. Run every converted-file read of the driver inside the wrapper and stop keeping leases until close. — ↩ rollbackable
3. Update the module-state inventory note that records the old limit. — ↩ rollbackable

**Backward compat:** No client or IPC change. The cache folder layout, sidecar format and identities are unchanged, so existing cached copies are used as they are. The one behaviour change inside the cache module: ensureCached now keeps an existing valid copy instead of replacing it, and clearConnectionCache also refuses while any thread is reading.

## 7. Alternatives considered

### 7.1 a1: One read/write lock for the whole cache — **CHOSEN**

Reads of cached copies hold the existing cross-thread lock shared; deleting holds it exclusive without waiting.

Each driver operation on a converted file holds one named lock, shared, from resolving the copy's path until its statement has finished. Cleanup and clearing take the same lock exclusive with ifAvailable, so they delete only when no thread is reading, never wait and never delay a reader. A second short lock makes publishing a copy one-at-a-time. The lock manager releases the holds of a stopped worker.

### 7.2 a2: Per-copy leases kept by the main thread

Workers ask the main thread for a lease on each copy and ask it to delete.

The main thread keeps which copies each worker channel has leased. Workers take and release leases over the hub, and cleanup asks the main thread which copies may go and has them removed there. A closed channel releases its leases.

**Rejected because:** More precise, at the price of a new protocol and ordering rules for a cache that is rarely over its limit.

### 7.3 a3: Lease files beside each copy

A reader writes a lease file next to the copy; cleanup skips copies that have one.

Each read creates a small file naming its thread beside the cached copy and removes it afterwards. Cleanup skips copies with lease files and removes lease files whose thread no longer exists. Checking for leases and deleting are guarded by a cross-thread lock.

**Rejected because:** Adds file state that must be cleaned up and still needs a lock.

## 8. References

- **[[c1]]** `analyze-bundle` `src/daemon/db/drivers/duckdb-file.ts`
- **[[c2]]** `code` `src/daemon/db/converter-cache.ts:164-231`
- **[[c3]]** `code` `src/daemon/db/drivers/duckdb-file.ts:517-596`
- **[[c4]]** `code` `src/shared/locks/lock-manager.ts`
