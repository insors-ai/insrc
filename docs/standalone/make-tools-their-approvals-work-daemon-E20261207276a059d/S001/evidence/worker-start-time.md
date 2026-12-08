# Time to start a session worker

Measured with `time-worker-start.mjs` (beside this file) on a built tree (`npm run build`, Node 22.22.1, Linux),
with an empty temporary HOME: 11 starts per run, the first reported apart, the median of the other ten.

    node time-worker-start.mjs <repo>/out

## Before (task t1)

Taken on 2026-12-07 from commit `b7871dbed` (the PLAN approval), before any edit to
`src/daemon/threads/session-worker.ts` or the other task t1 files.

| Run | First | Median | Min | Max |
|-----|-------|--------|-----|-----|
| 1 | 443 ms | 447 ms | 435 ms | 477 ms |
| 2 | 457 ms | 444 ms | 431 ms | 461 ms |

### When it was recorded

Copied from the log of the Claude Code session that built this task (session `fe8a94e3-2c3f-45a7-9754-6818c7f3e6a7`,
timestamps in UTC). The output of the baseline run, logged before any file of the task was written:

    2026-12-07T06:45:45.224Z  result of "Build and time session worker starts before the change"
        {"firstMs":443,"medianMs":447,"minMs":435,"maxMs":477}
        {"firstMs":457,"medianMs":444,"minMs":431,"maxMs":461}

The first edit of `src/daemon/threads/session-worker.ts` came 38 seconds later:

    2026-12-07T06:46:23.335Z  call "Wire the new start-up function and typecheck"

The log is on the builder's machine, not in the repository. `t1-baseline-log.txt` (beside this file) holds its entries
from the plan approval (06:44:24Z) to the first edits, printed by `list-baseline-log.py` rather than retyped.

## After (task t1: the worker registers tools, tracker rules and drivers)

Same script and machine, from the tree of commit `347a256fd`.

| Run | First | Median | Min | Max |
|-----|-------|--------|-----|-----|
| 1 | 892 ms | 879 ms | 853 ms | 897 ms |
| 2 | 889 ms | 869 ms | 858 ms | 888 ms |

A session worker takes about 430 ms longer to start. A client pays it once, when its worker is first started or
started again after an idle release.
