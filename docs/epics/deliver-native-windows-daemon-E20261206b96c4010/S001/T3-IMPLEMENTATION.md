# S1/t3 — WSL authority verification

This implementation follows approved S1 LLD r2 and PLAN r1. The user clarified
on 2026-12-07 that the cumulative BUILD is approved after the entire Story is
built and validated. Tasks continue through implementation and registered
validation without intermediate BUILD approval.

`src/shared/wsl-runtime-admission.ts` retains the exact original sc2 payload
interfaces. `WslAdmissionVerifier` adds private verifier inputs and results;
these are not new daemon IPC or IDE contracts. The verifier has no application
entry-point callers yet. Bootstrap/probe/enrollment owners and guarded entries
are later S1 tasks; this implementation does not establish native support.

| Producer / owner | Consumer / relationship | Cardinality and boundary |
| --- | --- | --- |
| Authenticated source or managed release owner | One verifier instance receives its pinned Ed25519 public root, current authority reader and actual artifact-verification methods. | Exactly one lane/root per instance, matched to its floor store and measured policy. Ports are trusted in-process dependencies, never request-body functions or grant-supplied public keys. |
| Root issuer | A signed `wsl-authority-trust-v1` record delegates three distinct role keys and current minimum sequences, with monotonic epoch and revocations. | Exactly one key per installer/qualification/production role; key ids and public keys are distinct. Freshness uses the existing five-minute release fence bound. No private key creation/signing exists in product code. |
| Existing bootstrap owner | Verifier authenticates a fixed installer grant and invokes actual installer/runtime inventory verification. | Selection may be unenrolled and has no application payload or daemon. Only prepare/observe/enroll/status/install/recovery controls are admitted. A digest/ref alone is not proof. |
| Qualification signer and private anchor owner | Verifier checks the existing exact qualification payload plus a signed wrapper's context and lane. | Enrolled installation, generation/profile, physical environment, measured artifact/policy and private harness/namespace must match the independent current observations. Only qualification-purpose anchors admit this role. |
| Production signer | Verifier checks the existing exact activation payload, distinct key/domain and production-purpose anchor. | Same immutable measured subject/policy; the authenticated activation names a delivery receipt digest. S1 does not validate S8's approval/publication ledger or issue that signature. Fixture authority/evidence cannot substitute. |
| Independent live prober | Context/environment/anchor observations are compared before and after actual artifact verification. | Signed context includes profile/generation, while t2's stable physical fingerprint excludes routing/boot. Boot, current binding/anchor and complete observations must still match during admission. The current operation is captured before awaits. |
| Bootstrap-owned private Linux floor directory | One `WslAdmissionFloorStore` serializes all admissions for one lane/root. | Initialization is explicit and only for a new empty owned directory. Admission never recreates absent/corrupt state. Linux descriptor-relative reads/writes, private ownership/modes and a retained root descriptor protect publication. The existing retained-process run-file guard supplies exclusion. |

Authority and grant wires are closed records. Both use strict t1 lexical checks,
canonical sorted-key JSON, canonical base64 and Ed25519 signatures. Signing bytes
are UTF8(`insrc.wsl.<trust-or-role>-authority.v1` + NUL + canonical payload).
These domains are separate from native release domains and from t2's external
**hash** domains. The private signed grant wrapper binds version, lane,
authority id, role key id, exact selection/enrolled context and the original sc2
payload. The installer payload additionally binds fixed bootstrap artifact,
environment, policy and sequence without depending on an installed application.

The measured policy is a closed record containing version 1, domain
`wsl-admission-policy-v1`, lane, authority id and the fixed ordered three-role
catalog. Its exact bytes are SHA256-bound to the execution subject and grants.
There is no post-test enable/success flag. Role grants and current authority
records remain external to the execution subject. Adding production authority
does not rewrite policy or relabel qualification evidence.

The separate floor record binds its WSL domain, lane and root id. It retains the
highest authenticated trust epoch/digest and observation time, cumulative revoked
key ids, and independent per-role minimum sequence/highest admitted
sequence/envelope digest. Authenticated revocation/floor observations are made
durable even when the requested grant subsequently fails. Later metadata cannot
lower a retained minimum, undo a revocation, replace an epoch's bytes, lower an
admitted sequence or reuse its sequence for different signed bytes. Exact retries
are allowed only after fresh authority, context and actual artifact verification.

Publication writes and syncs a pending intent, writes/syncs a replacement floor,
renames and syncs its directory, then retires/syncs the intent before a positive
decision returns. A retained pending/replacement file, failed flush, unavailable
reader, expired authority, unsafe file/root, clock rollback or unprovable state
refuses. Recovery is explicit work for the owning bootstrap/controller; this
verifier does not guess that an interrupted publication committed. It neither
opens user stores nor rewrites existing Linux/Darwin floor formats. Private
floor ownership is a local trust assumption; it does not make a controlling
account's filesystem tamper-proof.

A returned decision is an observation at a particular instant, not serialized
execution authority. Later entry adapters must use its captured operation and
retain/revalidate the native context/ownership at the protected boundary. S2's
lifetime capabilities, S3 transport and S8 finalization are not imported here.

Independent Python/OpenSSL fixtures in
`src/assets/wsl/wsl-authority-v1.vectors.json` pin public test keys, canonical
frame hashes and genuine signatures for every role and the root. Tests derive
only synthetic fixture private keys; no production key is provided or generated.
Tests cover signature/role/lane separation, full application mode families,
installer independence, changed context/runtime/fixture identity, durable
revocation and sequence floors, equivocation, current-authority changes during
verification, interrupted publication, missing/unsafe/symlinked state, concurrent
exclusion, dependency/operation capture and exact retry. Existing native release
trust and bundle-floor tests run unchanged alongside t1/t2 regressions. Live
Windows/WSL qualification and real owner integration remain later work.
