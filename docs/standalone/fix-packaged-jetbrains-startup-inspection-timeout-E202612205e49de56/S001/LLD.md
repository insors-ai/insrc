<!-- insrc:artifact LLD-5e49de56a1b71e1f-s1 -->

# LLD: STORY-5e49de56a1b71e1f-s1 — Fix packaged JetBrains startup inspection timeout on macOS

## Summary

**Epic:** `fix-packaged-jetbrains-startup-inspection-timeout`
**HLD base run:** `wf-1797827987694-7xfthv`
**HLD effective hash:** `31f663feaff7...`

The JetBrains startup inspector timed out while an independently observed predecessor was ready. The shared POSIX inspection invokes runtime verification in both the packaged inspector and installed manager. Bound the file reads in each published-runtime verification and measure how much time it saves under IDE startup. Acceptance requires the exact packaged offer and native terminal within the existing deadline, followed by a ready successor and confirmed graceful teardown.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [References](#8-references)

## 1. Epic impact analysis

**Does not apply**: The approved issue is a standalone Story.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `verifyRuntimeEntry`

```typescript
verifyRuntimeEntry(root: string, identityInput: RuntimeIdentity, external?: AbortSignal, protection?: RuntimeProtection): Promise<void>
```

**Parameters:**
- `root: string` — Canonical runtime verification root bound by the caller
- `identityInput: RuntimeIdentity` — Pinned Node version, platform and archive identity
- `external: AbortSignal` _(optional)_ — Existing parent cancellation signal
- `protection: RuntimeProtection` _(optional)_ — Existing lane for published, staged or protection-transition verification

**Returns:** `Promise<void>` — Resolves once the complete runtime proof and all admitted file closes are confirmed.

**Errors:**
- `InstallerError` when Inventory, ownership, link, mode, size, byte or identity validation fails, or a file close is uncertain.
- `AbortSignal.reason` when The parent cancels or the existing verification deadline expires.

**Preconditions:**
- Preserve existing canonical root and target checks. For published POSIX runtimes, allow at most four regular-file verifications in flight within one walk. Directory membership and directory completion remain owned by the walk.

**Postconditions:**
- Verify the complete pinned inventory with the existing no-follow, ownership, protection, identity, size and digest checks, including the npm and headers evidence.
- Observe cancellation between admissions. Stop admission on failure or cancellation, settle admitted reads, and recheck their enclosing directory before accepting. When a read cannot confirm close, preserve its resource-close-uncertain result.
- The canonical inspector and installed manager retain their independent verified observations. The existing 15-second JetBrains observation and 30-second discovery deadlines apply.

## 4. Error paths

**Error cases**

- **A runtime file is missing, replaced, misprotected or has a different digest** (recoverable)
  - Detection: Retain complete inventory membership and existing same-open-file, mode, ownership, byte and digest validation for each admitted file. Recheck each visited directory after its descendant work settles.
  - Response: Stop further admission after the error, cancel sibling work cooperatively, drain owned closes and return the existing invalid or uncertain result.
  - User impact: The IDE withholds the upgrade offer when exact selection cannot be verified.
- **The read window expires or a file close cannot be confirmed** (recoverable)
  - Detection: Check the operation AbortSignal during admission and reads and retain a resource-close-uncertain outcome from any active reader.
  - Response: Stop admitting reads and settle the bounded active group. Report the existing cancellation or verifier failure. If any close is uncertain, preserve that result.
  - User impact: The IDE shows its existing timeout or uncertainty behavior and can retry on the next observation.
- **The selected controller or daemon changes during observation** (recoverable)
  - Detection: The existing observer compares selected receipt and endpoint identity, live lifecycle status and current controller snapshot before accepting the reply.
  - Response: Discard the observation. Require a fresh verified owner and selection before exposing an offer.
  - User impact: The IDE waits for an observation that matches the current installation.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| One large executable or fewer files than the read bound | Run only the existing file content validation required by the inventory and preserve size and buffer bounds. |
| An older selected manager, pre-selection install, busy operation or graceful drain | Keep each existing typed compatibility and owner observation path, including exact retry and drain proof. |
| An unpublished protection transition or a Windows runtime | Continue the current verification lane and outcome. Apply bounded parallelism only to the published POSIX read lane. |

**Invariants to preserve**

- Published runtime resolution checks the complete pinned inventory and closes admitted handles before exposing a verified result. [[c4]]
- The canonical packaged inspector and installed manager independently verify the selected control and runtime and bind a live daemon to the current receipt, release and snapshot. [[c3]]
- The JetBrains subprocess budget and fixture discovery deadline retain their existing bounds, and upgrade work begins through accepted native terminal consent. [[c1]]

## 5. Test strategy

**Test framework:** `Node 22.22.1 test coordinator with node:test and TypeScript fixtures, focused JetBrains Gradle/JUnit tests, and the isolated exact UTM JetBrains harness.`

**Test levels**

- **unit** — Verify the published runtime reader's concurrency, complete coverage and cancellation contract.
  - Subjects: `Published runtime verification bounds file reads and checks all pinned entries`, `Verification closes every admitted reader on corruption or cancellation and preserves uncertain closure`
  - Fixtures: `An owned protected runtime fixture instrumented to count admitted asynchronous reads and close completion without wall-clock thresholds.`, `Inventory tamper, absent or extra entries, link and owner/mode violations, and changed file or directory identity.`
- **integration** — Run the ordinary packaged inspection path and verify exact live selection and compatibility.
  - Subjects: `Canonical POSIX installer discovery preserves exact bundle and dev readiness and rejects invalid owner evidence`, `JetBrains upgrade discovery preserves the shared deadline, exact selection and terminal admission`
  - Fixtures: `Use the existing canonical installer discovery and focused JetBrains installer tests.`
- **smoke** — Prove the startup timeout is resolved under the failing workload before claiming qualification.
  - Subjects: `macOS UTM packaged JetBrains dev install and upgrade after runtime verification change`
  - Fixtures: `Same USB-backed UTM profile, OrbStack stopped, separately sealed predecessor and successor, UI startup timing evidence, exact offer and terminal within 30 seconds, normal IDE connection to a distinct ready successor and graceful receipt plus actor and transport closure. Report comparable cold and warm inspection durations.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `JetBrains upgrade discovery preserves the shared deadline, exact selection and terminal admission`, `macOS UTM packaged JetBrains dev install and upgrade after runtime verification change` |
| `ac2` | `Published runtime verification bounds file reads and checks all pinned entries`, `Verification closes every admitted reader on corruption or cancellation and preserves uncertain closure`, `Canonical POSIX installer discovery preserves exact bundle and dev readiness and rejects invalid owner evidence` |
| `ac3` | `macOS UTM packaged JetBrains dev install and upgrade after runtime verification change` |

## 6. Migration

**State before:** The analyzed packaged inspector and installed manager each resolve the canonical installed control and pinned runtime before accepting exact readiness.

**State after:** The published POSIX runtime verifier overlaps bounded regular-file reads while keeping the same verification result, closure and process boundaries.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Ship the verifier through the ordinary build and packaging path. Existing receipts, runtimes, owner frames and installed selections are read through their current contracts. — ↩ rollbackable

**Backward compat:** Existing managers, adapters and runtime inventories continue to use their current request, receipt and projection formats. A rollback uses the prior installer package and can still read the same verified state.

## 7. Alternatives considered

### 7.1 a1: Bound concurrent runtime verification — **CHOSEN**

Keep the two verified observations and shorten their runtime file reads.

Retain the shell, bundled discovery, and installed-manager sequence. Use bounded concurrency within each independent set of regular files in the shared pinned-runtime verifier while retaining full membership, byte, protection and identity checks.

### 7.2 a2: Single-process selected observation

Consolidate verification and lifecycle projection in the packaged inspector.

Move the selected lifecycle observation into the packaged process for supported installations. The new boundary would still validate the selected manager, native binding, runtime, controller revision and daemon frame and retain compatibility for older managers.

**Rejected because:** Can avoid repeated runtime reads, with broader changes to the trusted observer and compatibility behavior.

## 8. References

- **[[c1]]** `doc` `docs/standalone/unblock-packaged-jetbrains-upgrade-discovery-macos-E20261220828c56c9/S001/evidence/macos-jetbrains-rerun.md`
- **[[c2]]** `prior-artifact` `ISSUE-5e49de56a1b71e1f`
- **[[c3]]** `code` `src/installer/discovery-entry.ts:102-133`
- **[[c4]]** `code` `src/installer/runtime-store.ts:82-142`
- **[[c5]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerControl.kt:14-38`
- **[[c6]]** `code` `src/installer/manager-observation.ts:101-178`
- **[[c7]]** `analyze-bundle` `design.story s1 published runtime verifier and test seams`
- **[[c8]]** `doc` `/Users/subhagho/work/projects/insors/.insrc-qualification-archives/jetbrains-macos-20261220/inspection-design-substeps.jsonl`
- **[[c9]]** `doc` `/Users/subhagho/work/projects/insors/.insrc-qualification-archives/jetbrains-macos-20261220/inspection-design-shell-stages.jsonl`
- **[[c10]]** `doc` `/Users/subhagho/work/projects/insors/.insrc-qualification-archives/jetbrains-macos-20261220/inspection-design-baseline.jsonl`
- **[[c11]]** `code` `src/installer/__tests__/runtime-store.test.ts:81`
