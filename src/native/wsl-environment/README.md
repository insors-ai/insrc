# S1 Windows registration observation (t4)

`observer.cs` is the fixed read-only Windows worker used by the S1 host
bootstrap. It does not execute Linux code, install a distribution, enroll an
installation, open application stores or grant application admission.

The worker must run in its own x64 process. An actual Windows PowerShell 5.1
session returned `0x80070542` when calling the WSL configuration API directly;
a separate process initializing COM security with impersonation and static
cloaking succeeded for the same registration. The worker initializes that
security before calling `WslGetDistributionConfiguration`. That API supplies
mode/default UID/flags, not a registration GUID.

The fixed arguments are `observe-v1` and the canonical base64 encoding of a
UTF-8 distribution name. The worker discovers the current token SID and exact
per-user registration, refuses case aliases/duplicate names/unknown layouts,
and retains the registration and no-follow backing/ancestor handles. V1
supports local fixed-drive `ext4.vhdx` registrations only. The first bounded
UTF-8 JSON line has phase `before`. After the owner sends exactly
`recheck-v1\n`, the worker reopens/recompares registration, mode, UID, flags,
backing and parent identities and returns phase `after`. `close-v1\n` closes
without a positive final observation. The retained registry handle is checked
for deletion; ordinary volatile registration last-write time is not a stable
identity. All handles close on normal/error exit. An observation is data, not
an enrollment binding or an execution capability.

`bootstrap.cs` is the independently trusted Windows entry root. Its public key,
lane and exact inventory digest are fixed build inputs, never request fields.
It verifies a domain-separated RSA/SHA-256 signature (3072-bit or stronger), a
closed ordered asset inventory, no-follow paths and exact bytes for the worker,
library, entry, fixed Linux probe and fixed system WSL executable. Open handles
exclude writers/deletion while the operation runs. This authenticates code;
it does not replace Linux Ed25519 admission grants, current authority floors,
qualification or production activation. The root excludes itself from its asset
inventory to avoid a self-reference; its own initial trust belongs to the
release/installer owner.

The sealed `SignedBootstrapAssetsV1` has a private constructor and is created
only after that verification. `scripts/wsl-environment-entry.ps1` supplies the
concrete PowerShell owner from that object. Default owner methods still refuse;
JSON, a digest, an AdmissionRef or an `authenticated` boolean cannot construct
the signed owner. T9 packages the fixed outputs and provisions real public
trust inputs; verification and the concrete owner are implemented here.

The public native root supervises a separate worker in a kill-on-close Windows
job. The worker waits for assignment before authentication or child launches.
The outer deadline covers synchronous authentication, asset reads, assembly
loading, PowerShell initialization and probe execution. Initial managed-runtime
startup is charged using the current process's OS creation time, followed by
monotonic timing. Timeout/failure produces bounded versioned unavailable JSON;
positive output waits for the Windows job to become empty. This is transient
probe supervision, not the later daemon/controller lifecycle implementation.
Normal PowerShell authorization remains active; the root does not disable
execution policy. Child environments exclude loader and module overrides.

The native root accepts an optional sixth canonical-base64 argument containing
only the bounded Linux root proposal. It forwards this through the signed entry
to the probe; fixed code paths and the immutable policy remain outside that data.
The owner runs one operation in an isolated PowerShell utility and configures
`Console.InputEncoding` as UTF-8 without a preamble before reading a request.
.NET Framework `Process` otherwise writes a BOM when it creates redirected
stdin, even when subsequent writes use `BaseStream`; the library refuses an
unqualified input encoding rather than changing a caller's console state.

The library uses only the fixed system `wsl.exe`, an explicit distribution and
non-root account, fixed `/bin/sh -s` bootstrap dispatch and individually quoted
arguments. It clears child environments before applying fixed Windows system
coordinates, transports byte frames without permissive JSON parsing, and owns
the worker/client processes under a 15-second warm or 120-second cold budget.
It never terminates a distribution to hide an uncertain client/probe lifetime.
The Linux probe must implement its own bounded read-only work and strict current
identity checks (t5/t9); closing a Windows client alone does not prove Linux
actor closure. Unconfirmed Windows processes/streams remain retained rather
than being labeled closed.

Development probes established one real registration/UID and an initial
before/after observation with malformed-name refusals. They do not establish
signed bootstrap admission, registration replacement/reparse fault coverage,
private enrollment, native closure or t16/t17 qualification. The focused source build and all 29 relevant tests passed. Fourteen native
argument round trips, malformed-name refusal, the default-owner refusal and
no positive output after a synthetic cleanup failure passed in Windows. These
use synthetic owner ports and do not establish signed packaging or t16/t17
qualification. Registered t4 validation is recorded separately. The worker source is
not yet shipped by runtime packaging. Compilation during development does not
add a compiler requirement to the installed host; t9 must package the exact
built and authenticated worker image.

## Linux preflight and independent context challenge (t5)

`scripts/wsl-environment-probe.sh` is a fixed, authenticated source template.
T9 freezes its exact policy and ships the prepared bytes. The unprepared template
returns unavailable. Python is the existing system bootstrap tool (`/usr/bin/python3
-I -S -B`), not an application runtime; no host or preinstalled Linux Node is needed.
The script clears ambient loader/module settings, reads kernel/proc markers even
without WSL hints, verifies actual non-root UID/GID/passwd home, and parses OS
release as data. It never sources an environment/OS-release file.

Arguments are fixed `observe-v1`, expected UID, base64 Windows-before frame,
base64 data-only Linux root proposal, and the fixed context-helper path supplied
by the authenticated host owner. The proposal has exactly `version`, `user`,
`home` and `roots` (state/runtime/source/build/fixture).
It cannot supply policy, a command or a code digest. `wsl-environment.ps1`
constructs the helper path beside its authenticated observer; the prepared Linux
policy independently pins its exact digest. The native bootstrap includes and retains this
helper in its authenticated six-asset inventory before dispatch; T9 packages
those built outputs and composes direct Linux entry paths; standalone probe output is data, never admission.

No-follow directory descriptors, actual mount IDs/device numbers, `fstatfs`
and the read-only ext4 UUID ioctl establish each root's identity. Missing install
roots are observations of their existing pinned ancestor, not directory creation.
The initial profile accepts the selected distro's primary ext4 root and refuses
additional/bind/foreign mounts and nested mounts inside a requested root. It
validates all roots before writing a fresh private capability fixture. Socket
connect/accept, kernel peer credentials and SO_PEERPIDFD, independent flock descriptions,
rename/inode continuity, file/directory fsync and no-follow refusal are exercised.
Only the existing source actor's fixed `preflight` runs for process capability
availability; t5 adds no daemon/controller lifetime or signaling implementation.
Cleanup checks identities of its created entries and emits no positive observation
on uncertain closure or changed roots. It never opens stores or pressures a volume.

`context-probe.cs`, compiled with `observer.cs` and the ContextProbe entrypoint,
provides an independent interop challenge. It uses no PowerShell or host Node.
Its fixed inputs pin system WSL, the observed MSI service layout, packaged stock
kernel and exact `.wslconfig` bytes/absence. Custom kernel overrides refuse.
Unknown layouts/versions remain unavailable. It retains native Windows token,
registration/backing observations and challenges the explicit distro/account with
a fresh nonce. Returned Linux mount namespace, root device/inode, boot and actual
credentials must match the observing process; WSL environment hints cannot make
that comparison pass. A separate Windows job/watchdog covers synchronous native
observation and closes the probe's Windows children before positive output.
It never terminates a distro or accepts a command string from a request.

The TypeScript decoder validates a closed 32KiB observation against immutable
expected profile/root data and the sc1 selection. `WslHostObservationProbe`
requires this decoder between its existing genuine t3 installer checks, instead
of returning arbitrary Linux JSON. It does not promote qualification/production.

Development fixture `scripts/__tests__/fixtures/wsl-linux-native-driver.py` runs
only when explicitly supplied prepared test images/source bytes. It uses a fresh
private Linux home directory and synthetic per-run policy, compiles the unchanged
source actor, exercises positive/refusal cases and removes that current fixture
after successful closure. Its outputs do not qualify a product or grant support.
T9 packaging and t16/t17 complete native fault/owned-runtime qualification remain
required; normal bootstrap imports continue to honor OS script policy.
