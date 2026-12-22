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

## 2026-12-11 — T14 validated; T15 compatibility in progress

S1 now has T1–T14 passed. T14's final registered gate passed all eight mapped cases and typecheck on `252ddad23`. It defers actual CLI/MCP/recovery effects behind distinct application/installer leases, preserves real TTY/stdout behavior and source trust, and proves graph/Lance import observers with positive controls. Non-TTY CLI refusal now closes its entry lease. BUILD human approval remains deferred until all 17 tasks pass.

Concurrent edits from another chat twice invalidated the original checkout's test fingerprints. S1 work moved to registered isolated checkout `/home/subho/work/dev/insors/insrc/.insrc/tmp/worktrees/wsl-s1`, branch **`work/wsl-s1`**, tracking the pushed branch of the same name. Separate copied dependencies/output avoid cross-chat build drift. The original checkout's transferred S1 edits were restored only after byte verification; its other chat's files were left alone. S1 implementation source through the added native-entry tests is `f8dce3ec4`; subsequent commits retain evidence. Merge upstream with `--no-ff` and do not disturb the other checkout's pending work.

T15 is admitted and in progress. Linux contract batch `a6ddb04d-8546-43b5-ab78-7f7fd677e150` passed 104/105 with no skips: the failed current-source check correctly invalidates historical T9 proof after T12 changed `shared/paths.ts`. Retain the old proof and run fresh actual Windows bootstrap evidence. Broader Linux runtime/source/trust batch `4601864e-7b67-423d-9947-8a330dced528` passed 21, failed five, skipped five platform cases. Fixed the stale generated VS Code embedded runtime assets using the existing generator, and added the existing `tsx` loader to the four source-journal concurrency children without weakening publication/refusal/generation assertions. Focused rerun `24bd367e-60cc-4c9f-9088-142bb46a8482` passed all seven cases. Remaining three Linux failures are the previously observed raw-template migration diagnostic expectations; retain them as failures. Native direct CLI/MCP tests passed two actual Linux cases in `1451670b-f8da-4beb-a96f-63f7926ca8fb`.

macOS VM is running in user unit `insrc-s1-macos-vm.service`, using the existing system image with separate local ports **SPICE5931 / SSH22221**. No existing VM image repair, shutdown, security/default or user installation change was performed. Its root guest agent is reachable at `/D/libvirt/images/macos-sequoia/macos-sequoia-agent.sock`; controller helpers are in the ORIGINAL checkout's `.insrc/tmp/t15-mac/`. `agent.py` uses retained guest-exec PIDs and records unmatched responses; do not discard unknown closure or kill guessed PIDs. One read-only Node status inspection timed out before acknowledgement; no qualification claim relies on that inspection. Prefer bounded guest-file reads for coordinator metadata.

Actual tuple is macOS15.8.3/24H241/x86-64, test user subho UID501. Existing Node22.22.1 matches official archive SHA `07b13722d558790fca20bb1ecf61bde24b7a4863111f7be77fc57251a407359a` and executable SHA `79d179c289a57a2d2f1b8b1bf6533a987a2751eb9564783ab9746d3563a5f0e3`. Existing dependency lock matches candidate SHA `d286ada98256228fe5383509d03cdfea698df2cdd076e87ffa13d56c7ce14601`. Work is in `/Volumes/insrc-s1-t15/candidate`, controller HOME and temp on the same separate serial-bound 32GiB APFS disk, so copying source/dependencies did not consume the nearly-full system volume. New disk image is `/D/libvirt/images/macos-sequoia/s1-t15-work-input-5a436aec4bf0/workspace.qcow2`, serial `s1t15-daa15e19e198`; native IORegistry links that serial to initial disk5. A prior blank-disk attachment attempt is retained, unformatted, with its uncertain removal state in the controller records; do not delete/adopt it.

Mac coordinator `7bc1b3ce-db2a-4729-bb39-a363c5644e63` on exact source `f8dce3ec4` completed with 34 passes, five failures, one public Darwin-x64 policy skip, all 21 actors confirmed closed. Both real CLI/MCP cases passed. Actual source/TAP/fingerprints/cleanup are retained under S001/evidence/s1-t15-macos-2026-12-11. The copied dependency tree initially lacked the image's separate LanceDB build. Verified the existing v0.40.0 binary SHA `ccda535e9054454a53bc63f546d4769e38b3e020142862746894c03284f18cde`, Mach-Ox86-64 and linkage; copied only to the private candidate's normal resolver. All five core native loads and synthetic Lance write/vector-search/persisted-reopen/drop succeeded, with directory deletion confirmed. The source user installation and existing binary remain untouched. Public Darwin-x64 promotion remains disabled.

**A targeted Mac recheck is still owned by guest-exec PID8601** (read `.insrc/tmp/t15-mac/recheck-job.json` BEFORE polling; guest-exec-status final result is consumptive). It runs the three failed CLI/shell/migration files under the coordinator without changing assertions/timeouts; retain its final results and closure. Initial launcher failures hit local spawnSync deadlines, not coordinator timeouts. A normal new build is included, with the newly resolved Lance binding. The temporary Mac asset HTTP unit was stopped after all transfer actors closed; do not restart stale tokens automatically. VM and fixture disks remain retained.

Windows recovered VM and TPM are running again in `insrc-windows-recovered-vm.service` and `insrc-windows-recovered-tpm.service`, using only the preserved Dec8 recovered disk/NVRAM/active TPM state. Windows SSH forward is now loopback-only22220; SPICE is127.0.0.1:5930. A screenshot shows the Windows lock screen. **User sign-in was requested asynchronously and is still pending.** Do not request or enter the PIN. Fresh Windows-user bootstrap execution requires that session.

A fresh development-only current-source T15 bootstrap package is prepared in the ISOLATED checkout at `.insrc/tmp/t15-wsl/package-1`, inventory `1db004952a5f709de7b185be5ffd7a37805e9bb46a2d65eb503cfbf3dddbf7ca`. Its helper reuses the existing private test authority by reference, not credential copying; original T9 packages and native proof remain unchanged. Read new `.insrc/tmp/t15-wsl/active-package.json`, not the old T9 active package. After sign-in, reobserve Windows/WSL context and Windows UTC before issuing any short-lived grant; old trust expired and boot changed. Preserve issuer sequence floors, exact context and fixed-root ownership. No production keys/grants or application payload are authorized by this installer proof. T16 full native host/enrollment fault matrix and T17 exact fresh candidate/native inventory still remain required after T15.


### T15 fresh Windows proof and native Mac rechecks (2026-12-11)

Worktree `work/wsl-s1` retains fresh current-source Windows bootstrap proof in Epic `evidence/s1-t15-packaged-native-development-2026-12-11.json`. Old T9 evidence stays unchanged. Profile `t9-1db004952a5f`, enrollment `4d6da8d9-bceb-48aa-acad-ff023d5e2ee5`, installation `8869daa3-6f80-4630-91e4-d341046df62f`; generation one; bootstrap `62e4e974ef97ba49a6dc8d110ea6e3715f884d5252ef37592c163d418f3e9de3`. T15 installer sequence is 14: later issuer helpers must include its retained maximum and never reset old floors. All fixed operations, 18 refusals, cached-npm owned mutation/restoration, native codec26 and native profile217 passed. Earlier startup clock refusal and bounded enrollment timeout remain retained, followed by successful same-intent reconciliation. No security/clock/default/production changes.

Actual Mac targeted rerun passed CLI4 and source-staging/native-smoke1. Two legacy migration text mismatches persist. Test-only restart readiness budget now includes authenticated preflight (30s); actual Mac shell4/4 passed with ten actors closed in `07f4e3f4-ca92-4737-87f1-1bdda6703f33`. Linux restart and native CLI/MCP identities passed; known raw-template shell diagnostic mismatch remains. All native Mac results/failed attempts/closure are retained separately. No public Darwin-x64 promotion. T15 registered validation next; T16/T17 and full-story human BUILD approval remain outstanding.


### T15 broader compatibility closure (2026-12-12)

On `a6adfd1cd`, actual Mac batch `ffae8f82-d522-4a68-9438-9887a8bfbc70` completed twelve files with {'tests': 41, 'pass': 41, 'fail': 0, 'cancelled': 0, 'skipped': 0, 'todo': 0} and confirmed actor closure. Full evidence is S001/evidence/s1-t15-macos-final-2026-12-12. Native Linux signed source-consumer update/handoff/cancellation/rollback and MCP/start/malformed state passed in `825e422e-92d0-4d52-84b3-dd15b6471275`, after shipping exact AJV/compiled module closures in the fixture and removing its runtime-helper shortcut. No Orb VMs were started/stopped. Linux migration3, applicable shell3 and packaging5 passed. Earlier T15 registered attempts are retained: first 109pass/2missing cases, second111pass but rejected broader evidence. Final gate mapping covers changed regression/source-consumer files and core WSL boundaries under the 600-second shared gate budget; the earlier 111-case proof covers unchanged production entry guards. T15 revalidation next. Original worktree remains owned by the other active chat; current work is only work/wsl-s1.


T15 umask closure: registered77-case run on `8a5c707d9` had75pass/2 source-consumer failures before migration assertions; the daemon inherits umask002 and the signed fixture had inherited group-writable checkout modes. Product ownership refusal was correct. The fixture now sets/restores its own022 umask; the real canonical source-consumer update/handoff/rollback and MCP/start/malformed scenarios passed under a coordinator launched with umask002 in `5712f4bd-3162-4269-ae4d-f0c47e3f335d`, cleanup confirmed. Evidence retained at S001/evidence/s1-t15-umask-2026-12-12. Mac41/41 remains valid (only the Linux consumer fixture changed). Rewritten T15-IMPLEMENTATION.md leads with current facts and identifies all superseded failures. Revalidate77 mapped cases next.


T15 completed: registered validation on `f0de77892` passed all77 mapped cases with clean typecheck; persisted TASKS build verdict at2026-12-11T19:07:02.911Z is pass: repository assertions and retained native evidence satisfy all four checks. The MCP transport timed out at300s, but the daemon completed and persisted the governed result; no duplicate validation was started. T1–T15 now pass. Commit/push these gate records, then admit T16 through registered build implement. T16/T17 and full-story human BUILD approval remain outstanding.

### T16 native enrollment progress (2026-12-12)

T16 is admitted in the isolated `work/wsl-s1` checkout. Fresh native preflight and
owned-runtime verification passed. Four native enrollment steps passed with
Windows/Linux child and metadata-descriptor closure: fresh-empty enroll/retry and
profile-A generations1/2. Both generations share installation
`ffe0197a-61bf-4a3a-8846-18d69c7211f9`; the separate fresh/retry installation is
`685fe62e-a7a6-4ed9-a1ce-52c2b0df0c00`. Full retained public evidence and exact
initial harness are S001/evidence/s1-t16-native-2026-12-12. T16 installer maximum
is now18; include it in every later issuer helper. Native boot was
`a464d1cc-8801-4aaa-bb2b-1b6b6ce4c7a5`.

Windows returned to a wallpaper-only display and the next console job did not
post a result; user unlock is pending. The owned host dispatcher was stopped
only after the current VM job completed with closure. No VM/distribution reset
or security/default/clock changes. There are no active test coordinators or
known active native cases. Do not rerun an unclosed or unknown native job blindly.

Resume from isolated ignored `.insrc/tmp/t16-wsl/`: existing four passes are in
`results/`; `run-queue.py` coordinates a hash-pinned fixed current-user Windows
worker `queue-worker.ps1`. It is prepared but **not launched**; `queue-state.json`
must not already exist before a new queue. The worker runs only four fixed job
kinds and keeps console automation out of subsequent jobs, so display lock does
not require repeated sign-in. Dispatch it once using the original ignored T9
SPICE bridge after unlock; run the isolated queue controller. Queue/transport
URLs and issuer PEMs are private: never print or commit them. The issuer reads
original T9 test keys by reference, and both main/supplemental issuers include all
current counters. Fixed scripts, native jobs, receipts and inputs must remain
hashed and bounded. Native refusal/ACL/argv cases and all remaining fault/profile
cases still need execution; supplemental harness is prepared in isolated
`.insrc/tmp/t16-wsl-sentinel/`. Full details are S001/T16-IMPLEMENTATION.md.

Do not validate T16 from partial evidence, begin T17 before T16 passes, or present
partial Story BUILD approval. T17 still requires a fresh exact WSL source/native
build and the complete native component inventory.

### T16 native execution complete; registered validation next (2026-12-12)

User authorized a Windows VM restart after the login UI stopped responding even
to direct hypervisor keyboard/graphics-reset input. The recovered VM returned to
PIN sign-in; user signed in. A fixed current-user test queue then ran without
further display input and stopped cleanly after109 jobs. Its receipt is retained.
No new VM/default/clock/security changes were made during the test queue.

All101 main enrollment steps (50cases), nine supplemental steps (sixcases),
preflight13, shell32argv20, native Windows profile217 and wrong-selection2 passed.
Final evidence: S001/evidence/s1-t16-resumed-2026-12-12/summary.json. Across enrollment,
7,067 native Windows calls have confirmed closure; Linux subreaper/ECHILD and
metadata-descriptor closure are verified. Every required case is present, with no
failures/skips. Partial/denied/missing/legacy state is retained/fenced, not adopted.
Initial T16/T9/T11 evidence remains historical and unchanged. Installer maximum is
now124 (supplemental issuer); future issuers must include both T16 state files.
Fresh Linux boot is2a16468a-8d86-4e18-a6fe-8acd143cf821; stable tuple remains Windows
26300.9974/WSL3.0.5.0/Ubuntu24.04.5/glibc2.39/kernel6.18.58.1. Native worker/controller
are stopped; no active native job or test coordinator remains.

Commit the final native evidence/task note, run registered T16 validation using its
three exact live test names, retain the governed verdict, then admit T17. T17 still
needs a fresh exact source/runtime/npm/native build on WSL ext4 and every required
native component/credential cleanup proof. No partial BUILD approval. Neither this
S1 evidence nor the private test queue enables production support or creates an S8
receipt. Original v2 worktree remains owned by the other chat.

T16 registered validation passed on f3415509c: all three checks satisfied, full
TypeScript check clean, all three live subjects recorded as builder-reported
passes and independently checked against native fixtures/receipts. The gate
verified118 resumed and21 initial retention hashes,110 steps and7,067 native
closures. Registered verdict retained beside the final summary. Commit governed
BUILD/TESTS records, then admit T17; no partial Story approval. Windows is still
accessible after waking its display; no additional sign-in was needed.


### T17 fresh source build blocked at model catalog check (2026-12-12)

T16 governed records were committed/pushed at 0b24f5379. T17 admission and complete
reuse analysis succeeded. A fresh exact 0b24f5379618e931447a3f5630831ea415cda573
source clone on WSL ext4 installed 680 packages with authenticated owned Node
22.22.1/npm. The source build failed at scripts/check-model-definitions.mjs:
the eager catalog logger opened guarded application paths before authenticated
entry admission. The guard must remain intact; structural build validation must
avoid application state/logging. No native inventory or T17 qualification exists.

Failure/stack and confirmed build-child cleanup receipt are retained under
S001/evidence/s1-t17-build-failure-2026-12-12. Failed WSL fixtures are retained;
confirmed actor closure does not mean fixture deletion. Source transfer initially
hit the existing 160 MiB asset bound; SHA-verified parts plus a prerequisite-checked
head bundle succeeded without changing that bound. No provider access or production
activation was attempted.

The defect was triaged small and recorded through the issue workflow as
ISSUE-72dd981922705b78, pending human approval at
`docs/standalone/keep-model-definition-build-validation-independent-E2026121272dd9819/ISSUE.md`.
No implementation changes have been made. After explicit approval, follow the
registered bugfix build route, add meaningful regression coverage, validate and
rebuild a NEW clean source candidate in WSL. T17 still requires all native cases,
isolated Secret Service CRUD/deletion and complete closure plus registered
validation. Story BUILD approval remains after all 17 tasks pass.


### Model-check defect approved and implemented; Windows locked (2026-12-12)

User approved ISSUE-72dd981922705b78. Registered approval and standalone build
admission succeeded. Source fix committed at 7ca3a7c0f, generated admission records
at 0a0b953bb; both pushed on work/wsl-s1. The structural build checker now selects
the existing path-free logging context before importing the catalog validator.
WSL application-path admission remains unchanged. No new production authority.

Local and actual macOS coordinator runs each passed both model-check tests, no
skips/failures, complete builds and confirmed actor closure. Local full no-emit
typecheck also passed. Retained evidence is
S001/evidence/s1-t17-model-check-fix-2026-12-12; standalone S001/IMPLEMENTATION.md
records source impact and limitations. Mac candidate is now exact commit
0a0b953bbca397a9108ae550663ac56d9c3eca1e and has no active test coordinator.

Fresh WSL build intended for 0a0b953bb was dispatched as job
ae445a55-bb50-4cc0-9af2-5a2ebb31b9e3; read-only progress job
1637bb9d-8b1b-4f17-9234-81e682542d32 also has no receipt. VM display is locked;
user sign-in was requested. Do not assume a build ran, kill/restart the VM or
change lock/security settings. After sign-in inspect native progress and receipts
before another build. Re-dispatching a new loader changes the shared loader body,
so old delayed loaders may correctly refuse their old hash. The interrupted first
r2 helper bb597207-1fd5-4424-8668-3df532715427 was stopped during console startup
when the clean-source check caught newly generated admission records; it is not
native build evidence. The actual source build failure from the preceding attempt
is retained separately. No fresh native inventory has been verified.

Bugfix registered validation and human BUILD approval remain pending the actual
fresh WSL build. T17 complete native matrix and isolated Secret Service CRUD /
deletion / actor closure remain required; all Story tasks must pass before S1
BUILD approval. Test issuer floors remain installer124 and qualification3; any new
issuer must include T15 plus both T16 state files and original T9/T11 floors.


### T17 native work complete; registered validation next (2026-12-12)

Fresh exact a2ffa94b9 WSL ext4 source build passed in289347ms with owned authenticated
Node22.22.1/npm/pinned headers,682 packages/185 native artifacts, no unavailable
component. Full inventory and eighteen original build/controller files are retained;
both coordinators and the outer adopted child report confirmed closure.

All70 native cases passed without skip/failure, both actual candidate-byte/missing
keytar refusal tests passed before fixture creation and restored the candidate.
The complete result was exported by SHA before descriptor-relative deletion of
only the closed synthetic case-data root. Synthetic credential deletion and all
case/metadata handles/kernel-child closure are confirmed. Source/runtime/enrollment
state remains. Final Windows worker349d153c-5850-4d94-9ea7-8c9363efae7d stopped after
seven jobs. No active queue/controller remains. T17 issuer floors are now installer127,
qualification7, latest epoch in isolated .insrc/tmp/t17-wsl/issuer-state.json; future
issuers must include that file and earlier T9/T11/T15/both T16 states.

Evidence: S001/evidence/s1-t17-native-2026-12-12/summary.json and retention.json;
T17-IMPLEMENTATION.md explains the exact source/runtime, full matrix, actual refusal
checks, exported receipts, private synthetic-data disposal, failed attempts and
scope. First enrollment stopped at floor125, same-intent126 reconciled; first
negative test wrapper expected a hidden internal message and failed. Retain those
attempts; only the corrected final run passes. No state/floor/clock reset occurred.

Model-check defect BUILD-72dd981922705b78-s1 passed registered validation and was
presented; an explicit approval question is pending in chat. Do not auto-approve.
T17 still needs registered validation with its two exact live names. Then retain the
governed verdict/BUILD/TESTS/task records, present the complete S1 BUILD after all17
pass and obtain human approval. This remains partial S1 evidence, no S8 receipt or
production activation. Original v2 worktree remains owned by the other chat.


### T17 validation accepted native work; circular approval gate blocks (2026-12-12)

Registered T17 verdict accepted all four execution/profile/compatibility/scope
checks; typecheck clean in10668ms and both live subjects retained as builder-reported
passes (the gate did not rerun VM cases). It marked passed=false ONLY because the
last task acceptance asks for separate human Story BUILD approval. S1 tasks t1–t16
remain passed; t17 remains governed false on that approval criterion. Complete
implementation/native work must not be mislabeled as governed Story completion.

Both required insrc_present forms were tried: BUILD-b96c401021db48d8-s1 and
`docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/BUILD.md`; both returned
notPending. Do not ask for or execute S1 approval without successful presentation,
edit lifecycle JSON/MD, fake validation, or rerun hoping for a different judge.
The validate/present/approve ordering needs a governed resolution/user input.
No native code failure remains in that verdict. The independent historical root
trust/qualification signatures, exact binding, subject, harness and bootstrap
digest checks all passed; retained in independent-checks.json.

Model-check BUILD-72dd981922705b78-s1 has passing registered validation and was
successfully presented. Its approval question remains pending; user has not yet
said yes to that BUILD. It is distinct from S1. Preserve exact human gate discipline.
Native worker/controller are stopped, source/runtime/enrollment state retained,
only passed synthetic case data was disposed after external export. All current
changes are records/evidence; measured executable candidate remains a2ffa94b9.


### Critical self-review found qualification gaps (2026-12-12)

User requested critical self-review before approval. No approval action was taken.
T17-CRITICAL-SELF-REVIEW.md records two reproduced HIGH defects: native worker
pre/post pathname hashing can report completed after alternate initializer bytes
ran; disposal's independent absolute ancestor opens can delete a substituted
sibling tree and leave the authorized original while reporting deletion confirmed.
Local deterministic fault injections used only disposable review fixtures; no
VM/product data changed. Exact code matches retained T17 worker/disposal bytes.
Owned review run60e1d437-d848-428a-97ea-22323272195c closed cleanly; source/results/logs
are retained under evidence/s1-t17-critical-self-review-2026-12-12.

MED: credential fixture has only one setPassword, so it tests create/read/delete
but does not prove the update behavior previously claimed. Model-check build fix
itself appears sound. The known circular governance gate is separate from these
new qualification findings. Hold S1 approval; route fixes through tracked defect /
approval / build / validate and repeat affected exact-candidate qualification.
The previous70/70 VM smoke result remains historical and does not cover these
interleavings or credential update. Do not rewrite historical verdicts or treat
review notes as source fixes, formal CRs or lifecycle approvals.
