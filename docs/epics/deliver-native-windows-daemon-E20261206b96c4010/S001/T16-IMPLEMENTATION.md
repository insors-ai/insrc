# T16 — native Windows/WSL preflight and enrollment

In progress. T1–T15 passed their registered validation; T16 is admitted and has
four retained live enrollment passes. T16 validation, T17 qualification and the
complete Story BUILD approval remain outstanding.

Evidence is in [s1-t16-native-2026-12-12](evidence/s1-t16-native-2026-12-12/retention.json).
It records development fixtures and installer-only authority, without production
support, application admission or a selected daemon payload.

The fresh packaged bootstrap verification passed with confirmed actor closure.
Its Node 22.22.1 inventory is
`405b291f15aeb0ed69a81bc8dda5c69e48e1cf53ec0dd58e00f29d435f2621a5`.
Actual observation records Windows 26300.9974, WSL 3.0.5.0, Ubuntu 24.04.5 LTS,
WSL2 kernel 6.18.58.1, glibc 2.39, the current Windows SID and selected non-root
user, registration/backing identities, ext4 UUID and eleven working capabilities.
The new boot is observed independently; generation is not advanced for a boot.

The measured enrollment fixture uses the real Windows profile implementation,
Linux anchor store, enrollment coordinator and admission verifier. It remeasures
its fixed host images, harness and complete owned runtime during admission.
Its bundle excludes application/store implementations. The existing Python
pidfd/subreaper owner proves ECHILD; the Windows fixture reports the native job's
empty/closed state before a result is accepted.

| Executed case | Observed result |
| --- | --- |
| `fresh-empty/enroll` | One private empty anchor; no payload or release pins; both owners agree. |
| `fresh-empty/retry` | Same intent returns the original installation. |
| `independent-profiles/a1` | Profile A generation one committed. |
| `independent-profiles/a2` | Profile A generation two committed using the same installation. |

All four retained steps confirm Windows/Linux child closure and closed enrollment
metadata descriptors. Profile B, stale-generation refusal, contention and the
publication/cancellation/filesystem fault cases still require execution. The
frozen initial plan contains 50 cases and 101 individual steps; no missing step
is counted as a pass.

The private native Windows fault wrapper separately passed normal profile
initialization, an injected stream-write refusal and an owned timeout. Its
bootstrap retains the authenticated asset checks, startup handshake, Windows job
and deadline. Only its compiled private profile root/fault callback differ.

The additional native preflight matrix prepares wrong-user/home/Windows-owner,
registration substitution, missing interop, wrong filesystem/symlink/image/kernel
and missing-capability checks. The capability test applies seccomp only in an
owned child before executing the real authenticated source actor. It does not
change WSL or machine policy. Fresh shell32 quoting and native ACL/reparse tests
are prepared. **These new native checks have not run yet.**

Supplemental metadata sentinels cover legacy/nonempty, existing-empty, partial,
denied and missing-operation state. The stale-profile assertion now compares the
retained anchor inventory instead of imposing a global cardinality limit. The
supplemental bundle packages successfully; JavaScript/Python syntax checks and
`npm run typecheck:tools` passed. A host-only C sanity check also confirmed the
real source actor succeeds normally and returns3 with `pidfd_open` denied only in
its owned child. These checks do not replace native execution.

The Windows display returned to its wallpaper without an available console, and
the next native job produced no receipt. That dispatch is retained as unavailable,
not passed. The host dispatcher has stopped; no VM/WSL termination, default,
clock or security-policy change was made. User unlock was requested. A private,
hash-pinned, current-user fixed test queue is prepared so subsequent jobs can
continue when the display locks. Its allowed jobs are the prepared enrollment,
preflight and supplemental fixtures; it has not launched yet.

Keep all installer/root-trust counters monotonic: T16 currently reached installer
sequence **18**. Original T9/T11 and T15 proofs remain historical. Existing fixture
metadata and uncertain state remain private retained evidence.
