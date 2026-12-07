# S1 t5 — read-only Linux identity and capability preflight

The fixed Linux bootstrap now observes actual credentials, passwd home, kernel,
architecture, OS release/glibc, boot and ext4 root identities. The TypeScript
caller requires a closed, bounded Linux report matched to the selected Windows
SID/registration, Linux account, immutable expected profile and all five roots.
Raw Linux JSON no longer passes through `WslHostObservationProbe` as a successful
observation. These are observations; genuine t3 authority still brackets dispatch
and nothing returned here admits an application.

| Boundary | Implementation and ownership |
| --- | --- |
| Native Linux entry → WSL detection | Kernel release and both proc markers are inspected independently of hints. Hints increase suspicion; missing observations cannot admit native Linux. Detection does not install, enroll or select an application runtime. |
| Authenticated Windows owner → Linux probe | Fixed script bytes and a fixed sibling context helper; argv contains bounded data-only proposals. Prepared script policy pins exact profile and helper bytes. Unprepared source refuses. T9 packages/retains all corresponding assets and supplies real trust. |
| Linux probe → independent Windows challenge → explicitly selected Linux | A measured C# helper re-observes the token/registration/backing through native APIs, verifies fixed WSL/service/kernel/config images, then returns a nonce-bound root/mount-namespace/boot/credential observation from the explicitly named distro/account. The Linux caller compares it to its own actual context. |
| Linux root proposal → retained descriptors | Walk all ancestors without following links; compare actual mount IDs, devices, ext4 driver magic and UUID read through an opened directory. Refuse foreign/nested/bind mounts. Missing state/runtime/source/build paths are reported through an existing ancestor and are never created. |
| Validated roots → private capability fixture | Create only a fresh random private child beneath the verified fixture root. Exercise Unix socket/peer credentials, SO_PEERPIDFD, flock exclusion, rename, fsync and no-follow behavior. Run only the measured existing source actor's fixed preflight for process prerequisites. Close and verify owned fixture entries before reporting success. |

Bootstrap Python runs with `-I -S -B`, excluding user import hooks and bytecode writes.

The stock-kernel profile uses exact release/build strings plus pinned packaged
kernel and service bytes, refuses custom-kernel configuration, and binds exact
`.wslconfig` content or absence. It does not claim hardware attestation against
a compromised host/kernel. The initial filesystem profile deliberately refuses
additional ext4/bind layouts pending qualification.

The analyzer found partial process/helper candidates and no complete WSL preflight.
Its broad retrieval was dominated by unrelated historical fixtures; source reads
confirmed the source actor's narrow `preflight` is usable without its lifetime
operations. Managed-temp allocation/removal APIs are not invoked.

Source validation passed all 32 focused t1–t5 cases with no skipped/cancelled case;
the seven affected cases were rechecked after the final proposal cleanup.
The final focused recheck also tested that replacing a fixture entry preserves
the replacement and prevents a positive cleanup result. Kernel/proc/hint detection,
closed schemas, profile/context mismatch and synthetic mount-topology negatives
are covered. The native POSIX primitives run on Linux; other platforms explicitly
skip that Linux-specific case instead of reporting an unexecuted pass.

Native Windows/WSL development evidence records Windows build 26300.9974, WSL
3.0.5.0, stock kernel 6.18.58.1-microsoft-standard-WSL2, Ubuntu 24.04.5 LTS,
glibc 2.39 and subhoghosh UID/GID1000. Full preflight completed in 3070ms;
forged/removed distro hints still used the independently verified real context.
Missing interop, wrong user/home/Windows owner, host-mounted paths, symlink
ancestors, wrong helper digest and an unadmitted kernel all refused before fixture
writes. Both current Windows and Linux development fixture roots were removed.
The compiler's CS0162 warning comes from the fixture's constant absent-config
profile; it is retained in evidence. Earlier development-driver failures remain
recorded locally and are not presented as product or qualification results.

The first registered gate passed tests/typechecking but rejected two integration
checks: the authenticated entry omitted the Linux proposal, and the helper path
was passed in Windows syntax. The correction forwards a bounded data proposal
through the native root and signed entry, maps the owner's fixed helper path to
the admitted `/mnt/<drive>/` layout, and includes/retains the actual context helper
in the authenticated asset inventory. The bootstrap now verifies all six named
assets; old incomplete inventories fail closed. T9 supplies release-owned outputs
and trust rather than implementing this request plumbing later.

The prepared full signed fixture is
`scripts/__tests__/fixtures/wsl-preflight-signed.py` with its Linux helper. It
compiles the actual Windows images, prepares a fresh private Linux source-actor
and five roots, signs the actual complete inventory using an ephemeral test
issuer, and calls the real root with the actual prepared Linux probe. Its default
run honors existing OS policy. The native default-policy check authenticated the
assets but refused both `.ps1` files because scripting is disabled; both current
fixture roots were removed. The user requires the implementation to work under the current policy.
ISSUE-1d8d3c283e67856d now tracks removal of script-hosted orchestration from the
native bootstrap. That ISSUE was approved and its implementation now passes the
full positive and negative native checks recorded below. No policy exception was
used for the corrected T5 fixture and no persistent policy change was made.

This remains development proof, not release-owned packaging, enrollment,
production activation or the full replacement/timeout/fault matrix. T16/T17
remain required on final owned bytes. The first registered failure is historical;
the corrected T5 validation now passes all acceptance checks and mapped tests.

The ext4 UUID probe uses the existing read-only kernel operation documented in
[Linux's ext4 ioctl implementation](https://github.com/torvalds/linux/blob/v6.6/fs/ext4/ioctl.c),
with its ABI checked against the local Linux UAPI header. No block-device reads,
elevation or raw volume modification are required.

Cumulative BUILD approval remains deferred until all seventeen S1 tasks and their
required qualification cases are built and validated, as instructed by the user.

T4’s signed bootstrap regression also passed after the observer/library changes:
positive observation 10344ms, authentication-stall refusal 10049ms, all signature/role/lane/byte/policy negatives refused, and current fixture cleanup confirmed.

After the six-asset/request-wiring correction, the existing authorized T4
authentication fixture also passed: positive 7436ms, authentication stall refusal
11817ms, signature/role/lane/byte/policy negatives refused, current fixture cleanup
confirmed. Its Linux stub remains authentication-only; it does not substitute
for the prepared full T5 positive test.


The user-approved policy correction is tracked by ISSUE-1d8d3c283e67856d.
The native root now owns fixed orchestration directly and uses no PowerShell
runspace or script-text evaluation. All six signed inventory assets remain checked
and retained, including compatibility script bytes; those scripts are not executed.
The actual full signed preflight passed under unchanged default policy and an
explicit Restricted process scope. The first native correction run completed in
5769ms and 761ms respectively, refused tampered assets/invalid signatures/wrong
role/lane/context, and confirmed removal of both current fixture roots. The default
policy snapshots remained Undefined at every scope. These are development results,
not whole-Story delivery or final native qualification.

Final native verification completed default, Restricted and warm observations in
6227ms, 648ms and 703ms respectively. A 20-second injected authentication stall
refused in 10783ms; signature, asset, purpose/lane and context negatives refused.
Both current fixture roots closed and all five policy scopes remained Undefined.
All 32 focused source cases passed with coordinator cleanup confirmed. Independent
Node decoders and RSA verification checked the native reports and inventory.
The standalone correction's registered validation passed five checks; corrected
T5 validation passed all four acceptance checks, typechecking and three mapped
test cases. See [the corrected gate](../evidence/s1-t5-corrected-registered-gate-2026-12-07.json)
and [the standalone correction evidence](../../../standalone/run-authenticated-wsl-bootstrap-under-default-E202612071d8d3c28/evidence/native-default-policy-proof.json).
