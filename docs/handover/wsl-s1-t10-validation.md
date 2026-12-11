# S1 T10 validated checkpoint — 2026-12-08

T1–T10 are registered-passed on branch v2 for Epic b96c401021db48d8.
The cumulative S1 BUILD must remain open until all 17 tasks finish, per user
instruction. No automated review endpoints or human artifact approvals were
used for these task checkpoints. T11–T17 remain.

T9 source/validation commits are b30e542d4 and 57240647d; both were pushed.
T10 preparation source is pinned by actual fresh WSL build commit d3bbccffb,
and its retained evidence/source-check case was committed as def8b964a. Its
registered gate passed all acceptance checks, typechecking and eleven mapped
cases. See the Epic's S001/T10-IMPLEMENTATION.md and evidence/s1-t10-* records.
The exact 853,310-byte candidate record has SHA-256
03f671ba26f12ed240243fb8df8a6eefa2a0dfae733b31daa4d42bc903bfb389.
It records 682 package locations, 185 native/build artifacts and 27 tools,
with no required unavailable input. All proof is development/qualification:false.

The final private Linux work is
/home/subhoghosh/.insrc-wsl-bootstrap-v1/qualification/54e4cb60-0a88-4136-b7ca-7af5ab95e1ef/fixture/native-2906bbf7-81e6-402c-ad1f-69d4b2e13d1f.
Its candidate checkout, runtime, logs and complete inventory are retained.
Build controller 03695245-a5ba-4533-a3f6-f688bc51f5f8 and inner build
e3ed5ee0-83e0-4717-8fc1-02f7d7a42610 confirmed cleanup. The outer build-role
subreaper retained a direct pidfd, reaped one naturally exited helper (exit 0),
and required actual ECHILD. Failed/live descendants refuse and cleanup signals
only kernel-confirmed owned child pidfds. T9's strict bootstrap monitor was
not changed or overridden. Earlier failed preparation/overlay runs are retained
as separate evidence and must not be relabeled as passing qualification.

Controller helpers are ignored under .insrc/tmp/t10-wsl; T9 package/VM helpers
remain under .insrc/tmp/t9-wsl. Base source bundle pins commit 57240647d;
refresh.py updates the incremental bundle metadata, SHA-pinned driver and fixed
build.ps1 from the current HEAD. dispatch.py is in t9-wsl; normal dispatch must
not interrupt active foreground jobs. Labels prefixed during- use a separate
console safely. result.py requires matching job IDs. Never print fixture-server
tokens or test-issuer private keys. Do not mutate source/tests during a checkout
coordinator run. No current host test run or guest build remains active.

The user explicitly approved GNOME Keyring installation. It completed in
Ubuntu-24.04 using WSL's explicit root account after non-interactive sudo refused
for lack of a password. Exactly 15 new packages were installed, with no upgrades
or removals. Non-root verification confirms subhoghosh UID 1000, GNOME Keyring
46.1, D-Bus 1.14.10 and libsecret 0.21.4. This consent covers OS installation
only, never BUILD approval. See evidence/s1-t11-secret-service-installed-2026-12-08.json.
The original prerequisite record remains historical pre-install evidence.

T11 is admitted and in progress. The new closed case policy maps 70 cases onto
all 185 measured native/build artifacts, retaining foreign/compiler inputs as
non-runtime evidence. A post-install inventory remeasurement confirms every
non-tool tree is identical to T10. Its exact record remains in the guest and in
the ignored controller directory; receipt SHA is recorded in the install evidence.
Seven focused tests passed (80c44b54-e954-4616-9124-05d1d01b40aa), including genuine
qualification signature refusal before effects, real parser/flock operations,
failed-case kernel closure, and changed-native-byte refusal before dlopen.

The private suite entry uses the genuine S1 verifier/enroller and current native
Windows observation/profile owners. A live observation produced the 70-case
plan. A new private enrollment matching this harness is now being attempted;
no actual native-suite pass or registered T11 validation is claimed yet. Existing
T9 bootstrap-only anchors never authorize the new harness. Private controller
scripts/ephemeral grants remain ignored under .insrc/tmp/t11-wsl. Do not expose
issuer private keys or fixture bridge tokens. Candidate and harness changes
require fresh matching measurements/grants. The suite's bounded Python children
use pidfds and require actual ECHILD; the credential case has private HOME/XDG
and a private D-Bus/Secret Service with synthetic data and confirmed deletion.
Retained private fixtures mean handle/process closure, not recursive deletion.

T10 reused existing Linux ELF/runtime and build helpers; its broad analyzer call returned a tool error, so direct reads
were used and the limitation was reported. T11 should use fresh structured
analysis. Preserve the source/managed/native-platform gates and the recovered
VM session; no WSL termination/default/policy changes or live image repair.

T11 native execution has now passed all 70 cases with final inventory admission
and exact case/outer child closure (native job a6560bbe-e40b-48f6-b0c9-5e0452c34901).
See S001/T11-IMPLEMENTATION.md and evidence/s1-t11-native-development-2026-12-08.json.
Eight focused cases passed in ba188073-58d7-4f29-b7ad-203122713b54.
The registered T11 gate is next; no partial BUILD approval is authorized.
The latest frozen harness sources are 1f4caaa9f plus 6864d07a0.
Earlier failed/unused preparations are retained under .insrc/tmp/t11-wsl/attempt*.
The current private controller/issuer is .insrc/tmp/t11-wsl; never print its
issuer keys or fixture bridge tokens. No foreground guest job remains active.

T11 registered validation now passed all four acceptance checks, typecheck and
eight mapped cases. Its receipt is evidence/s1-t11-registered-gate-2026-12-08.json.
T1–T11 are registered-passed; T12–T17 remain. The S1 BUILD is still draft and
must not be presented/approved until all 17 tasks finish. Source commits are
1f4caaa9f and 6864d07a0; complete proof is d7a6b4ec6. The next activity is T12
admission/analysis for installed shell/runtime guards.

## T12 checkpoint (2026-12-08)

T1–T12 passed registered validation. Installed shell/runtime wrappers now require
a genuine enrolled qualification/production owner before fallback/effects and
bind dispatch to its exact state/runtime. The initial status socket refusal and
Bash pipeline descriptor issue are fixed and retained in T12 evidence. Final
focused run b3be04bd-30f1-479f-959a-37df40d4f5c5 passes six WSL entry cases and
six native Linux regressions; one Darwin-only case is skipped here. WSL host
ports are modeled in these entry cases, not live Windows qualification.

Continue with T13 implement admission and daemon import/worker impact analysis,
then T14 direct CLI/MCP/recovery guards, T15 compatibility and T16/T17 actual
Windows/WSL qualification. BUILD approval remains pending all 17 tasks.

## T13 checkpoint (2026-12-08)

T1–T13 passed registered validation. Direct daemon index.js now admits before
its preserved main body and independently guards compiled WSL workers. Exact
Node/operation checks, pre-existing-port path retention, source-fallback refusal
and queued shutdown fencing are covered. Final coordinator run
c50ed591-ed6f-46f3-86cd-1ac23760495d passes 17 cases with no skips; 34 additional
native regression cases completed in an earlier batch. That earlier batch
remains incomplete due to an unchanged standalone TypeScript worker import
failure, independently reproduced at baseline 4e9f9fda9 and retained as unavailable
coverage. Central-launcher worker/session/shared-state suites pass.

A broad analyze reuse probe stalled its MCP session. The existing installed
shell controller shut down the daemon but its started process did not persist.
The installed CLI's detached startDaemon helper restored it (PID 210696 at this
checkpoint); registered narrow analysis and build validation then succeeded.
The shell-started exit cause is unconfirmed. No daemon rebuild, VM change or
untracked defect patch was made during that recovery. The earlier reconnect
prompt no longer needs action.

Continue with T14 implement admission, direct CLI/MCP and independent trusted
source/release recovery analysis. Preserve genuine installer bootstrap without
selected application payload; do not blindly require an application-role grant
for fixed installer recovery. Then T15 compatibility and T16/T17 actual native
Windows/WSL qualification remain. BUILD approval stays pending all 17 tasks.

## Post-crash checkpoint (2026-12-11)

T1–T13 registered pass records survived. Daemon PID 12374 and the registered
MCP tools respond after the host reboot. No guest is currently running; the
transient Windows VM/TPM/bridge units are absent. The recovered Windows disk and
NVRAM under /D/libvirt/images/windows-11-insrc/recovery-20261208 remain present.
No image repair or VM modification was performed during this status check.

Fetched 146 incoming commits and merged origin/v2 at 31983db71 in a separate
no-ff merge f1fd61af7. T14's two uncommitted entry changes were saved and restored
byte-for-byte, then temporarily stashed at
62182e9a66a0b37ecd9dd6bdc7f5e64a08449f3b for registered validation. The local
recovery patch and status are in .insrc/tmp/crash-recovery-20261211/.

Upstream renamed ThreadServices.reclaimArtifactWrites to reclaimChannel. The
S1 worker fixture was updated in f96dce196. Fresh coordinator run
df64cb51-d5df-4b85-9350-1af2a7460376 passes all 12 T12/T13 entry cases with
confirmed closure. Registered T13 validation again passes typecheck and all six
mapped cases; its new receipt is evidence/s1-t13-post-crash-gate-2026-12-11.json.
The first post-merge fixture failure is retained in
 evidence/s1-crash-recovery-2026-12-11.json.

T14 is admitted and unfinished: only src/cli/index.tsx and src/bin/insrc-mcp.ts
have pending entry-guard edits. Recovery/installer-role composition and T14
execution tests remain. T15–T17 are pending. No partial S1 BUILD approval is
requested or claimed; all 17 tasks must finish first.
