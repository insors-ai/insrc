# Task t3: the approval and tool tests that run without workers

Run on 2026-12-07, Node 22.22.1, Linux, 151 files, one process per file:

- **before:** a clean clone checked out at `b7871dbed`, before any task of this bugfix
- **after:** commit `1b28a4448`, with tasks t1 to t3

The files are every `*.test.ts` under `src/daemon/tools/` and every approval test elsewhere (`src/cli/services`,
`src/config`). The new test files of this bugfix under `src/daemon/threads/` use workers and are not counted.

None of these files was changed: `git diff b7871dbed 1b28a4448 -- <the 151 files>` is empty.

## Raw results

| File | What it holds |
|------|---------------|
| `t3-threads-off-before.txt` | each file's exit code, test counts and failing test names, before |
| `t3-threads-off-after.txt` | the same, after |
| `t3-threads-off-rerun.txt` | five more runs, after, of the one file that failed only in the "after" run |
| `t3-run-tests.sh` | the script that produced them: `t3-run-tests.sh <tree> <list of files> <output file>` |

## Comparison

Every file has the same number of tests before and after.

**Six tests in four files fail both before and after.** This bugfix neither causes nor fixes them:

- `approval-class-mapping.test.ts` (2: tool and schema snapshot, git tool count)
- `git-approval.test.ts` (2: input schema snapshots)
- `live-store-file-refusal.test.ts` (1)
- `grep-live-store.test.ts` (1)

**One test failed only in the "after" run:** `tools-call-cancellation.test.ts`, "git_diff: closing the stream kills
the stand-in tree and settles within the bound". It bounds how long a process tree takes to die. Run again five
times on each tree it passed all ten times; the five "after" runs are in `t3-threads-off-rerun.txt`, and an earlier
run of all files on commit `74894db5e` also passed it. It is a timing flake, not a failure this bugfix adds.

**One test failed only in the "before" run:** `grep-compatibility.test.ts`, "Compiled shared grep applies store
admission in both modes". It needs the built output, which the clean clone does not have.
