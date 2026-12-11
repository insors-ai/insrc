<!-- insrc:artifact PLAN-2b7b6839e62fed75-s1 -->

# Plan: STORY-2b7b6839e62fed75-s1

## Summary

**Epic:** `converted-file-cache-cleanup-can-delete`
**LLD run:** `wf-1796707759628-vp8fi9`
**LLD effective hash:** `e87bf846b366...`

Two tasks. First the cache module learns to protect copies across threads, proven with two real worker threads; then the DuckDB file driver does every converted-file read under that protection and stops holding copies between reads. No client, protocol or cache layout change.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Protect cached copies across threads in the cache module | M | approved r1 | — | integration: A copy being read on one worker survives cleanup forced on another, and is removed once the read ends; integration: Terminating a worker that is reading releases its hold and cleanup then removes the copy; integration: Two workers converting the same source at once get the same valid copy; unit: clearConnectionCache refuses while a read is running; unit: Cleanup requested from inside a read does not fail and runs after it ends | [[c2]] [[c4]] |
| 2 | **`t2`** Run every converted-file read of the driver inside a cache read | M | approved r1 | `t1` | integration: A converted-file query on a real driver in one worker returns every row while another worker forces cleanup; unit: Every converted-file operation of the driver reads inside a cache read and holds no lease afterwards; unit: The existing saved-cache and converted-driver tests pass unchanged; unit: The module-state inventory reports nothing for the converter cache or the file driver | [[c1]] [[c3]] |

### 1.1 TASK-2b7b6839e62fed75-s1-t1 — Protect cached copies across threads in the cache module

Add withCacheRead, publish copies one thread at a time keeping an already valid copy, and delete in cleanup and clearing only while no thread holds a cache read.

**Acceptance checks:**
- withCacheRead holds 'converter-cache' shared with a 60 second limit and schedules cleanup after the read settles, whether it succeeded or failed
- Cleanup and clearConnectionCache delete only under 'converter-cache' exclusive requested without waiting; clearConnectionCache answers 'Saved cache generation busy' when it cannot have it
- Cleanup is not started from inside a read, so no nested lock request is made
- Publication runs under 'converter-cache-publish' with a 60 second limit and keeps a destination that is already a valid copy
- Cache identity, folder layout and sidecar format are unchanged and a copy is still published by rename
- A copy read on one worker thread is not deleted by another, and a terminated reader's hold no longer stops cleanup
- The existing saved-cache identity tests pass unchanged

### 1.2 TASK-2b7b6839e62fed75-s1-t2 — Run every converted-file read of the driver inside a cache read

Resolve the copy and run the statement inside one withCacheRead in every converted-file operation, release leases when the read ends, and update the module-state inventory note.

**Acceptance checks:**
- describe, sample, sampleShape, aggregate, distinct and each statement for histogram, correlationMatrix, outliers and temporalTrend resolve the copy and run inside one withCacheRead
- No lease is held after an operation settles, and the driver no longer keeps leases until close
- No cache read is nested inside another
- Memory-only connections and file kinds that are not converted take no lock
- The inventory note no longer records the removed limit, and the module-state inventory reports nothing for the converter cache or the file driver

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| A copy being read on one worker survives cleanup forced on another, and is removed once the read ends | `t1` |
| Terminating a worker that is reading releases its hold and cleanup then removes the copy | `t1` |
| Two workers converting the same source at once get the same valid copy | `t1` |
| A converted-file query on a real driver in one worker returns every row while another worker forces cleanup | `t2` |
| Every converted-file operation of the driver reads inside a cache read and holds no lease afterwards | `t2` |
| clearConnectionCache refuses while a read is running | `t1` |
| Cleanup requested from inside a read does not fail and runs after it ends | `t1` |
| The existing saved-cache and converted-driver tests pass unchanged | `t2` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD s1 DuckDBFileDriver reads`
- **[[c2]]** `prior-artifact` `LLD s1 Cached copy invariants, ensureCached, clearConnectionCache and withCacheRead`
- **[[c3]]** `prior-artifact` `LLD s1 error paths and test strategy for driver reads`
- **[[c4]]** `prior-artifact` `LLD s1 cross-thread lock names and maintenance-hold rule`
