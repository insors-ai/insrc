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
only after actual verification. The compiled root owns the fixed observe sequence:
retained observer before/after frames, authenticated Linux probe bytes through the
fixed system WSL executable, explicit distribution/non-root account and independently
measured context helper. It never creates a PowerShell runspace or evaluates
PowerShell text. The root requires no PowerShell SDK/runtime to compile or run.
The two legacy PowerShell files remain authenticated compatibility assets; they
are not executed by this entrypoint. T9 packages the outputs and real trust inputs.

The public native root supervises a separate worker in a kill-on-close Windows
job. The worker waits for assignment before authentication or child launches.
The outer deadline covers synchronous authentication, asset I/O and native probe
execution. Initial managed-runtime startup is charged using the current process's
OS creation time, followed by monotonic timing. Timeout/failure produces bounded
versioned unavailable JSON; positive output follows probe/asset closure and an
empty Windows job. This is transient probe supervision, not the later daemon or
controller lifecycle implementation. Child environments allow only Windows system
coordinates; no execution-policy setting is read, copied or changed by the root.
OS application controls continue to govern its executable launches normally.

The native root accepts an optional sixth canonical-base64 argument containing
only the bounded Linux root proposal. Fixed code paths and immutable policy stay
outside that data. It uses the fixed retained observer/context-helper paths and
system WSL image, qualified Windows argument quoting, and `/bin/sh -s` with
individually supplied observation arguments. The native main establishes BOM-free
UTF-8 before opening redirected stdin; controls use exact LF byte frames.

The root preserves the 15-second warm and 120-second cold budgets. It never
terminates a distribution to hide uncertain probe lifetime. Closing a Windows
client alone does not prove Linux actor closure; required Linux/context probes
retain their own bounded observation/fixture checks. Unconfirmed native resources
produce unavailable rather than a positive observation.

## Private host profile metadata (t6)

`profile-store.cs` is compiled into that same independently trusted root. The
signed inventory now requires `operation=s1-fixed-v1`; an old observation-only
inventory cannot authorize the expanded image. Installer purpose remains distinct
from application authority. External measured assets and their verification remain
required even for metadata operations. There is no host Node prerequisite.

The fixed invocation is `profile-v1 warm` or `profile-v1 cold`, with one bounded
UTF-8 JSON request on stdin (at most 64KiB). The parent reads and forwards the
request under its existing job/deadline; operation selection uses the verb, never
the distribution name. The wire has exactly `version`, `operation`, `profileId`
and `payload`. Integers use their canonical nonnegative decimal representation.
The TypeScript `wsl-host-profiles.ts` port encodes and strictly checks these data
messages; the real owner adapter/packaged image is t9.

| Operation | Payload and effect |
| --- | --- |
| `initialize` | Empty payload; explicitly create one empty named profile. Existing or interrupted directories refuse adoption. |
| `reserve-intent` | Exact `expectedGeneration` and sc1 `intent`; durably fence this profile before Linux allocation. Inspection returns the domain-separated intent digest without a binding. Only that exact intent can upgrade to pending; there is no expiry or lock theft. |
| `prepare` | Exact `expectedGeneration`, sc1 `intent`, prospective sc1 `binding`; require next generation, current token SID and identical selection fields. Persist a bounded pending operation; it is not active. |
| `commit` | Exact enrollment UUID, pending digest and expected prior generation. Publish one binding through a committed journal frame. Exact retries join only while that generation is still current. |
| `inspect` | Exact enrollment UUID, including when its operation is absent. Return only the named profile/operation. Partial tails preserve bytes, report recovery and suppress active output. |

The production root is fixed under the current user's LocalApplicationData at
`insrc-wsl-profiles-v1`. Each case-sensitive profile ID hashes to its own directory;
its generation starts at zero and fences only that profile. Multiple profiles may
reference the same installation UUID without comparing their counters. This stores
metadata only, never releases, backend files or a second Linux release selector.
Host commit alone proves no Linux enrollment; the t8 coordinator reconciles both
owners before exposing a usable binding. The intent-only response is distinct
from an absent operation and from a full pending/committed binding. A competing
intent cannot allocate in another Linux namespace while this fence is pending.

Every component is opened without following reparses, relative to the retained
parent handle after the drive root. Native handle queries require local fixed-drive
NTFS, stable volume/file identities, protected current-user-only owner/DACLs and
single-link regular files. Ancestor handles exclude deletion; rechecks bracket
publication. Files are opened through those handles, not a caller-supplied path.
The retained zero-length guard uses fail-immediately `LockFileEx`; contention is
refusal, with no PID lookup, lock-file replacement or stale-lock theft. The shared
guard serializes access but each profile has its own generation fence.

New directories are populated privately, files flushed, then published with
`MoveFileExW(MOVEFILE_WRITE_THROUGH)` and identity read-back. Existing profiles use
a bounded append-only hash-chained journal; the committed frame is the logical
active pointer under the kernel lock. Writes use native write-through handles,
`FlushFileBuffers` and exact read-back before a result. Reads also flush before
reconciling a complete but previously unacknowledged frame. Any failed acknowledgement
remains failure; a partial tail blocks further writes and is never truncated.
There is no profile/record deletion, rollback, implicit selection or migration.
Limits are 256 profiles, 256 enrollment operations per profile, one uncommitted
operation per profile, a 4MiB journal and bounded 64KiB messages. Response capacity,
including a future commit, is checked before preparing a new operation.

These are documented Windows file operations, not a claim of distributed atomicity
or completed power-loss qualification. See Microsoft's
[file caching](https://learn.microsoft.com/en-us/windows/win32/fileio/file-caching),
[FlushFileBuffers](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers),
[MoveFileEx](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexw),
[LockFileEx](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-lockfileex)
and [GetSecurityInfo](https://learn.microsoft.com/en-us/windows/win32/api/aclapi/nf-aclapi-getsecurityinfo)
contracts. Native development fixtures cover actual NTFS/ACL/locking behavior;
t16/t17 still own final packaging, replacement, crash and runtime qualification.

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
required; the native root does not execute compatibility PowerShell scripts or change OS script policy.
