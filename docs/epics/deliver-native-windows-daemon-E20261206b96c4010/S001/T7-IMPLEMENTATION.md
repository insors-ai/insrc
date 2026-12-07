# S1 t7 — Linux empty-anchor reservation

`src/shared/wsl-enrollment.ts` now reserves Linux installation anchors and keeps
an independent enrollment index. `wsl-enrollment-files.ts` owns its Linux-only
descriptor operations. Neither module imports source installation/release logic,
application entrypoints, database modules or daemon lifecycle. Source journal V1
is unchanged. The existing installed `fs-ext` dependency supplies synchronous
nonblocking kernel `flock`, using the project-memory native adapter's pattern
without importing project-memory or its stores. Native loading must succeed
before namespace creation; t10/t17 must inventory/qualify this existing dependency
in the actual WSL owned runtime.

The trusted installer owner port authorizes the exact sc1 intent and supplies its
fixed namespace, authenticated bootstrap digest, purpose and current native
observation. It is not a JSON/environment override. T8/T9 compose the real
installer verifier and T5 observations at that port; the primitive does not turn
decoded data into execution authority. Before effects and across awaits it checks
the native non-root UID/effective UID, passwd username/home, current boot and
unchanged owner scope. All home/descendant descriptors must match the observed
current device/mount and native ext4 magic. The filesystem UUID supplied by that
authenticated descriptor observation binds persistent metadata.

Production uses the canonical passwd-home `.insrc` namespace; a qualification
owner must select a separate exact fixture namespace beneath that same home and
bind harness/fixture digests. Existing unknown/nonempty/empty-but-unmarked
namespaces are recovery, never adopted. Bootstrap tools/trust floors must remain
outside an uninitialized application namespace; t9 cannot prepopulate it and
then infer an empty installation. Its known structure is:

```
namespace/
  enrollment.v1.json       # Linux owner, stable filesystem/purpose and namespace
  enrollment.lock          # retained, single-link, zero-length kernel lock
  operations/<intent>.json # prepared or reserved, bound to exact input/target
  operations/<intent>.next.json  # retained uncertain publication, if present
  anchors/<installation>/anchor.v1.json
```

| Relationship | Ownership and cardinality |
| --- | --- |
| Linux user/purpose namespace → operations | Up to 256 exact enrollment UUIDs; record bytes are bounded and never evicted. |
| Operation → sc1 intent/target | Exactly one intent digest, including an optional explicit existing installation UUID. Different input/context for that UUID refuses. |
| New operation → installation | One UUID chosen once, persisted before creating its anchor; retries cannot allocate another. |
| Reserved installation → profiles | Explicit known targets allow multiple profiles with independent generations. No comparison of unrelated generation counters. Another operation for the same profile/generation refuses. |
| Installation → physical anchor | Stable filesystem UUID plus inode; current boot/device/mount are re-observed per call and are not persisted as stable identity. |

A fresh reservation validates capacity before effects, durably publishes its
prepared intent, creates a private empty anchor with an exact creation marker,
flushes/read-checks it, stages the reserved record, compares old and staged bytes,
renames the staged record, flushes its parent and reads it back. The marker records
zero release pins and no selected payload at initial reservation. Only its exact
marker may be present before that first acknowledgement. A previously reserved
anchor can later contain application-owned data: metadata inspection/retry reads
only its creation marker/identity and neither opens that data nor infers that it
is absent or valid. This preserves idempotency after a later install and explicit
sharing of a known installation. Application storage/release authority remains
with its existing owner.

Every path component opens relative to a retained parent descriptor, with
no-follow/type/owner/permission/identity checks. Reads are bounded, single-link,
strict JSON/UTF-8 and flushed/rechecked before reconciliation. The persistent
guard uses `flockSync(..., 'exnb')` for the whole asynchronous transaction;
its descriptor/path identity is checked at subsequent I/O boundaries and the
descriptor closes on exit. No PID or stale-lock reclamation is used. Directory
and file publications reuse the source installer's fsync/read-back pattern but
never its missing-state-as-empty behavior or release selector.

Write/flush/rename/read-back uncertainty retains the exact intent, prospective
installation UUID, staged bytes and anchor. A complete matching stage can be
reconciled by an explicit retry of the same intent. Partial/truncated stages,
unmarked partial anchors, foreign files and unknown index entries remain recovery;
there is no recursive deletion, truncation, rollback or implicit migration.
Inspection of a known prepared operation explicitly reports recovery. A
`not-recorded` response refers only to an exact UUID in a verified index; it is
not application absence or permission to replay. Linux profile generation commit
and coupled host publication remain t8, so a reserved record is not a usable sc1
binding or application capability.

Limits at t7 were 256 operations/anchors and at most 512 operation filenames including
stages. [T8](T8-IMPLEMENTATION.md) adds immutable profile commit/staging files and
raises the filename bound to 1024; the operation/anchor limits remain 256.
Records remain bounded to 64KiB with canonical bounded paths. Native guard acquisition,
future record capacity and derived path bounds are checked before creation. No
capacity overflow silently removes evidence.

Self-check corrected stale mount-number persistence, mutable inspection inputs,
guard replacement at I/O boundaries, conflicting operation IDs for the same
profile/generation, orphan staged/anchor entries and overwritten read-back
evidence. It also distinguished initial emptiness from a later application's
ownership of an already reserved anchor.

The integration tests run actual Linux ext4 file/descriptor, fsync/rename and
native lock operations in private home fixtures. Their owner port and filesystem
UUID policy are synthetic; they prove persistence behavior, not Windows/WSL
qualification, installer signatures or actual cross-boot observation. Tests cover
initial empty markers/no product-store opens, legacy/partial/link/denied/foreign
context refusals, exact retry and target fencing, explicit sharing, every exposed
publication interruption, kernel contention, capacity-before-effects and caller
mutation. The fixture cleanup verifies its own root identity before removing only
that test's files. No user's distribution, VHDX, stores or active metadata is
modified. Final WSL owned-runtime and native fault qualification remain t16/t17.

The kernel lock lifetime follows the documented
[Linux `flock` open-file-description contract](https://www.man7.org/linux/man-pages/man2/flock.2.html).
All new public sc1 shapes remain unchanged; the enrollment index/records are
internal. No per-task BUILD approval is requested.

Final focused validation passed all 48 cases across seven WSL files, including all
11 t7 integration cases, with no skips/cancellations and confirmed coordinator
cleanup. The [source/native-persistence evidence](../evidence/s1-t7-source-validation-2026-12-07.json)
records exact input hashes, runtime, per-file results and cleanup. These are Linux
development results; no Windows/WSL qualification is relabeled from them.

Registered validation passed all three acceptance checks, typechecking and all
11 mapped cases. The [registered gate](../evidence/s1-t7-registered-gate-2026-12-07.json)
retains exact commands and case results. The cumulative BUILD remains open.
