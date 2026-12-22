# T16 — native Windows/WSL preflight and enrollment

T16 passed registered validation on `f3415509c`: all three acceptance checks
were satisfied and `npx tsc --noEmit` was clean. The three live subjects are
recorded as builder-reported passes; the gate independently inspected their
assertions, retention hashes and closure receipts. T1–T16 now pass. T17 and the
complete Story BUILD approval remain outstanding. See the retained
[registered verdict](evidence/s1-t16-resumed-2026-12-12/registered-verdict.json).

The [final native evidence](evidence/s1-t16-resumed-2026-12-12/summary.json) records
all 101 main enrollment steps across 50 cases, nine supplemental steps across six
cases, 13 preflight/capability cases, 20 actual shell32 argv cases, 217 native
Windows profile/ACL/reparse cases, and two wrong-selection cases. There are no
failed, missing or skipped required cases. The stopped queue's final receipt
confirms all 109 queued jobs completed and its owned work closed. Across the 110
enrollment steps, 7,067 native Windows calls report confirmed job closure; every
accepted Linux result has subreaper/ECHILD and metadata-descriptor closure.

This is partial S1 development evidence. It does not provide an S8 receipt,
production activation, application admission or a selected daemon payload.
Historical T9/T11 and the [initial T16 proof](evidence/s1-t16-native-2026-12-12/retention.json)
remain unchanged. Initial and resumed harnesses, input hashes, case/step IDs,
expected actions, observed outcomes and bounded logs are retained separately.

## Actual context and authority

The tuple is Windows 26300.9974, WSL 3.0.5.0, system `wsl.exe`
10.0.26100.8737, Ubuntu 24.04.5 LTS, WSL2 kernel
6.18.58.1-microsoft-standard-WSL2 and glibc 2.39. Observations bind the current
Windows SID, explicit distro registration/backing identities, canonical non-root
Linux UID/user/home, ext4 UUID and eleven working capabilities. The fixture uses
host→Linux→host observation and the real version-qualified native APIs.

The authenticated Node 22.22.1 inventory is
`405b291f15aeb0ed69a81bc8dda5c69e48e1cf53ec0dd58e00f29d435f2621a5`.
The measured enrollment entry uses the real Windows profile store, Linux anchor
store, coordinator and admission verifier. It remeasures both native images,
its harness and the complete owned runtime during genuine installer admission.
Only private qualification namespaces are writable; no application/store
implementations enter the bundle. No production key or provider credential was
copied. Installer sequence is now **124**; later issuers must preserve that floor.

A user-authorized VM restart recovered the stalled Windows login UI. The resumed
Linux boot is `2a16468a-8d86-4e18-a6fe-8acd143cf821`; it was independently observed,
without reusing boot handles or advancing profile generation. Existing profile A
reached generation two, while profile B generation one shared the same
installation. Stale A generation one was refused. Source/managed authority and
public platform policies were not changed.

## Enrollment and failure coverage

| Boundary | Observed outcome |
| --- | --- |
| Fresh selection and healthy empty anchor | Enrollment succeeds without daemon/payload; zero release pins; both owners agree. |
| Same-intent retry | Original installation returned. |
| Independent profile generations and shared installation | A generation2 and B generation1 coexist; stale A generation1 is refused. |
| Concurrent intents | One completes; contender refused; one anchor remains. |
| Lost replies after host prepare/commit | Binding withheld; retry reconciles the original installation. |
| Before/after reserve, prepare, both read-backs and both commits | Injected failure withholds binding; retained state reconciles or remains fenced. |
| Cancellation after reserve/prepare/Linux commit/host commit | No binding returned; same-intent retry verified. |
| Linux intent/anchor/reservation/profile-commit publication | Actual flush, staging, rename and read-back checkpoints exercised. |
| Filesystem create/write/read/sync/rename failures | Actual owned ext4 metadata retained; partial state remains fenced. |
| Native Windows writes/flush/read-back failures | Native callback actually hit; Windows job closed; intent retained. |
| Legacy/nonempty, existing-empty and partial metadata | Refused without adoption/overwrite. |
| Denied metadata or missing known operation | Refused without treating inaccessible/missing known state as safe absence; fixture metadata preserved. |

The aggregate outcomes are nine completed enrollments, 54 binding-withheld
refusals, 36 same-intent reconciliations and 11 retained/fenced retries. Every
step has an exact evidence receipt and Linux report digest in the final summary.
The private native host wrapper also retains its earlier normal initialization,
stream-write refusal and bounded owned-timeout proof.

Wrong distro/user, substituted registration/Windows owner, missing interop,
wrong home/filesystem/symlink/image/kernel, and unavailable capabilities all
exercise actual native paths. Missing `pidfd_open` is induced only in an owned
helper child using seccomp, followed by the real authenticated source actor.
Both actual helper refusal3 and the filter-installation diagnostic are required;
fixture setup failure125 cannot count as a capability refusal. Real probes
preserve and delete their disposable capability fixtures, with actual child
closure. No WSL defaults, machine policy, clocks or user-store data were changed.

## Self-check and design alignment

New files are private qualification fixtures and packaging/data helpers. Production
entities, relationships, IPC payloads and product flows did not change, so existing
S1 structured design artifacts remain applicable. Frozen initial source and exact
bundle/input inventories preserve reproducibility after fixture assertion changes.

JavaScript/Python syntax and wrapper compilation were checked. Host-only seccomp
sanity and `npm run typecheck:tools` passed before native execution; these were not
used to qualify Windows/WSL. Fresh native execution now supplies the target proof.
Automated design/code review endpoints were not called; the registered build gate
and full-story human BUILD approval still apply.
