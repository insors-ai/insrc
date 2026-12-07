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

## After (task t1: the worker registers tools, tracker rules and drivers)

Same script and machine, from the tree of commit `347a256fd`.

| Run | First | Median | Min | Max |
|-----|-------|--------|-----|-----|
| 1 | 892 ms | 879 ms | 853 ms | 897 ms |
| 2 | 889 ms | 869 ms | 858 ms | 888 ms |

A session worker takes about 430 ms longer to start. A client pays it once, when its worker is first started or
started again after an idle release.
