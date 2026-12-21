# S004 T7 — outcome reconciliation self-check

Epic impact: S001 request identity, canonical JSON and immutable terminal contracts remain authoritative. S002 widget mutations are unchanged; queue metadata contains no editable answers. S003 physical routing, committed-prefix checks, locking and fsync remain the source of head authority. Inspection completes before the SQLite transaction, preserving file/queue lock ordering.

The private queue port now captures bounded producer intent before a CLI receipt can be attached. Its digest must equal the reserved gate digest. Successful terminal/exit settlement retains that original intent with the actual native session handle, producer epoch and matching source cursor. No transient tool grants are retained. Fresh Codex sessions do not require a preallocated native handle. Hash-only T6 reservations remain blocked from outcome materialization unless this binding exists; production integration remains T10.

One logical outcome is SHA256 of the canonical full-identity/resolution tuple. Independent connections serialize upsert/current-attempt CAS through the existing BEGIN IMMEDIATE wrapper. Physical capability observations are opaque tokens capturing the factory's native reader, rather than supplied snapshots or arbitrary inspect callbacks. Canonical record revision/hash prevents older observations from regressing the queue. Explicit canonical recovery events authorize a replacement attempt; receipt history remains separate from the stable outcome and immutable response hash.

Completed/skipped heads repair metadata without dispatch. They do not delete an execution lease; a retained lease keeps the session barrier. Skip preserves earlier attempt states and receipts. Missing, corrupt, unbound and conflicting evidence preserves decisions, receipts and barriers. A verified orphan creates a needs-attention gate with NULL provenance, granting no native/producer authority. A lost gate can be restored from an existing immutable outcome binding after a fresh verified head read. A newer producer gate is never cleared by an older outcome.

Ordinary cancel/retry/resend/dismiss operates only on message rows. Internal outcomes bypass the 500-message outbox bound. Internal execution rows retain capacity and same-session occupancy, but are excluded from ordinary lease APIs; NULL seq is never coerced into ordinary seq 0.

Private schema4 gains origin metadata and monotonic head evidence columns. Unknown-provenance gates allow NULL epoch/digest only in needs-attention. Schema4 is still unreleased/default-disabled: exact-shape verification refuses older development schema4 files rather than silently repairing or downgrading them. Schema3 cutover backup, native inventory and SQL writer fences are retained and re-tested.

Validation evidence:

- Broad canonical regression run `a21e0ee8-b578-4f48-9bb7-2da62c35076c`: 75/75 tests, 12 files, complete actor cleanup.
- Final canonical outcome/schema/gate run `ebccf986-915f-43a0-bf54-2881ef149c8b`: all three files passed after final gate restoration/attempt binding hardening. Tests use real SQLite connections, native file/fsync stores, owned origin child exit and kernel PID namespaces.
- Extension host TypeScript compilation passed.
- The two named T7 integration tests are in `vscode-plugin/src/chat/__tests__/qa-queue-outcomes.test.ts`, using the exact approved task titles.

Not implemented/claimed here: provider dispatch, restart binding authorization, recovery controls, actual Claude/Codex/Vibe qualification, browser/installed GUI checks, or authoring enablement. These remain the later approved S004 tasks. A restart event without separately verified replacement binding is conservatively blocked.

## Validation correction

The first registered validation on `384c4939d` correctly rejected acceptance check 2 despite both named tests passing: a retry could advance through its intermediate states before queue reconciliation, leaving completion attributed to the old attempt. The correction follows the scoped canonical recovery-event chain even for completed/blocked/skipped heads, whose delivery union has no attemptId. Missing intermediate attempts receive metadata with unknown process state, never invented process receipts. Prior attempt result/process history is retained; the current root's process/completion/cursor/claim fields are reset when the current attempt changes so an earlier receipt cannot authorize a later attempt. The monotonic hash also covers the scoped recovery ledger, detecting changed authority at the same record revision.

Cleanup now requires positive native departure of each retained process receipt in addition to no execution lease. A missing process receipt is not no-child proof. A completed head with unobserved process lifetime repairs completion metadata but retains a needs-attention barrier for subsequent scoped recovery. Skip without any attempt remains non-dispatching; skip after an uncertain attempt retains the barrier and history. The T8 process-proof/control work remains necessary and is not simulated as complete.

Targeted outcome/schema/gate run `7e2b51b0-8a94-4914-94b2-2496058ea12e` passed. Final outcome run `f3292edc-42d9-4b45-90e5-2600100a45f9` passed after root-receipt fencing and scoped-ledger hashing. Expanded tests include actual owned continuation children and missed retry B ending in blocked/completed/skipped while A remains unchanged. A live child with a deleted lease cannot clear its gate; after actual exit the same completed observation reconciles idempotently. No provider execution qualification is claimed.
