# T9 authenticated S1 bootstrap

T9 supplies the fixed Windows/WSL bootstrap owner and `observe`, `enroll`,
`verify`, and bootstrap-only `qualify` operations. It needs neither host Node
nor an installed application/daemon. The Windows entry is the authenticated
native installer root, not a Windows-native daemon. No WSL production support
or activation flag is introduced. T10–T17 and whole-Story BUILD approval remain
separate gates.

## Ownership and boundaries

| Owner | Owned resources and relationships | Protected boundary |
| --- | --- | --- |
| Native Windows parent/worker | One kill-on-close Windows job per invocation; retained root image and signed fixed assets; explicit distro/user/UID; retained registration/backing observation; fixed Linux client | Authenticates before Linux code dispatch; rejects caller commands, roots, keys and app operations; public closure requires Linux receipt/client exit plus empty Windows job |
| Fixed Linux Python monitor | One private cache under actual passwd home; retained native ext4/UID/path observations; serial provisioner and owned Node children | Verifies pinned assets/archive and complete payload; starts only fixed authenticated code; pidfd/wait closure precedes its receipt |
| Owned Linux Node entry | Actual measured payload/runtime; real sc2 verifier; fixed native observation/profile/trust/artifact ports | Fresh role signatures, revocation/sequence floors, environment and physical-byte checks protect each T8 transaction boundary |
| Independent bootstrap authority registry | Each `(lane, authorityId)` has one durable registration and one floor directory outside application state | Registration precedes directory creation; missing/partial registered floors require recovery, never reinitialization |
| T8 Windows profile and Linux anchor stores | Existing recoverable two-owner transaction; one fixed intent/profile; qualification state is beneath its owned UUID namespace | Exact intent/generation/readback; create-only initialization; committed metadata is not application admission |

The native parent authenticates the base and environment inventories, then sends
the measured Python image through a fixed SHA-pinned trampoline. The same Python
buffered stdin carries subsequent records. The monitor prepares/verifies the
payload and release-owned Node/npm, starts the bundled Node owner, and relays only
the four fixed private owner operations. Header and data are separate canonical
LF records, each bounded at 64KiB. Native writes explicitly flush after the
launch record and every reply, including small trust responses.

The Node result starts with `actorsClosed:false`. The monitor waits for actual
Node/provisioner closure and `ECHILD`, then emits its separate receipt. It resets
inherited `SIGCHLD` ignoring, and discovery through the kernel children list
does not authorize a signal: `waitid(P_PIDFD, ..., WNOWAIT)` must independently
confirm the opened pidfd is still its child before signaling it. The Windows
parent marks public closure only after its own job/client checks. A timeout or
uncertain closure never produces successful completion.

## Packaging and immutable policy

`scripts/package-wsl-environment.mjs` reuses `copyNodeRuntimeAssets` and the exact
offline `provision-node-runtime.sh`, archive verifier and runtime store. Build
with Node 22.22.1 first. The builder consumes build-owned policy/public keys,
authenticated base assets/inventory, the pinned official Linux-x64 Node archive,
the actual actor ELF and the RSA signing owner. It emits the measured Linux
payload, a complete separate file manifest, a fixed Python image, the separate
environment inventory/signature, and prepared C# compilation inputs. No private
key is embedded in the output. Public runtime asset filenames are preserved.

The base six-asset observation/profile inventory does not implicitly authorize
Node execution. The additional environment inventory is independently pinned
in the native root and RSA3072+ verified with domain
`insrc.wsl.environment-inventory.v1`. It binds the base inventory, lane,
installer role, fixed operation/version, Node22.22.1/Linux-x64/archive SHA and
the four exact environment assets. The external sc2 installer grant binds the
actual compiled native root hash. Current trust and grants remain outside their
own execution subject.

The Linux bundle contains the fixed ESM entry, frozen policy, existing runtime
assets, measured actor and minimal fs-ext runtime dependency. Complete actual
enumeration, file bytes, modes and ownership must match the signed manifest.
The cached Node/npm distribution is compared with a freshly verified pinned
archive before any environment-tool code runs. A mutable local inventory alone
is insufficient. No ambient Node/bash or missing-asset fallback is available.

The probe's packaged actor location is a strict build-time home-relative name
containing its SHA, resolved beneath the actual passwd home. The original exact
build-time actor-path form remains compatible with raw development fixtures.
Neither form permits a request-selected executable.

## State and refusal behavior

Preparation is under `~/.insrc-wsl-bootstrap-v1`; cache registration/identity
receipts are outside the cache so deleting a registered cache cannot silently
reset authority state. Payload objects, helpers, work namespaces and authorities
have fixed bounds. Unknown, empty unmarked, missing or partial registered state
is retained and refused; there is no purge, TTL adoption or reset operation.
Qualification uses a fixed UUID work namespace. Production enrollment can name
only canonical `~/.insrc`, and cannot adopt legacy application contents.

The floor guard retains its dead-owner quarantine evidence locally. Its recovery
sink does not append to an existing user's application daemon log. Other native
daemon users of the shared guard retain their existing logging behavior.

Native JSON now handles bounded arrays needed by manifests/observations, while
the exact profile command/selection validators remain closed. String decoding
rejects unpaired Unicode escapes before a general serializer could normalize
them. The parent preserves a worker's bounded refusal rather than mis-decoding
it as a successful full result.

`qualify` reports `scope:bootstrap-only`, with application/native qualification
unavailable. It does not issue a grant, sign evidence, invent a final application
execution fingerprint, or enable production. Its isolated bootstrap anchor is
not a substitute for later final-harness/application qualification.

## Evidence and limits

Actual Windows development evidence is recorded separately from source fixtures.
The development issuer is ephemeral and has no release/production authority.
The current native NTFS regression has 217 cases, including all 87 interruption
occurrences in fault and cancellation modes (174 runs), confirmed fixture cleanup
and unchanged canonical vectors. The strict codec/small-frame regression has
26 cases, including delivery of the actual native writer's small reply before
EOF or a larger write. Historical failed/masked/time-limited runs are retained;
they are not relabeled as successful qualification.

The final native package matrix and its source hashes, immutable inventories,
public authorities, operation/refusal results and limitations are recorded in
the T9 development evidence. The controller checks matching job IDs and transfer
hashes. All policy scopes remain unchanged/default; explicit Restricted child
policy is also exercised. Host Node is absent in the actual Windows guest.

Full application/native inventory, workloads, actual reboot/termination matrices,
final packaged-entry qualification and production activation remain T10–T17 and
later Epic work. No automated design/code review endpoint is used; registered
task validation and the final whole-Story human BUILD gate still apply.

Evidence: [packaged Windows/WSL development run](../evidence/s1-t9-packaged-native-development-2026-12-08.json)
and [current native profile regression](../evidence/s1-t9-native-profile-development-2026-12-08.json).
The former covers the final package's four operations, 18 refusals and actual
cached-runtime corruption/refusal/restoration. Its 26-case codec subrun used
identical C# source in an earlier package and is explicitly scoped accordingly.
These records are development evidence, not production/native qualification.

Final focused run `993bfde3-9a90-4211-a977-cde955716914` rebuilt/typechecked
with owned Node 22.22.1 and passed 90 tests across 11 files: zero failures,
skips or cancellations, confirmed child cleanup and no input/output drift.
The recorded-evidence case rechecks public signatures, current source hashes,
subject/operation identities, negative outcomes and fixture restoration; it
explicitly does not rerun Windows. Registered T9 validation follows this commit.
