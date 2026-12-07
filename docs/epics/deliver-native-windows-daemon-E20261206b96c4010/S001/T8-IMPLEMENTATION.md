# S1 t8 — Recoverable enrollment publication

`createWslEnroller` in `src/shared/wsl-enrollment-coordinator.ts` explicitly
composes trusted host/Linux owners and returns the exact two-argument sc1 callable
`enrollWslSelection(intent, signal)`. Importing it has no host or application
effects. The owner authorization callback must compose real sc2 admission and
fresh independent observations; t9 supplies that adapter. Decoded JSON does not
grant execution authority. This task adds no daemon, payload, socket, release
selector, S3 gateway, S5 transaction owner or persistent process COMMIT.

The coordinator freezes/validates the intent, authorizes before and after every
step, and performs these ordered operations:

1. Inspect the exact Windows profile/enrollment UUID. A failed read permits only
   an explicit create-only initialize, followed by positive inspection. Existing,
   denied or partial state cannot be adopted through that operation.
2. Reserve a durable host intent fence at the expected profile generation before
   any Linux lookup/allocation. The fixed native `reserve-intent` operation binds
   a domain-separated digest to the exact intent and is inspectable without a
   binding. It fences competing IDs even across different Linux namespaces.
3. Look up the original Linux target by exact intent UUID; reserve that target
   or a new empty anchor. A known full host pending record requires its original
   Linux operation. An unavailable lookup never reconstructs it with a new UUID.
   The Linux prepared record binds the exact future host pending digest before
   anchor creation. A known matching active binding can explicitly reuse its
   installation; another profile can join a previously reserved explicit target.
4. Upgrade the same host intent to full pending, read back both owners, and
   compare the exact intent, binding and pending digest.
5. Durably commit the Linux profile generation, then commit the Windows active
   pointer. Read both again and require current generation, operation, digest
   and binding to match before returning sc1 binding.

| Relationship | Ownership and cardinality |
| --- | --- |
| Windows owner SID/profile → pending intent | At most one uncommitted intent; no expiry, implicit cancellation or PID-based reclamation. |
| Intent → Linux reservation → host pending | One exact intent UUID, installation UUID/root and digest projection. Intent-only fences contain no binding. |
| Linux SID/profile → generation commits | Immutable commit records scoped by both Windows SID and case-sensitive profile ID. Unrelated profiles never share a counter. |
| Committed generation → installation | Exactly one immutable binding; multiple profiles may explicitly share an existing installation. |
| Coordinator → owner handles | Each primitive retains its own kernel lock/descriptors across its awaits and releases them on exit. No boot-specific handle persists in coordinator state. |

Linux commits are `operations/<UUID>.commit.json`, staged through
`<UUID>.commit.next.json`, flushed, compared, renamed, parent-flushed and read
back. They bind the reserved operation's intent/host digest and exact binding.
The filename bound is now 1024, retaining the 256 operation/anchor and 64KiB record
limits. Host generation may have advanced in a different registered Linux
namespace, so a new verified commit may have a monotonic gap. It may never roll
back a newer local commit, duplicate a generation or rebind an obsolete retry.
The coordinator supplies the independently read-back host pending record before
calling this private Linux primitive.

Every step checks cancellation and authorization around its effects. Linux
filesystem checkpoints cover before/after creation, write, flush, rename and
read-back. Native host operations retain their supervised deadline/closure
contract. An abort or missing acknowledgement after possible persistence returns
`WslEnrollmentTransactionError` with the exact enrollment UUID, stage and
`possiblyWritten`; no binding is exposed. Complete matching records/stages can
be reconciled by an explicit retry with the same UUID/intent. Partial bytes,
unmarked namespaces, foreign context and one-sided uncertainty remain recovery.
There is no truncation, rollback, recursive cleanup or automatic re-enrollment.

An initially verified anchor contains only its creation marker, zero release
pins and no selected payload. A previously reserved anchor may subsequently
contain application data; enrollment reads only its marker/identity. It neither
opens that data nor claims it is absent or valid. Fresh owner instances reobserve
context without changing generation or serializing boot/mount handles.

Self-check tightened the durable host fence across Linux namespaces, made
intent-only inspection explicit, persisted the future host digest before anchor
creation, scoped Linux counters by SID/profile, and preserved original targets
when reconciling full pending records. Current native development fixtures cover
43 actual Windows NTFS/ACL/locking/history/fault cases and the complete signed
bootstrap path under unchanged default and explicit Restricted execution policy.
The focused coordinator suite uses actual Linux ext4 persistence and kernel
locking with a Windows protocol peer model and synthetic owner/UUID policy.
These evidence classes remain distinct; none is final cross-VM qualification.
Real packaged Windows/WSL fault, reboot and owned-runtime/native qualification
remain t16/t17. The cumulative S1 BUILD stays open until the entire Story is built.

Final focused validation passed all 64 cases across eight WSL files, including
15 coordinator cases and the malformed intent-only boundary regression, with
no skips/cancellations and confirmed cleanup. The [source validation](../evidence/s1-t8-source-validation-2026-12-07.json),
[native Windows cases](../evidence/s1-t8-native-profile-development-2026-12-07.json),
[signed journey](../evidence/s1-t8-signed-development-2026-12-07.json) and
[independent signature/codec checks](../evidence/s1-t8-independent-checks-2026-12-07.json)
retain the exact measured inputs and distinguish development from qualification.
