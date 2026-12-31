<!-- insrc:artifact ISSUE-60749d5c012580e7 -->

# Leave no journal or log trace when a head-bound write is refused

## Reproduction

A head-bound write is one that passes the fingerprint (expectedHeadHash) of the record it was shown: the correct, withdraw, supersede and resume operations. Two paths leave traces when such a write is refused with head-changed-after-stage:

1. Crash recovery first. Let an earlier write of a record be logged and staged, then fail before the record file is replaced (for example, the process stops). A later bound call on that record, carrying the fingerprint of the file as it still stands, first finishes the earlier write and only then compares fingerprints, so it is refused. Observed: the refused call published a head and a change-log entry (the earlier writer's). Expected: a refused call changes nothing at all.

2. A file replaced mid-save. While a bound call is between staging its journal operation and replacing the record file, a program outside the store rewrites the record file. Observed: the call throws head-changed-after-stage after its own journal operation and change-log entry are written; the log now records a change that never landed, and the next write of the record finishes it. Expected: the refused call leaves no journal operation and no change-log entry of its own.

The s1/t1 build of close-workflow-lifecycle-approval-gaps pins path 1 in src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts (a crashed earlier write followed by a stale bound call).

## Root cause

The store commits a write as stage journal operation, then append change-log entry, then replace the head file, all under the record's queue. updateAndLog first runs completePending (finishing any staged operation left by an earlier write) and only then checks the caller's fingerprint, so recovery side effects happen before the refusal. writeUnlocked then stages and appends the caller's own operation before its final fingerprint check; the check that guards against an outside writer during those awaits runs after both writes and, on a mismatch, deliberately retains the staged publication rather than undoing it. Both orders were set when the binding was added for 'correct' (6a661d6bf, 2026-11-08) and now also apply to withdraw, supersede and resume.

## Fix intent

A head-bound write that is refused must leave no journal operation and no change-log entry of its own, and must not be reported as refused after any write it caused. Decide how recovery of an earlier writer's staged operation relates to a caller's binding (recover and refuse without attributing it to the caller, or refuse before recovery and leave recovery to an unbound write), and close the window between staging and the final check, either by never logging before the final check or by compensating a staged and logged operation that is then refused. Existing crash-recovery guarantees for every other write must hold.

## Citations

- **[[c1]]** `code` `src/workflow/artifact-core/store.ts:205` — "await this.completePending(id, artifactJsonPath(this.deps.repoPath, id));"
- **[[c2]]** `code` `src/workflow/artifact-core/store.ts:210` — "if (options.expectedHeadHash !== undefined) {"
- **[[c3]]** `code` `src/workflow/artifact-core/store.ts:384-387` — "Head changed during journal/log awaits; pending publication retained"
- **[[c4]]** `code` `src/workflow/artifact-core/lifecycle-service.ts`
- **[[c5]]** `code` `src/workflow/artifact-core/__tests__/lifecycle-correct.test.ts`
- **[[c6]]** `prior-artifact` `PLAN-e1bfe4a4e63b6e95-s1`
