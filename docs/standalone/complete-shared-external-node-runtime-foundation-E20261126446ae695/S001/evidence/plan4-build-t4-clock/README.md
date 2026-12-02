# T4 publication work-clock correction

The native macOS attempt at source `26e5c13fdfebe738f4ac5e5b4d0a416c779eb888` failed before runtime publication. Its qualifier assertion masked the preceding error, so the exact original exception is unavailable. Read-only observations showed extraction complete and durable protection still writing header files. This is evidence of the active phase, not a recovered exception or a native qualification pass.

`ControllerStore.publishRuntime` incorrectly put thousands of chmod/fsync writes under the read-verification allowance. It now uses the existing acquisition/work allowance for protection, directory durability and publication. Each `verifyRuntimeEntry` retains its separate shorter read deadline. The policy constants, ownership rules, wire contracts and deferred Windows enablement are unchanged. This isolated implementation change introduces no relationship or UX changes requiring a diagram.

The regression operates on a real pinned SDK, advances a controlled elapsed clock during an actual protection write, and proves that publication can outlive the read allowance. It separately proves that read verification still times out and work expiry prevents publication, leaving only an explicitly discardable closed owned stage.

Retained original coordinator runs:

- `20a06522-5a15-4e90-a8d4-a765bfaf8abf`: expected failure against the old implementation, during the real protection write.
- `02bf0dfb-ffef-4026-bb6b-ed440f1d3bf1`: new regression passes under normal policy.
- `bc2ce161-af71-46d3-8e05-d4e9d7cf1623`: five surrounding files, 34 tests pass, zero failure/skip/cancellation.
- `f050b8ea-0eb7-42bb-8e06-86bd70df32de`: new regression passes under the trusted slow-VM profile.

Every original run closed with confirmed owned-group cleanup, matching admission/close/disposal identities, no evidence/cancellation errors and no remaining actor records. `manifest.json` pins the two source-file hashes, actual input/output fingerprints and exact retained bytes. The uncommitted source was frozen during each run; its base commit alone is not the tested source identity. Raw TAP and coordinator journals are retained under `runs/`.

`failed-native-26e5/` retains only reports and journals from the failed native attempt; binary copies are excluded. No runtime/application/native success is claimed. The host daemon and Ollama were untouched, and old uncertain roots remain preserved. T9 owns the separate qualifier error-reporting correction. Current full scoped regression and fresh macOS/Linux native qualification remain outstanding after both corrections.
