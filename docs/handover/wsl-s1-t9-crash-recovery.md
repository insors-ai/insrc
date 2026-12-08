# S1 T9 checkpoint after the 2026-12-08 host crash

Repo `/home/subho/work/dev/insors/insrc`, branch `v2`, epic
`b96c401021db48d8`. T1–T8 are registered-passed through `2c10c92d6` on
`origin/v2`. The daemon and registered MCP restarted successfully after the
host reboot. T9 was successfully re-admitted through `insrc_build_step`;
its earlier code analysis and approved task scope remain applicable.

**T9 is registered-passed following source commit `b30e542d4`.** Do not present/approve the
cumulative S1 BUILD until all 17 tasks are built, per the user's instruction.
No automated review endpoint, lifecycle patch, new approval or override was
used during crash recovery. Known unrelated broad suite failures stay excluded.

The five original in-progress source files survived. Their exact pre-resume
bytes/hashes are in `.insrc/tmp/t9-wsl/crash-20261208/source-snapshot.json` and
its sibling source snapshot. Continuing work adds the fixed packaged Linux
entry, signed inventory/file-tree verification, independent floor registry,
Python preparation/monitor, payload builder and focused tests. Source is a
development checkpoint; native Windows C# compilation and the actual packaged
Windows/WSL journey now pass. Registered T9 validation is next. No installed application or
daemon, arbitrary public command/root/key override, Windows-native daemon or
WSL production enablement is introduced.

The payload builder reuses `copyNodeRuntimeAssets` and the exact offline Node
22.22.1 provisioner/archive/store. It preserves public asset names, freezes the
policy before measuring, signs a separate environment inventory, and emits
prepared native C# inputs. Packaging requires the built project and a build-time
RSA owner, base inventory/assets, actual actor ELF and pinned Node archive.
The Linux entry accepts only its fixed authenticated native-owner stream.
Qualification output is explicitly bootstrap-only; full native/application
qualification and production activation remain separate later work.

Replay floors live in the private bootstrap cache outside uninitialized app
state. Their registration is durable before directory creation, and missing or
partial registered floors refuse recovery. Cache registration/identity receipts
also live outside the cache itself. No unknown/partial evidence is adopted,
purged or reset. The monitor owns short-lived children, checks actual wait/pidfd
closure and emits a closure receipt; the native parent additionally requires
Linux-client and Windows-job closure before marking public `actorsClosed` true.

## Verification at this checkpoint

Owned test coordinator run `5ded2834-9500-4bea-a45b-1954e2f522b6` built/typechecked
with Node 22.22.1 and passed **72 tests across 10 files**, zero skipped,
cancelled or failed cases, and confirmed child cleanup. It covers all focused
`src/shared/__tests__/wsl-*.test.ts` plus
`scripts/__tests__/wsl-bootstrap-packaging.test.ts`. The latter authenticates
the packaged inventory/tree, parses the generated Python/archive, rejects
changed/missing assets and direct caller dispatch, inspects actual bundle inputs
for application/database imports, and checks coalesced owner protocol plus
bounded child/descendant cleanup. These fixtures do not qualify a Windows PE
or actual WSL execution.

Self-checks then added exact published payload-root validation and pre-effect
Linux group/distribution checks, plus the native observer version check. A
focused packaging rerun `490ce507-816a-4916-9b82-c2f3bb29710f` rebuilt/typechecked
and passed its mapped packaging case with confirmed cleanup after these changes.
After guest sign-in, the native additions compiled and full signed raw preflight
passed under unchanged default and explicit Restricted policy, including warm
operation and exact current fixture cleanup. Fresh job
`c121aef6-bd33-42ed-8bbf-e30fdb6b9519` and its source hashes/result are in
`.insrc/tmp/t9-wsl/native-preflight-{inputs,result}.json`.

The final immutable packaged native root compiled, transferred all fixed assets
with matching hashes, and passed actual enrollment (109,044 ms), observation,
bootstrap-only qualification checks and verification. Root PE SHA-256 is
`9efeabef9527ebeeca5ee5624def2279c25e004c52a0fe9bb8a8b0e11f86886f`;
signed environment inventory is
`9537312cccac11c72d915884ea021b11236b366f785ce6c8665befda0a6e185c`.
Enrollment job `2adcc61d-19e9-431f-a6f7-11a84f8092ea` and matrix job
`35f49863-95df-4b3c-a224-6b5f4484ecec` match their dispatched script hashes.
The matrix also passed 18 fixed refusal cases and actual cached npm corruption
refusal, exact fixture restoration and successful re-verification. Successful
operations require actual Linux child closure plus native client/job closure.
Windows host Node is absent. PowerShell policy scopes remain unchanged; the
native root was exercised through an explicit Restricted controller child.

Actual native execution exposed and fixed missing profile-array support,
unpaired-surrogate normalization and small buffered owner replies lacking a
flush. Earlier failed/timed-out runs were never counted as passing. The final
Linux monitor additionally resets inherited SIGCHLD behavior and proves adopted
child ownership with `waitid(P_PIDFD)` before signaling. A separate 26-case actual
native codec/small-frame run uses the same C# source in an earlier package; a
fresh actual 217-case profile regression preserves the historical T8 evidence.

Tracked evidence lives in
`docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/`:
`s1-t9-packaged-native-development-2026-12-08.json` and
`s1-t9-native-profile-development-2026-12-08.json`. These include only public test
authorities, actual results, exact source hashes and limitations. Test issuer
private keys and fixture-server tokens remain ignored and must not be copied.
See `S001/T9-IMPLEMENTATION.md` for resource/protocol boundaries. Focused final
source tests and registered validation must pass before marking T9 complete.

## Recovered Windows VM

The original `/D/libvirt/images/windows-11-insrc/disk.qcow2` had 9,250 qcow2
metadata findings (4,625 zero-refcount references and corresponding copied-bit
findings). It was preserved unchanged. A separate sparse copy at
`/D/libvirt/images/windows-11-insrc/recovery-20261208/disk.qcow2` was repaired;
a fresh read-only consistency check returned 0, and guest-visible comparison
against the original returned 0 (identical contents). Firmware/TPM state were
also copied. The recovered copy booted to the Windows lock screen without a
BitLocker/recovery prompt. No cause of the host crash was established.

Evidence: `.insrc/tmp/t9-wsl/crash-20261208/{repair.json,repaired-check.json,`
`logical-compare.log,recovery-result.json,windows-boot.png}` and the preserved
original check in `.insrc/tmp/t9-wsl/windows-crash-check.*`. Do not rerun image
checks/repairs on the now-running recovery disk, or boot the original concurrently.

Active user units are `insrc-windows-recovered-vm.service`,
`insrc-windows-recovered-tpm.service`, `insrc-windows-inventory.service` and
`insrc-windows-t9-package.service`.
The recovery launch script and firmware are beside the recovered disk. Its
cloned TPM state is at
`/home/subho/Documents/Codex/2026-12-02/wa/work/insrc-vms/windows-11-tpm-recovery-20261208`.
Existing AppArmor allowed that location; no security policy was changed.

The user confirmed sign-in after setting up a SPICE viewer. The console endpoint
is `spice://127.0.0.1:5930`. No further user input is currently needed. Preserve
the session and distro; do not terminate/shutdown WSL, change defaults or policy,
or use guest-agent/credential bypasses. Do not use HMP `sendkey`; the existing
explicit SPICE key-down/up driver avoids its known stuck-key problem.

The inventory server rotated its token on restart. Read
`.insrc/tmp/t4-windows/session.json` privately; never print its token. Existing
`inventory.json`/`last-job.json` are **historical 2026-12-07 results**, not new
evidence. Require fresh matching job IDs/hashes. Existing signed raw/native
fixture builders can compile the current C# under unchanged default/Restricted
PowerShell policy after sign-in. Prepare the complete new packaged S1 journey
with actual retained host/context assets and an ephemeral test issuer; distinguish
it from the later final-byte qualification in T16/T17.

Next: finish the final focused suite, commit and registered-validate T9.
Continue T10–T17 after it passes. Keep the whole-Story human BUILD gate open.

Final focused run `993bfde3-9a90-4211-a977-cde955716914` rebuilt/typechecked
with owned Node 22.22.1 and passed 90 tests across 11 files: zero failures,
skips or cancellations, confirmed child cleanup and no input/output drift.
The recorded-evidence case rechecks public signatures, current source hashes,
subject/operation identities, negative outcomes and fixture restoration; it
explicitly does not rerun Windows. Registered T9 validation follows this commit.

Registered T9 validation passed all acceptance checks, typechecking and four
mapped cases (10 executed tests). See the tracked T9 registered-gate evidence.
Next work is admitted T10 candidate inventory, then T11–T17; retain the final
whole-Story human approval gate.
