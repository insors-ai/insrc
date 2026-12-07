# Task t5: a real daemon end to end, and the full test sweep

Run on 2026-12-07, Node 22.22.1, Linux. Everything ran from clean clones outside the checkout, because another
session was running tests in it:

- **after:** commit `25ffa07bc` (tasks t1 to t4, plus the other session's commits since), built with `npm run build`
- **before:** commit `b7871dbed`, before any task of this bugfix, built the same way

## Smoke check on the built daemon

`smoke-daemon.mjs <built checkout>` starts `out/daemon/index.js` in a temporary HOME with daemon threads on and
talks to it over its socket as two clients. Output (`t5-smoke.txt`):

- `tools.call` of `git_status` from the first client: success
- `git_tag` delete from the first client: the second, subscribed client was asked; the tag stayed until it answered
- `approval.answer` approve from the second client: accepted, the delete succeeded and the tag was gone

Not checked: the installed daemon and the prompt in the terminal UI. Both wait for the daemon update.

## Time to start a session worker

`time-worker-start.mjs <built checkout>/out`, median of ten starts, two runs:

| Tree | Run 1 | Run 2 |
|------|-------|-------|
| before (`worker-start-time.md`) | 447 ms | 444 ms |
| after (this build, `25ffa07bc`) | 835 ms | 851 ms |

Ranges after: 803 to 859 ms and 812 to 901 ms. A session worker takes about 400 ms longer to start, once per client
and again after an idle release.

## Full test sweep

All 1,527 files matching `src/**/__tests__/*.test.ts`, through `npm test` in chunks, four files at a time.
**The sweep is not green.**

| Step | Result | Raw results |
|------|--------|-------------|
| Sweep, after | 1,405 files passed, 113 failed, 9 timed out | `t5-sweep-after.txt` |
| The 122 that did not pass, before | 101 fail the same cases as after; 21 differ | `t5-sweep-before.txt` |
| The 21, after, one at a time | 13 passed; 8 did not | `t5-sweep-rerun.txt` |

The eight, none of which is a failure this bugfix adds (`t5-direct-reruns.txt` has the repeated direct runs):

| File | What was seen |
|------|---------------|
| `git-hooks-methods.test.ts` | every case passes; the process sometimes does not exit, on both trees |
| `git-update-ref.test.ts` | the same, on both trees |
| `feedback-carry-finalize.test.ts` | every case passes and the process does not exit, on both trees |
| `tracker-issue-persistence.test.ts` | the same |
| `build-record.test.ts` | the same |
| `search-guard.test.ts` | the same one case fails, on both trees |
| `oracle-live-probe.test.ts` | needs a live service; run directly it passes on both trees |
| `other-kv-probes.test.ts` | takes about 118 s; run directly it passes on both trees |

For the three "does not exit" files other than the first two, the evidence is that both sweep logs hold every case
as passed and no test totals (`top-level-ok` against `tests=?` in the result files).

The test files of this bugfix all passed in the sweep: `worker-tools`, `worker-approvals`, `approval-hub`,
`router-session`, `threads-boot` and `module-state-inventory-tools`.

The harness also reported, in the clone only: output changed while tests were reading (first chunk), and one chunk
left a Gradle daemon and an idle Node process running, which were stopped and the run record recovered.
