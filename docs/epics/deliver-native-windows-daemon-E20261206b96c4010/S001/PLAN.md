<!-- insrc:artifact PLAN-b96c401021db48d8-s1 -->

# Plan: STORY-b96c401021db48d8-s1

## Summary

**Epic:** `deliver-native-windows-daemon`
**LLD run:** `wf-1796560213150-cvi74u`
**LLD effective hash:** `5a34b3c69ee4...`

Build the S1 foundation in 17 ordered tasks: exact shared schemas, authenticated environment observation, recoverable private enrollment, immutable runtime/qualification identities and admission before installed-entry effects. Reuse existing owned Linux runtime/trust paths while preserving native Linux/macOS behavior and keeping later process, gateway, controller, IDE and delivery implementations in their own Stories. Finish with separate actual Windows/WSL enrollment and exhaustive candidate native-runtime qualification; unavailable evidence blocks qualification and no production or destructive authority is enabled.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Implement exact sc1/sc2 codecs and independent golden vectors | M | draft r1 | — | unit: contract: WSL V1 schemas preserve HLD fields and reject malformed or unknown authority | [[c1]] [[c2]] [[c7]] |
| 2 | **`t2`** Implement immutable execution subjects and stable environment fingerprints | M | draft r1 | `t1` | unit: contract: WSL fingerprints distinguish stable context and exact artifact inputs | [[c5]] [[c7]] |
| 3 | **`t3`** Verify distinct installer, isolated qualification and production authority | M | draft r1 | `t1`, `t2` | unit: unit: WSL admission rejects mismatched registration user runtime and qualification; unit: contract: WSL grants admit full isolated paths without measured policy edits; integration: integration: WSL qualification evidence cannot promote production support | [[c1]] [[c5]] [[c6]] [[c7]] [[c9]] [[c12]] |
| 4 | **`t4`** Implement bounded Windows selection and registration observation | L | draft r1 | `t1`, `t3` | integration: Fixed Windows probe rejects argv injection, localized identity, substituted registration and unauthenticated bootstrap | [[c1]] [[c3]] [[c7]] |
| 5 | **`t5`** Implement read-only Linux identity, filesystem and capability preflight | M | draft r1 | `t1`, `t3` | unit: unit: WSL detection cannot be bypassed by removing or forging environment hints; integration: Linux preflight rejects foreign nested mounts, missing interop and unsafe user context before effects | [[c3]] [[c4]] [[c7]] |
| 6 | **`t6`** Implement private Windows profile generations and pending records | M | draft r1 | `t1`, `t4` | integration: Private host profiles refuse broad ACL/reparse substitution and uncertain generation publication | [[c1]] [[c3]] [[c7]] |
| 7 | **`t7`** Implement bounded Linux empty-anchor reservation and enrollment journal | M | draft r1 | `t1`, `t3`, `t5` | integration: Empty Linux anchor reservation never adopts legacy content or opens product stores | [[c1]] [[c3]] [[c7]] [[c9]] |
| 8 | **`t8`** Join host and Linux enrollment into idempotent recoverable publication | L | draft r1 | `t6`, `t7` | integration: integration: WSL enrollment fences concurrent and interrupted generations; integration: integration: WSL preinstall enrollment needs no daemon and retains uncertain anchors | [[c1]] [[c3]] [[c7]] |
| 9 | **`t9`** Package the authenticated S1 bootstrap and fixed environment operations | M | draft r1 | `t3`, `t4`, `t5`, `t8` | integration: Packaged S1 bootstrap authenticates fixed assets without host Node or application daemon | [[c1]] [[c3]] [[c6]] [[c7]] [[c8]] [[c9]] [[c11]] |
| 10 | **`t10`** Produce exhaustive candidate native dependency and tool inventory | M | draft r1 | `t2`, `t5`, `t9` | unit: Native inventory follows candidate lock/resolver closure and detects an omitted native binary | [[c5]] [[c6]] [[c7]] [[c8]] |
| 11 | **`t11`** Exercise native modules in owned disposable qualification fixtures | M | draft r1 | `t3`, `t9`, `t10` | smoke: Disposable native fixtures prove parser/storage/flock/credential operations and exact owned closure | [[c4]] [[c5]] [[c6]] [[c7]] [[c8]] |
| 12 | **`t12`** Gate installed shell/runtime wrappers before fallback or dispatch | M | draft r1 | `t3`, `t5`, `t9` | integration: integration: installed WSL entries refuse before fallback or startup effects | [[c1]] [[c5]] [[c6]] [[c7]] [[c8]] [[c9]] [[c11]] |
| 13 | **`t13`** Put direct daemon admission before effectful dependency loading | L | draft r1 | `t3`, `t9`, `t12` | integration: Direct daemon refusal precedes actual effectful/native import and first store-open sentinel | [[c6]] [[c7]] [[c8]] [[c9]] |
| 14 | **`t14`** Gate direct CLI and MCP entry imports and source recovery bootstrap | M | draft r1 | `t3`, `t9`, `t12` | integration: Direct CLI/MCP/recovery entry admission preserves TTY, stdio and no-daemon bootstrap | [[c1]] [[c6]] [[c7]] [[c8]] [[c9]] |
| 15 | **`t15`** Validate S1 boundaries and existing-platform compatibility | M | draft r1 | `t8`, `t10`, `t11`, `t13`, `t14` | integration: integration: WSL guards preserve qualified Linux and macOS runtime selection; integration: integration: WSL qualification evidence cannot promote production support | [[c2]] [[c5]] [[c6]] [[c7]] [[c8]] [[c9]] [[c10]] [[c11]] |
| 16 | **`t16`** Qualify actual Windows/WSL preflight and private enrollment | M | draft r1 | `t4`, `t5`, `t8`, `t9`, `t15` | live: live: Windows WSL preflight records the exact supported Linux environment; live: live: Windows WSL selection rejects wrong context and unavailable capabilities; live: Native Windows ACL/reparse/argv and host-Linux enrollment fault matrix retains exact closure | [[c1]] [[c3]] [[c4]] [[c7]] [[c10]] |
| 17 | **`t17`** Qualify exact owned runtime and every native component in WSL | M | draft r1 | `t10`, `t11`, `t15`, `t16` | live: live: WSL owned runtime builds and exercises all required native components; live: Changed candidate native bytes or missing required case cannot reuse prior S1 qualification | [[c1]] [[c3]] [[c4]] [[c5]] [[c6]] [[c7]] [[c8]] [[c9]] [[c10]] |

### 1.1 TASK-b96c401021db48d8-s1-t1 — Implement exact sc1/sc2 codecs and independent golden vectors

Add the approved WSL environment, enrollment, release/evidence and admission type/codec assets in the proposed S1 shared modules. Export closed versioned schemas for later Node/JVM/Shell consumers without importing their implementations. Existing APIs remain unchanged.

**Acceptance checks:**
- Every owned HLD r4 sc1/sc2 declaration matches approved S1 LLD r2 exactly; selection has no invented installation identity, and enrollment is separate from application installation.
- Bound UTF-8 input to 64 KiB, reject duplicate/unknown keys, unsafe integers, invalid Unicode, versions and malformed identifiers; preserve structured refusal and unavailable rather than unknown-as-absent.
- Independent positive/negative golden fixtures document schema versions and require no VM; generated declarations are not qualification evidence.

### 1.2 TASK-b96c401021db48d8-s1-t2 — Implement immutable execution subjects and stable environment fingerprints

Add canonical subject/evidence encoding in proposed src/shared/wsl-evidence.ts. Inventory exact measured source/tree/lock/runtime/npm/native/helper/schema/client/policy bytes and stable environment coordinates; keep external authorizations/evidence outside their own execution subject.

**Acceptance checks:**
- Canonical sorted-key UTF-8 and domain separation match independent golden hashes; arbitrary field reordering cannot alter meaning and byte/topology/identity changes invalidate the subject.
- Volatile boot/free-space/counters and designated per-case fixture identities are live checks, not accidental stable fingerprint inputs; stable registration/backing/mount/policy changes do alter the environment fingerprint.
- Full later candidate output changes require affected S1 reruns; no public-enable flag, post-test policy edit or reclassification of old evidence.

### 1.3 TASK-b96c401021db48d8-s1-t3 — Verify distinct installer, isolated qualification and production authority

Implement proposed src/shared/wsl-runtime-admission.ts using existing release trust primitives with distinct WSL domains, key roles, sequence/revocation floors and lane owners. Installer bootstrap authenticates independently of application payload/daemon. S1 verifies generic production envelopes without importing S8.

**Acceptance checks:**
- A digest/ref/actorsClosed boolean alone never grants authority. Verify genuine signature/key role, immutable subject, policy and current exact installation/environment before admission.
- Installer role permits only fixed preparation/observe/enroll/status/install/recovery controls; qualification permits actual guarded product execution only in matching private qualification anchor/harness/fixture namespace; it never admits production/user data.
- Production requires distinct signed activation referencing exact immutable subject and published delivery receipt digest. No keys/signing/finalization or receipt approval validation is implemented here; release owner/S8 owns it.
- Keep native/full-system Linux evidence and Darwin trust paths unchanged; WSL gets a distinct verifier, never relabeled Linux qualification or an environment override.
- Read independently authenticated current per-role sequence/revocation floors and serialize durable floor handling before admission. Stale/revoked/interrupted or unprovable floor state refuses; no rollback or WSL rewrite of native Linux/Darwin floor formats.

### 1.4 TASK-b96c401021db48d8-s1-t4 — Implement bounded Windows selection and registration observation

Add proposed scripts/wsl-environment.ps1 read-only host probe using current token SID, trusted system wsl.exe, explicit distro/non-root user argv, WslGetDistributionConfiguration and versioned registration/backing identity observation. This is S1 fixed bootstrap discovery, not S3 gateway/session.

**Acceptance checks:**
- Authenticate fixed bootstrap/inventory before execution; use qualified argv/encoding, scrub loader/Node/shell/WSLENV influences and never accept caller executable paths, localized list parsing or ambient host Node.
- Observe name/registration/backing identities before and after Linux probe, reject duplicate/replaced/unrecognized layouts; documented distro configuration API is not misrepresented as returning a registration GUID.
- Only selected distro may cold-start; do not install/convert/update/terminate/shutdown or change defaults. Bounded versioned JSON stdout and stderr diagnostics enforce warm 15 s/cold 120 s budgets with explicit timeout/unavailable.
- Fixture tests cover injection/encoding/context errors; real Windows API/quoting/layout evidence remains mandatory in t16, never passed from Linux mocks.

### 1.5 TASK-b96c401021db48d8-s1-t5 — Implement read-only Linux identity, filesystem and capability preflight

Add proposed scripts/wsl-environment-probe.sh and src/shared/wsl-environment.ts Linux observations under the fixed authenticated bootstrap. Observe actual UID/GID/home/boot/kernel/glibc/interop and mounts for state/runtime/source/build/fixture roots without opening stores or implementing S2 process lifetimes.

**Acceptance checks:**
- Record exact live host/WSL/kernel/distro/architecture/user and capability inputs; require non-root explicit user and admitted stock-kernel/version profile. Hints trigger conservative WSL detection, never permission; unsetting/forging env cannot hide known WSL kernel markers.
- Independently verify Windows context through required interop; missing interop, unknown kernel or context mismatch returns explicit unavailable/refusal.
- Require actual WSL Linux ext4 identities and no-follow paths, reject DrvFS/9P/CIFS/NTFS, symlink escapes/nested foreign mounts; host profile metadata is not backend/pressure storage.
- Probe socket/peer credential, locks, rename/fsync/no-follow and reused native capability availability only; no signal/lifetime/controller/cleanup implementation and no user volume pressure.

### 1.6 TASK-b96c401021db48d8-s1-t6 — Implement private Windows profile generations and pending records

Add S1 host persistence behind the fixed Windows utility: current-user-only local profile directory, opened-handle identity and ACL/reparse validation, OS locking, bounded pending records and compare-generation atomic publication. It stores selection/binding state, not releases.

**Acceptance checks:**
- Reject inherited broad write ACLs, reparse traversal, substituted paths and incompatible/partial records. Locked read/compare/publish/fsync/read-back never guesses success on uncertainty.
- A committed generation maps one profile to one installation; generation fencing is per profile and multiple profiles may share an installation without comparing unrelated generation counters.
- No implicit default selection, silent adoption, stale lock theft or user-state deletion; interrupted records remain inspectable by exact enrollment id.

### 1.7 TASK-b96c401021db48d8-s1-t7 — Implement bounded Linux empty-anchor reservation and enrollment journal

Add proposed src/shared/wsl-enrollment.ts Linux anchor primitives using canonical user namespace, descriptor-relative no-follow validation and durable private journal/index. Reuse source-installation durability patterns without changing source journal V1 or selecting/launching application releases.

**Acceptance checks:**
- Reserve a private installation UUID/purpose with zero release pins/no payload/no stores before host active publication. Reject unknown legacy/nonempty content, inaccessible state and partial anchors as recovery, never absence/adoption.
- Bind intent UUID, expected selection/generation and authenticated bootstrap digest. Same intent joins; different input/context refuses. Capacity and bounded records are checked before effects.
- Native reservation/flush/rename/read-back failures preserve exact pending evidence; no recursive stateRoot deletion, distribution/VHDX operation or unrelated fixture cleanup.

### 1.8 TASK-b96c401021db48d8-s1-t8 — Join host and Linux enrollment into idempotent recoverable publication

Implement enrollWslSelection from the approved sc1 contract over S1 fixed host/Linux primitives. Complete the exact pending/reserve/read-back/commit protocol before exposing WslBindingV1, without a daemon or S3/S5 dependency.

**Acceptance checks:**
- Prepare exact host/Linux intent/digests, durably reserve Linux anchor, publish host pending, verify both read-backs, commit Linux generation then host active pointer; never expose binding from one-sided progress.
- Inject faults/cancellation before and after each write/flush/rename/read-back and concurrent enrollment; retries reconcile same UUID/intent and do not allocate a second installation or steal a live/unknown owner.
- Empty verified anchor succeeds without payload/socket. Denied/legacy/partial state remains recovery. New boot reobserves capabilities without changing profile generation or reusing boot-specific handles.
- Keep source/managed lane selection, application startup and persistent COMMIT outside S1.

### 1.9 TASK-b96c401021db48d8-s1-t9 — Package the authenticated S1 bootstrap and fixed environment operations

Add proposed src/bin/insrc-wsl-environment.ts observe/enroll/verify/qualify developer/bootstrap operations and package the fixed host/Linux probes with release-owned Linux Node/npm. Integrate existing bootstrap/runtime asset packaging without introducing a general shell/control gateway.

**Acceptance checks:**
- No host Node prerequisite or ambient Node/bash fallback; fixed bootstrap authentication and owned runtime precede dispatch and do not need installed application or daemon peer.
- Verify canonical asset inventory/digests, preserved public filenames and immutable policy before measurement; reject changed/missing packaged bootstrap/runtime/probe assets.
- Only approved fixed operations/argv are accepted; no arbitrary executable/path/purge or app forwarding. S3/S5 later consume this authority without a reverse dependency.
- No package change enables WSL production support or introduces Windows-native daemon artifacts.

### 1.10 TASK-b96c401021db48d8-s1-t10 — Produce exhaustive candidate native dependency and tool inventory

Add an S1 qualification inventory producer that resolves the full actual lock/package tree and release helper bytes through the candidate resolver in a fresh Linux-filesystem checkout with authenticated Node22.22.1/npm and pinned native headers. Retain machine-readable hashed inventory rather than a fixed five-module allowlist.

**Acceptance checks:**
- Inventory all resolved native packages including tree-sitter and every shipped grammar, LMDB, LanceDB, DuckDB, fs-ext, keytar/libsecret and additional actual native/transitive dependencies from the lock tree; record ELF architecture/linked libraries and compiler/build inputs.
- Record exact source/lock/build/native/helper/tool and Node/npm/archive digests plus Bash/Git/compiler/Python/package binaries. Use npm ci/build in the fresh candidate checkout, never user stores or launch-time npm/build.
- CLI/Ollama presence is inventory only, without credential output, cloud REST or live LLM calls. Missing prerequisites are explicit unavailable; no host package installation/elevation is performed implicitly.

### 1.11 TASK-b96c401021db48d8-s1-t11 — Exercise native modules in owned disposable qualification fixtures

Add S1 bounded owned qualification cases for actual candidate native module loads/operations, independent from product user stores. Preserve the candidate inventory/evidence and verified teardown outside the fixture roots.

**Acceptance checks:**
- Exercise every parser grammar, LMDB and Lance persistence, DuckDB query, flock and required native/helper load paths through candidate resolution. Any additional inventoried native component has a declared proving load/operation case.
- Credential CRUD uses synthetic data in a disposable D-Bus/Secret Service session with confirmed deletion. No user keychain/credential copy or product CLI direct store access.
- Retain owned child/fixture closure and bounded logs/case IDs/expected and observed outcomes; missing required case/dependency/closure is unavailable/fail, not skip/pass.
- Use only isolated fixture namespaces under matching qualification grants; no full backend/provider/lifecycle suite or destructive cleanup is claimed.

### 1.12 TASK-b96c401021db48d8-s1-t12 — Gate installed shell/runtime wrappers before fallback or dispatch

Integrate S1 role-aware admission into scripts/node-runtime-env.sh, scripts/insrc, scripts/insrc-mcp and scripts/daemon-ctl.sh plus authenticated runtime resolution. Keep Linux artifact target versus WSL deployment policy separate; source routing cannot replace installer authority.

**Acceptance checks:**
- Fixed installer/bootstrap routes work without selected payload/daemon; source/bundle application routes require exact enrolled binding/runtime/policy and qualification or production grant before effects/fallback.
- Reject changed/corrupt/absent trust/context and environment-selected bypasses before package install/build, runtime fallback, protected dispatch or store startup; possibly-written errors are not retried.
- Preserve native Linux/macOS verified runtime behavior, original shell public filenames and existing source journal/recovery/rollback floors. No S5 lane controller or Windows IDE provisioning changes.

### 1.13 TASK-b96c401021db48d8-s1-t13 — Put direct daemon admission before effectful dependency loading

Restructure src/daemon/index.ts entry initialization so S1 verification runs before effectful/native imports, handler/store startup or fallback, while preserving out/daemon/index.js and current daemon behavior on qualified existing platforms.

**Acceptance checks:**
- Direct compiled daemon entry enforces the same exact role/context/grant as shell entry before first native load/store open or process side effect; independent sentinels prove actual module ordering rather than source-text order.
- Preserve daemon IPC methods/payloads, registry-only repo membership, native lifecycle startup/recovery and database ownership; no S2 persistent owner, S3 transport or S5 operation-ledger work is introduced.
- Development/test admission stays explicit and cannot impersonate installed qualification/production via env flags. Real WSL native evidence remains required in t16.

### 1.14 TASK-b96c401021db48d8-s1-t14 — Gate direct CLI and MCP entry imports and source recovery bootstrap

Integrate S1 admission into src/cli/index.tsx, src/bin/insrc-mcp.ts and relevant release/source recovery entry boundaries before logger/UI/session/native effects. Preserve dynamic imports, TTY/stdout semantics, public compiled entry paths and independent trusted installer/recovery access.

**Acceptance checks:**
- Direct compiled CLI/MCP and release-owned recovery paths refuse unqualified application execution before effects; bootstrap observe/enroll/verify remains usable without payload/socket.
- Do not rely on sibling static import order. Use real execution/module-load sentinels for logger/session/UI/native/store imports and unchanged command wrapper/public paths.
- Preserve TTY requirement, MCP stdout framing/log routing, native Linux/macOS sessions and independent source trust; no terminal/MCP registration, gateway or IDE integration from S3/S6/S7.

### 1.15 TASK-b96c401021db48d8-s1-t15 — Validate S1 boundaries and existing-platform compatibility

Run focused deterministic/contract/enrollment/entry tests and required existing runtime/source/trust regressions through the owned Node22 coordinator. Recheck generated assets, exact shared declarations and absence of sibling imports before native qualification.

**Acceptance checks:**
- All approved S1 test strategy items have task tests and concrete negative expectations. Cover no-daemon enrollment, independent profile generations, stale/replaced registration, wrong key/purpose/floors and production refusal without its own grant.
- Run affected node-runtime policy/store/bootstrap/CLI/shell/Python/migration/packaging/source-consumer and release-trust tests. A native test skipped for missing fixture is unavailable coverage and cannot qualify S1.
- Shared runtime/helper changes retain actual qualified Linux and macOS evidence for affected native behavior; unchanged historic evidence is fingerprint-scoped. No deprecated insrc-ide gate.
- No S1 status/schema/asset change alters S2-S8 ownership/shared contracts; preserve historical T6, T7 cleanup refusal and existing source V1 integrity.

### 1.16 TASK-b96c401021db48d8-s1-t16 — Qualify actual Windows/WSL preflight and private enrollment

Run actual fixed host/Linux observation, native Windows ACL/reparse/quoting/API and cross-host enrollment failure/concurrency cases in the explicitly selected VM/WSL context. Capture real tuple/identities and native scope/fixture closure; a proposed profile or Linux mocks cannot qualify it.

**Acceptance checks:**
- Record actual Windows build/WSL/kernel/distro/glibc/user/registration/backing/ext4/capability context; explicitly verify host→Linux→host identity with version-qualified native APIs and argv/ACL/reparse behaviors.
- Exercise no-daemon fresh/empty enrollment, two independent profiles, concurrent and one-sided publication/faults, wrong distro/user, substituted registration, missing interop/capabilities and timeout mapping without changing user defaults or terminating user distributions.
- Retain exact case IDs, expected/observed outcomes, hashes, bounded logs and confirmed owned child/fixture closure. Missing access or any required case remains unavailable/failure, not skipped pass; t16 and t17 are both required for S1 qualification.

### 1.17 TASK-b96c401021db48d8-s1-t17 — Qualify exact owned runtime and every native component in WSL

Build the exact S1 candidate with authenticated owned Node22.22.1/npm and pinned headers in a fresh WSL Linux-filesystem checkout, then execute the complete inventoried native fixture matrix against the same verified context. Retain partial S1 evidence and compatibility proof without claiming later full delivery.

**Acceptance checks:**
- Match the exact candidate source/tree/lock/archive/runtime/npm/native/helper/policy inventories on an authenticated and measured WSL profile. For sequence 27, accept Windows build 26300.10251 and the measured replacement WSL2 registration on the retained ext4 filesystem, as specified by approved LLD-26daea15e41531ca-s1. Preserve the original T16 profile as historical evidence. Verify resolved x86 LanceDB bytes, linkage and operation.
- Run every required native parser/storage/flock/helper/credential smoke with synthetic fixtures and isolated disposable Secret Service. Capture actual build inputs/logs, expected/observed outcomes and complete child/fixture/credential deletion evidence outside fixture storage.
- No required skip or unknown closure qualifies S1. Missing prerequisites/management access remains unavailable and blocks S1 completion; actual affected Linux/macOS evidence remains required under t15.
- Publish exact partial S1 evidence and measured assets. Preserve product source, managed authority and historical T6/T7 refusal. S8 owns release qualification and activation. Qualification disposal is limited to the synthetic fixture. Separately authorized cleanup of closed VM caches is VM maintenance. Reuse existing verified receipts for sequence 27. A drive move alone requires no native reruns; later candidate changes require affected reruns.
- Maintain relevant structured S1 artifacts when implementation changes relationships. Complete per-task technical build validation for all Story tasks, then present the cumulative BUILD for separate human approval. That approval is required for S1 completion.

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| contract: WSL V1 schemas preserve HLD fields and reject malformed or unknown authority | `t1` |
| contract: WSL fingerprints distinguish stable context and exact artifact inputs | `t2` |
| unit: WSL admission rejects mismatched registration user runtime and qualification | `t3` |
| unit: WSL detection cannot be bypassed by removing or forging environment hints | `t5` |
| integration: WSL enrollment fences concurrent and interrupted generations | `t6`, `t7`, `t8`, `t16` |
| integration: installed WSL entries refuse before fallback or startup effects | `t9`, `t12`, `t13`, `t14` |
| integration: WSL qualification evidence cannot promote production support | `t3`, `t15` |
| live: Windows WSL preflight records the exact supported Linux environment | `t4`, `t5`, `t16` |
| live: WSL owned runtime builds and exercises all required native components | `t10`, `t11`, `t17` |
| live: Windows WSL selection rejects wrong context and unavailable capabilities | `t4`, `t5`, `t16` |
| integration: WSL guards preserve qualified Linux and macOS runtime selection | `t12`, `t13`, `t14`, `t15` |
| integration: WSL preinstall enrollment needs no daemon and retains uncertain anchors | `t7`, `t8`, `t9`, `t16` |
| contract: WSL grants admit full isolated paths without measured policy edits | `t1`, `t2`, `t3` |

## 3. References

- **[[c1]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/LLD.md#2-contract-details`
- **[[c2]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/HLD.md#5-shared-contracts`
- **[[c3]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/LLD.md#3-data-model-changes`
- **[[c4]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/LLD.md#3-data-model-changes`
- **[[c5]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/LLD.md#3-data-model-changes`
- **[[c6]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/LLD.md#3-data-model-changes`
- **[[c7]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/LLD.md#7-test-strategy`
- **[[c8]]** `code` `src/shared/owned-node-runtime.ts`
- **[[c9]]** `code` `src/shared/source-routing.ts`
- **[[c10]]** `doc` `docs/testing.md`
- **[[c11]]** `code` `scripts/node-runtime-assets.mjs`
- **[[c12]]** `code` `src/shared/managed-release-trust.ts`
