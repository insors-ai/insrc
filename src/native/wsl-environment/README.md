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

`scripts/wsl-environment.ps1` is a library, not an independent trusted entry.
Direct file invocation refuses. Its trusted in-process owner must authenticate
this library before importing it, return an authenticated/private read-only
worker image handle and fixed authenticated Linux probe bytes, and verify the
current system WSL executable/context. Request JSON, a digest, an AdmissionRef
or an `authenticated` boolean cannot implement these ports. Default owner
methods refuse. The actual signed owner and immutable asset packaging belong
to t9; no production implementation of those ports is provided here yet.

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
