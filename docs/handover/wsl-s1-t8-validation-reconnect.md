# Resume S1 after the T8 tool timeout

Repo `/home/subho/work/dev/insors/insrc`, branch `v2`, epic
`b96c401021db48d8`. The user authorized continuing remaining tasks and requires
BUILD approval only after the entire Story is built. Do not request or approve a
partial S1 BUILD. Automated review endpoints remain unavailable.

The policy defect `1d8d3c283e67856d` is complete, including explicit human BUILD
approval. S1 t1–t7 are implemented and registered-passed. T8 source is committed
as `79cb117de`, then corrected in `e7f207260`. The initial T8 gate accepted the
publication protocol but rejected insufficient test coverage. Those gaps are
fixed: all 63 source cases across eight WSL files passed, with no skips or
cancellations and confirmed cleanup; all 217 actual Windows native development
cases passed, including 174 fault/cancellation injections across 87 complete
event occurrences. Linux coverage injects both modes at all 246 events (492 runs).
Boot-ID changes are synthetic in a separate process; actual OS reboot and process
termination qualification remain t16/t17. Signed bootstrap journeys still pass
under unchanged default and explicit Restricted policy with verified cleanup.

The corrected registered T8 validate call and a preceding T9 context lookup each
timed out awaiting `tools/call` after 300 seconds. Local schema lookup responded,
but no new validation start/result was recorded. BUILD revision 10 still records
T8 as failed. Restore the registered insrc MCP connection, inspect current records
for any late result, and rerun the registered gate. Do not use raw IPC, edit
lifecycle records, skip the gate or start T9 implementation before T8 passes.

Use Node 22.22.1 at
`/home/subho/.local/opt/node-v22.22.1-linux-x64/bin` for shell checks. Keep provider
calls serial. No subagents are authorized. Windows is signed in; preserve the
user's session/distribution. Native development fixtures clean only their exact
owned roots. No WSL production support or Windows-native daemon is enabled.

Call `insrc_build_step` with phase `validate`, repo above, epic hash above, target
`s1/t8`. Both exact task test names include the `integration: ` prefix:

- `integration: WSL enrollment fences concurrent and interrupted generations`
- `integration: WSL preinstall enrollment needs no daemon and retains uncertain anchors`

Map every current `test(...)` title from
`src/shared/__tests__/wsl-enrollment-coordinator.test.ts` (14 cases) across those
two named subjects; add `Recorded native NTFS profile evidence matches source
and strict host codecs` from `src/shared/__tests__/wsl-host-profiles.test.ts` to
the second subject. The deleted narrower commit-only test must not remain in the
mapping. The new exhaustive trace covers commit events in both modes, including
directory sync and final inspection after host publication.

Describe the exact checks and their limits in the validation summary. Once the
registered gate passes, save its result, update DESIGN-STATUS, commit framework
records with `Insrc-Story: b96c401021db48d8/s1`, and continue T9 admission/analysis.
The T9 analyzer plan timed out; no T9 implementation admission was requested or
code edited. Prefer a fresh deterministic lookup of known packaging/owner symbols
over repeating the broad timed-out capability lookup. Preserve each returned
opaque state. Read the build guide/schema when needed.

T9 packages fixed observe/enroll/verify/qualify operations and owned Linux Node/npm
without host Node or an installed app/daemon. Reuse `scripts/node-runtime-assets.mjs`
and existing runtime verification; retain signed inventory/public filenames and
fixed native bootstrap. It must supply real trusted sc2/T5 owner adapters for T8.
No general shell/control gateway, caller executable/root override, S3/S5 reverse
dependency or production enablement is allowed. T10–T17 and full Story approval
remain outstanding.

All development evidence is under
`docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t8-*`.
The source, native and signed evidence retain current input hashes. The initial
gate and tool timeouts are retained separately. `S001/T8-IMPLEMENTATION.md`
describes the actual sequence, ownership, recovery states and limitations.

Origin was fetched with no incoming commits (`origin/v2...HEAD` was `0 16` before
the two T8 commits). Changes remain local; finish the T8 gate before pushing.
Preserve unrelated work and use merge commits if upstream has diverged; no rebase.
