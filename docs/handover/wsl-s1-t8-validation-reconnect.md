# S1 checkpoint after MCP recovery and T8 validation

MCP and the daemon were running. A prior analysis request completed after its
client timeout. The current connection successfully ran registered validation;
no restart was required. The timeout evidence remains historical.

Repo `/home/subho/work/dev/insors/insrc`, branch `v2`, epic
`b96c401021db48d8`. Policy defect `1d8d3c283e67856d` is complete and human-approved.
S1 t1–t8 are implemented and registered-passed. Keep the cumulative S1 BUILD open
until all 17 tasks are built, per the user's explicit approval cadence. Do not
request or approve an intermediate BUILD. Review endpoints remain unavailable.

T8 source commits are `79cb117de`, `e7f207260` and `d61acd24a`. Its final registered
gate passed all acceptance checks, typechecking and all 15 mapped cases (20
executed cases across two files). All 63 focused source cases passed with no
skips/cancellations and confirmed cleanup. Actual Windows development passed 217
native cases, including 174 injected fault/cancellation runs across all 87 event
occurrences. Linux coverage interrupts all 246 occurrences in both modes (492
runs). Signed default/Restricted bootstrap journeys and cleanup remain passing.

The first resumed gate failed an overly broad descriptor assertion. The revised
check covers every enrollment fixture path and exact pinned ancestor directory,
ignores an intentionally open unrelated runtime file and positively detects an
intentionally retained enrollment pin. Boot-ID changes remain synthetic in a
separate process; actual OS reboot/process termination qualification is t16/t17.
No failure or timeout was relabeled as success; each gate is retained separately.

Current evidence and implementation notes are under
`docs/epics/deliver-native-windows-daemon-E20261206b96c4010/`, especially
`evidence/s1-t8-registered-gate-2026-12-07.json` and `S001/T8-IMPLEMENTATION.md`.
Use the actual framework BUILD/TESTS records, never manual lifecycle edits.

Next is T9 admission and fresh code analysis. Its previous broad analyzer plan
lost its client response; start fresh with deterministic lookups of known
packaging/owner symbols, preserving each returned opaque token. T9 packages
fixed observe/enroll/verify/qualify operations with owned Linux Node/npm, supplies
real trusted sc2/T5 owner adapters for T8, and reuses existing bootstrap/runtime
packaging. No host Node or application/daemon prerequisite, arbitrary shell or
caller executable/root override, S3/S5 reverse dependency or production enablement.
T10–T17 and full Story human approval remain outstanding.

Use Node 22.22.1 at
`/home/subho/.local/opt/node-v22.22.1-linux-x64/bin`. Keep provider calls serial.
No subagents are authorized. Windows is signed in; preserve its session and
user's distribution. Native fixtures clean only exact owned roots. No WSL
production support or Windows-native daemon is enabled. Known unrelated broad
suite failures remain excluded; run focused checks appropriate to changes.

Fetch/push the validated checkpoint before T9. Preserve unrelated work; if
upstream diverges use a merge commit, never rebase or force-push.
