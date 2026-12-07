# Task t4: the module-state inventory before and after this bugfix

Run on 2026-12-07, Node 22.22.1, Linux, with `list-inventory-findings.mjs` (what the guard of
`module-state-inventory.test.ts` reports, one finding per line):

- `t4-inventory-before.txt`: a clean clone at `b7871dbed`, before any task of this bugfix. 48 findings.
- `t4-inventory-after.txt`: the current tree, with tasks t1 to t4. 48 findings.

The two lists are identical, so this bugfix adds nothing and removes nothing.

All 48 come from other work and are to be tracked as their own bug. Because of them, two tests of
`module-state-inventory.test.ts` ("every scanned key under src/daemon/ has a valid fixture entry" and the full guard
over the repo) fail before and after; its other four pass. One of the 48 is under `src/daemon/tools`:
`builtins/pkg/index.ts#pkgAuditShell`, which has no record at all (it is not one of the PROVISIONAL records).

## The eight records reviewed

| State | Now | Why a copy per thread is, or is not, right |
|-------|-----|--------------------------------------------|
| `approval.ts#approvalBroker` | one owner, main thread | the one exchange; a worker's own object is never asked |
| `tools/call-handler.ts#nextRequestId` | per thread | `server.ts` replaces a frame's id with the client's |
| `tools/convert-text.ts#attemptDeadlineMs` | per thread | test seam |
| `tools/convert-text.ts#tail` | per thread | conversions stay serial within a session's thread |
| `tools/executor.ts#commonSetting` | per thread | test seam |
| `tools/executor.ts#gate` | per thread | test seam; the default reaches the main broker |
| `tools/hooks.ts#hooks` | per thread | filled the same on every tool-running thread |
| `tools/shell-helper.ts#timeoutScale` | per thread | test seam |

No code needed correcting.
