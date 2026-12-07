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
217 actual Windows NTFS/ACL/locking/history/fault cases and the complete signed
bootstrap path under unchanged default and explicit Restricted execution policy.
The focused coordinator suite uses actual Linux ext4 persistence and kernel
locking with a Windows protocol peer model and synthetic owner/UUID policy.
These evidence classes remain distinct; none is final cross-VM qualification.
Real packaged Windows/WSL fault, reboot and owned-runtime/native qualification
remain t16/t17. The cumulative S1 BUILD stays open until the entire Story is built.

The initial gate accepted the publication protocol but rejected incomplete
interruption/uncertain-state/boot evidence; its [verdict](../evidence/s1-t8-initial-registered-gate-2026-12-07.json) is retained.
Coverage now records the full healthy event trace and injects fault/cancellation
at every occurrence: 246 Linux events (492 runs), including repeated reads,
file/directory syncs and final inspection after host commit; 87 native Windows
events (174 runs), including initialization, intent, pending and active publication.
Native cancellation injects OperationCanceledException at each private checkpoint;
it is not evidence of OS process termination.
Separate cases retain legacy, permission-denied, malformed, missing-operation and
unavailable-namespace evidence. A separate-process test changes only its synthetic
kernel boot-ID view, rejects the old live scope, reconciles the same intent through
a fresh owner, and checks no enrollment/home descriptors remain. Actual OS reboot
and process/job cancellation qualification remain t16. The [source validation](../evidence/s1-t8-source-validation-2026-12-07.json),
[native Windows cases](../evidence/s1-t8-native-profile-development-2026-12-07.json),
[signed journey](../evidence/s1-t8-signed-development-2026-12-07.json) and
[independent signature/codec checks](../evidence/s1-t8-independent-checks-2026-12-07.json)
retain the exact measured inputs and distinguish development from qualification.

The corrected focused source run passed all 63 cases across eight files, including
14 coordinator cases and all refreshed native-evidence/strict intent codecs,
with no skips/cancellations and confirmed cleanup. The exhaustive trace replaces
the narrower redundant commit-only test; it includes all commit events in both modes.

The corrected registered validate call timed out after 300 seconds without a new
validation start/result being recorded. A preceding packaging-context lookup
also timed out. The [tool evidence](../evidence/s1-t8-tool-timeout-2026-12-07.json)
retains those responses. The BUILD still records the initial T8 failure; no
lifecycle field was manually changed. Restore the registered MCP connection and
rerun T8 before admitting T9.

MCP and the daemon were subsequently confirmed running, without a restart. The
earlier analysis reached its narrow phase after the client timeout. The resumed
registered gate ran all checks and accepted publication/interruption coverage,
but its boot-case assertion reported descriptor 40 as retained. That assertion
counted every file under HOME; the failed child recorded no pathname. Forty
isolated reruns passed. The check now covers the entire enrollment fixture and
exact pinned ancestor directories, prints actual retained paths, ignores an
intentionally open unrelated runtime file, and positively detects an intentionally
retained enrollment pin. All 63 focused cases passed again with confirmed cleanup.
The [resumed gate](../evidence/s1-t8-resumed-registered-gate-2026-12-07.json) is kept
as failure evidence; it is not overwritten or treated as a pass.

Final registered validation passed every acceptance check, typechecking and all
15 mapped cases (all 20 executed cases across two files). The [registered gate](../evidence/s1-t8-registered-gate-2026-12-07.json)
retains exact commands/results, including the positive descriptor-leak control.
No MCP/daemon restart was required. T8 is registered-passed; whole-Story BUILD
approval and t9–t17 remain outstanding.
