<!-- insrc:artifact LLD-fdc04e1480935f0b-s1 -->

# LLD: STORY-fdc04e1480935f0b-s1 — Qualify the pinned Intel macOS source runtime

## Summary

**Epic:** `qualify-pinned-intel-macos-source-runtime`
**HLD base run:** `wf-1796480038050-quou15`
**HLD effective hash:** `fdc04e148093...`

Qualify the existing pinned Intel macOS source toolchain on the available VM, then promote its existing target entry after authentic native evidence passes. Keep the current runtime API, ABI, installation binding and generated current IDE policy assets aligned; APFS mutation enablement remains the separate managed-temp task.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [References](#8-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal-shared

## 3. Data model changes

### 3.1 `Existing Intel target qualification state` — field-modify

Change only the existing darwin-x64 target's enabled state and qualification document reference after prequalification. Preserve its authenticated Node22.22.1 archive URL, digest, layout and all other target entries. Ownership/cardinality stay unchanged: the canonical target has one qualification reference, and the canonical policy generates one shell adapter plus one current VS Code and one JetBrains policy mirror. Older release policy remains disabled until updated; no new reader/schema or managed-release format is introduced.

**Call sites:**
- `scripts/node-runtime-policy.mjs`
- `scripts/node-runtime-policy.sh`
- `scripts/__tests__/node-runtime-policy.test.ts`

## 4. Error paths

**Error cases**

- **Archive/cache identity or native ABI mismatch** (recoverable)
  - Detection: Existing digest/inventory verification or the actual five-module native smoke fails under the selected owned executable.
  - Response: Keep Intel disabled; retain isolated logs and failed candidate without changing the selected user installation.
  - User impact: Intel installation remains explicitly unqualified until the failure is resolved.
- **Real dependency install, full build or owned lifecycle identity check fails** (recoverable)
  - Detection: The owned npm/coordinator exits nonzero, lifecycle trace names a different executable, or prepared input/output/actor-closure evidence is incomplete.
  - Response: Do not promote; fix or report the concrete failure and rerun the affected qualification.
  - User impact: No new Intel support is advertised from a partial or mocked run.
- **Canonical packaged-policy installation fails after promotion** (recoverable)
  - Detection: A second fresh private HOME/source install using generated canonical installer bytes fails bootstrap, native smoke, binding or supervisor verification.
  - Response: Do not accept the build; return the target to disabled until canonical qualification succeeds. Preserve all user daemon/store selections.
  - User impact: Public support cannot rely only on the prequalification policy fixture.
- **Generated policy assets drift or a test actor remains unconfirmed** (recoverable)
  - Detection: Asset parity tests or bounded-run child-close records fail verification.
  - Response: Regenerate through the existing generator or drain the exact owned actor before accepting evidence.
  - User impact: Packaging and qualification stay incomplete rather than silently diverging.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| No ambient Node/npm, or hostile version-reporting executables on PATH | The shared bootstrap selects the authenticated owned Node22.22.1 and matching npm; no host fallback. |
| Existing verified archive cache with network unavailable | Use the verified offline archive through the current bootstrap contract. |
| Current arm64/Linux targets or an unsupported Windows target | Preserve their existing enabled states and explicit Windows rejection. |

**Invariants to preserve**

- The six existing owned-toolchain exports and their installation/routing/recovery consumer contracts remain unchanged. [[c1]]
- Darwin-x64 uses the already recognized archive/policy target path; promotion adds no new runtime selector/schema. [[c2]]
- Unknown targets, including win32-x64, keep explicit unsupported behavior. [[c2]]

## 5. Test strategy

**Test framework:** `Existing TypeScript node:test runtime suites and canonical bounded coordinator, with actual Intel guest install/build/native probes retained as smoke evidence. ac1-ac4 below are local proving labels for the explicit standalone scope; no upstream acceptance IDs were supplied.`

**Test levels**

- **smoke** — Prove actual native compatibility before public promotion.
  - Subjects: `Actual Intel Node22.22.1/npm install, full build, lifecycle paths and five native module loads`
  - Fixtures: `Clean isolated Intel source checkout, authenticated pinned archive, private HOME and lifecycle identity trace`
- **smoke** — Prove promoted public policy rather than only an isolated qualification fixture.
  - Subjects: `Fresh canonical Intel packaged-policy source installation under absent or hostile Node/npm`
  - Fixtures: `Second fresh private HOME/source target, canonical generated installer, exact supervisor/binding inspection and owned cleanup`
- **unit** — Preserve canonical target and current adapter consistency.
  - Subjects: `Intel policy promotion and generated asset parity with unsupported-target rejection`
  - Fixtures: `Existing policy, packaging and current JetBrains policy tests`
- **integration** — Preserve ownership, environment sanitation, corruption refusal and bounded cleanup.
  - Subjects: `Owned runtime bootstrap and wrapper regressions retain identity and confirmed child closure`
  - Fixtures: `Existing native bootstrap/CLI/coordinator/shell/store tests and authenticated official archive`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Actual Intel Node22.22.1/npm install, full build, lifecycle paths and five native module loads` |
| `ac2` | `Fresh canonical Intel packaged-policy source installation under absent or hostile Node/npm` |
| `ac3` | `Intel policy promotion and generated asset parity with unsupported-target rejection` |
| `ac4` | `Owned runtime bootstrap and wrapper regressions retain identity and confirmed child closure` |

## 6. Migration

**State before:** The s1 policy-search bundle shows darwin-x64 recognized by existing archive/policy scripts but rejected as unqualified by generated shell policy and assertions. The owned-runtime bundle identifies the unchanged installation/routing/recovery consumer surface.

**State after:** The same authenticated Intel target is enabled through the existing policy entry only after native prequalification, generated asset parity, a fresh canonical packaged-policy installation and bounded regression/cleanup proof pass. Existing user selections and other targets retain their contracts.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Capture the exact Intel VM/runtime/source identities and qualify a clean isolated installation with the authenticated official archive and an explicitly isolated target policy; retain real npm lifecycle/build/native and actor-closure evidence. — ↩ rollbackable
2. After prequalification succeeds, promote the existing canonical Intel target reference and regenerate current shell/VS Code/JetBrains policy assets; update target assertions through the existing tests. — ↩ rollbackable _(needs: `native prequalification passed`)_
3. Run a second fresh source installation using canonical generated installer bytes and policy, without an ambient Node dependency; verify exact runtime/binding/supervisor identity and remove only the retained qualification job. — ↩ rollbackable _(needs: `canonical policy assets synchronized`)_
4. Accept only after bounded regressions and exact child/job cleanup are confirmed; on failure keep or restore Intel-disabled policy and preserve the user's prior selected installation and stores. — ↩ rollbackable _(needs: `canonical installation and regression proof passed`)_

**Backward compat:** No runtime API, policy schema, installation binding, DB contents or IPC shape changes. Previous releases keep their own Intel-disabled policy; current clients receive generated mirrors. Windows stays unsupported and existing enabled targets remain enabled. No managed-release format/platform expansion.

## 7. Alternatives considered

### 7.1 a1: Promote the existing qualified target entry — **CHOSEN**

Keep the current policy schema and attach authentic Intel qualification evidence through its existing qualification reference.

Use the current authenticated archive, owned-toolchain binding and target entry. Qualify the exact Intel distribution in isolated homes, then enable that existing entry and generate its current shell/IDE mirrors; retain source hashes, native results and actual lifecycle identities in the linked evidence document.

### 7.2 a2: Add a machine-validated promotion manifest

Introduce a separate per-target proof manifest validated by policy selection before enabling Intel.

Keep the same pinned distribution, but add a versioned qualification proof manifest and teach target policy selection to require its source/build/native identities. Generate shell and IDE proof consumption along with the target entry.

**Rejected because:** No upstream IDs or shared contracts are supplied. Although a proof ledger could enforce more detail, changing all policy consumers introduces a new contract the requested bounded target qualification does not need.

## 8. References

- **[[c1]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Six existing owned-toolchain exports in a 3,533-byte module; 12 graph importers across source installation, routing, transaction/recovery and native tests. Reuse these contracts without signature/stor"
- **[[c2]]** `analyze-bundle` `s1.analyzeBundles[1]` — "Analyzer text results confirm darwin-x64 is already recognized in policy/archive scripts while generated shell policy and existing assertions reject it as unqualified. Existing bootstrap/CLI/coordinat"
- **[[c3]]** `step-output` `s4`
- **[[c4]]** `step-output` `s5`
- **[[c5]]** `step-output` `s6`
- **[[c6]]** `step-output` `s7`
