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
