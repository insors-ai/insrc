<!-- insrc:artifact ISSUE-9bb4afb8e177541c -->

# Eliminate native heap corruption in the macOS daemon

## Reproduction

Observed twice on macOS ARM64 with installed v2 commit fc1522a9f. Run normal daemon indexing and IPC traffic: PID22556 under Homebrew Node26.5.1 failed at 2026-11-24 01:08:56 IST after approximately two hours; PID8817 under Homebrew Node22.23.2 failed at 01:46:04 IST after approximately 14 minutes. Both macOS reports state SIGTRAP and libmalloc memory corruption of free block. First detection was worker ValueSerializer/MessagePort realloc; second was main-thread PipeWrap::New allocation. Expected: daemon remains available with intact native resource ownership. Trigger is nondeterministic; no minimized reproducer yet. A short full-allocator-log run on official Node22.22.1 reached its 2 GiB budget before recurrence. A longer lite-logging run is in progress; record its final outcome before design.

## Root cause

Confirmed failure mechanism: the native allocator detects corruption of a freed heap block and aborts the entire daemon. The original invalid write/free, responsible component and minimum trigger remain undiagnosed. Neither serializer nor IPC allocation is established as the cause. Occurrence on Node22 and Node26 rules out an explanation limited to Node26. Analyzer grounding identifies existing daemon worker entry, graph/store guard, maintenance locks, watcher and Lance connection boundaries for investigation; it does not establish which boundary is faulty.

## Fix intent

Identify the corrupting component with bounded official-Node reproduction and native diagnostics, then correct its resource lifetime or dependency interaction while preserving daemon-only storage ownership and data integrity. Produce a root-cause-grounded design and regression validation before implementation. Retain both code-indexing and IPC coverage, including a sustained run beyond the observed 14-minute failure window. Treat watchdog broker-permission denial and forced shutdown as a separate defect; an IPC acknowledgement is not proof of a clean drain.

## Citations

- **[[c1]]** `doc` `/Users/subhagho/Library/Logs/DiagnosticReports/node-2026-11-24-010859.ips` — "BUG IN CLIENT OF LIBMALLOC: memory corruption of free block"
- **[[c2]]** `doc` `/Users/subhagho/Library/Logs/DiagnosticReports/node-2026-11-24-014606.ips` — "BUG IN CLIENT OF LIBMALLOC: memory corruption of free block"
- **[[c3]]** `code` `src/daemon/threads/worker-entry.ts:69-99`
- **[[c4]]** `code` `src/db/graph/store.ts`
- **[[c5]]** `code` `src/db/store-guard.ts`
- **[[c6]]** `code` `src/db/lance/conn.ts`
- **[[c7]]** `doc` `/private/tmp/insrc-native-diag-aoAbS7/FINDINGS.md`
