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
