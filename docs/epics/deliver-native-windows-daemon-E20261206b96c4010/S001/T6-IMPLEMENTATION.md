# S1 t6 — private Windows profile metadata

`src/native/wsl-environment/profile-store.cs` supplies the Windows persistence
primitive inside the fixed authenticated native bootstrap. The Linux-owned
TypeScript `wsl-host-profiles.ts` supplies closed command/result codecs and a
trusted owner port, without opening host files or requiring host Node. Real
packaged owner composition remains t9. This is host metadata; t8 must reconcile
the Linux enrollment owner before returning a usable binding.

| Relationship | Direction, ownership and cardinality |
| --- | --- |
| Current Windows SID → local profile root | One fixed root, owned by that token SID with a protected current-user-only DACL. No request/environment root override. |
| Root → named profiles | At most 256 explicitly initialized profiles. Case-sensitive IDs hash to local directory names; no default profile or adoption. |
| Profile → enrollment operations | At most 256 immutable operations in a bounded journal, with at most one uncommitted intent. Enrollment UUID lookup is within the named profile. |
| Pending operation → intent/binding candidate | Exactly one expected prior generation, sc1 intent and prospective binding, with a domain-separated canonical digest. Pending state is not active. |
| Committed profile generation → installation UUID | Exactly one installation per generation. Different profiles can reference the same installation with independent generation counters. No Linux installation is created by this primitive. |

The signed root now requires inventory operation `s1-fixed-v1`, replacing the old
observation-only inventory scope. It still requires the installer role, immutable
inventory digest, actual signature verification and all six retained assets.
Old inventories refuse the expanded image. No application authority is added.
The fixed public arguments are `profile-v1 warm|cold`; a bounded canonical JSON
request travels on stdin under the existing supervised worker deadline/job. The
worker uses the same raw stream for its ASCII ownership gate and UTF-8 request,
so buffered text readers cannot lose prefetched payload bytes. Dispatch selects
the operation verb separately from distribution names.

Each directory component opens relative to its retained parent after the drive
root. Native handle queries reject reparses, foreign filesystem layouts, unstable
identities, non-current owners, inherited/non-private DACLs, hard-linked files and
delete-pending files. The initial metadata profile admits fixed local NTFS only.
Retained ancestor handles exclude deletion; native identities and security are
rechecked around publication. The zero-length guard is retained and locked with
fail-immediately `LockFileEx`; missing/foreign guards are not recreated. The shared
guard serializes the root's transactions, while generation comparisons remain per
profile. There is no PID-based ownership inference or stale-lock theft.

New directories are populated through private native create-only handles, their
files flushed, then published through `MoveFileExW(MOVEFILE_WRITE_THROUGH)` and
identity read-back. Existing profiles append to a bounded hash-chained journal
under the guard. Its commit frame is the logical active pointer; no replaceable
active filename or second release selector exists. Native write-through handles,
`FlushFileBuffers`, exact read-back and final handle/security checks precede a
positive result. Reads also flush when reconciling complete but unacknowledged
frames. Partial tails block further writes, preserve bytes and return recovery
inspection with no active binding. Failures never truncate, roll back or delete
records. Response capacity, including the eventual committed response, is checked
before persisting a new pending record.

An exact pending retry joins only identical data. A commit compares the UUID,
pending digest and expected prior generation. An exact commit retry joins only
while that committed generation is current; a later generation fences it. A
failed write/flush/read-back or directory-publication acknowledgement remains
failure even if bytes may have reached disk. Inspection requires the exact
enrollment UUID and cannot grant Linux enrollment or application admission.

Self-check found and corrected operation/distribution-name confusion and the
possibility of preparing an operation whose later response exceeded the wire
bound. The final native fixture includes both regressions. Other constraints are
checked against native NTFS behavior and strict TypeScript decoding, rather than
inferring Windows behavior from POSIX filesystem tests.

Native development and registered validation results are recorded separately in
the linked evidence/BUILD/TESTS records. The recorded-native TypeScript case
verifies current source hashes, exact native cases, cleanup, cross-language
canonical digests and native result decoding; it does not rerun Windows on the
Linux coordinator. The signed fixture additionally compiles a private test root
into a synthetic-issuer image and exercises genuine authentication and the public
stdin path. It cannot qualify the release or authorize production.

See the [native implementation contract](../../../../src/native/wsl-environment/README.md)
for the fixed operations, bounds and Windows API references. Final packaged-image,
crash/power-loss and replacement qualification remain t16/t17; Linux anchor
reservation, coupled publication, application lifecycle and destructive cleanup
remain outside t6. Cumulative S1 BUILD approval stays deferred until all seventeen
tasks are built and validated.

Final development verification passed 37 native profile checks in 3339ms, including
real ACL/junction/hard-link refusals, lock exclusion, per-profile generation fencing,
publication acknowledgement loss, partial-tail retention and pre-effect response
capacity refusal. The signed root completed profile initialize/prepare/commit in
193/198/185ms, refused deletion/oversize input and kept a distribution named
`profile-v1` on the observation path. Full signed observations passed at
8886ms default, 693ms Restricted and 675ms warm; an authentication stall refused
at 12071ms. All five policy scopes remained Undefined, and both current Windows
and Linux fixture roots closed. The owned Node 22.22.1 coordinator passed all
37 focused source cases across six files, with no skipped/cancelled cases and
confirmed cleanup.

Evidence: [native profile cases](../evidence/s1-t6-native-profile-development-2026-12-07.json),
[signed root journey](../evidence/s1-t6-signed-development-2026-12-07.json),
[independent RSA/codec checks](../evidence/s1-t6-independent-checks-2026-12-07.json)
and [source validation](../evidence/s1-t6-source-validation-2026-12-07.json).

Registered validation passed all three acceptance checks, typechecking and all
five mapped source/evidence cases. The [registered verdict](../evidence/s1-t6-registered-gate-2026-12-07.json)
retains the exact checks and commands. No per-task BUILD approval is requested.
