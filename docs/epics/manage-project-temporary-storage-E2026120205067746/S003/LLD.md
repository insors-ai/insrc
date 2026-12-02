<!-- insrc:artifact LLD-05067746c91deddd-s3 -->

# LLD: STORY-05067746c91deddd-s3 — Publish explicit temp guidance to agents

## Summary

**Epic:** `manage-project-temporary-storage`
**HLD base run:** `wf-1796198484268-9se1w3`
**HLD effective hash:** `cc012f3d99a2...`
**Tracker:** [insors-ai/insrc#462](https://github.com/insors-ai/insrc/issues/462)

Add one canonical managed-temp section and keep managed-region boundaries across daemon refresh, VS Code packaged assets and JetBrains resources. Preserve user guidance and host opt-outs. The section supplies an ordered action contract shared with test fixtures. For a project-bound operation: (1) discover the required tools and probe insrc_temp_readiness for the admitted checkout and intended operation, (2) resolve via insrc_temp_resolve, (3) allocate scratch, cache or evidence via insrc_temp_allocate before writes, (4) for child work prepare a one-time supervised launch via insrc_temp_prepare_launch and pass only entry-scoped temp settings, (5) renew active lease with insrc_temp_renew, (6) wait for verified quiescence, (7) publish retained evidence or explicitly pin it with insrc_temp_pin, and (8) release via insrc_temp_release. Default evidence follows seven-day class retention. Retire a pin through insrc_temp_retire_pin after the hold obligation ends. A launcher crash never authorizes release.

Use a read-only end-to-end probe, not version claims from static text. Missing host/MCP configuration and absent tool listing mean unsupported. A new MCP with old daemon has no executable managed operations and also returns unsupported. A scope denial asks the agent to report repo admission; daemon offline or timeout reports unreachable; a current admitted operation error reports failed and may be retried. Only ready applies the managed requirement. Existing pre-cutover legacy behavior remains available where governed by the existing host rules. An already opted-in managed operation stops and reports an actionable failure before unmanaged writes or spawn. Packaged offline text explains discovery and its outcomes without calling nonexistent tools.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Diagrams](#5-diagrams)
6. [Interaction with shared contracts](#6-interaction-with-shared-contracts)
7. [Error paths](#7-error-paths)
8. [Test strategy](#8-test-strategy)
9. [Alternatives considered](#9-alternatives-considered)
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**: No earlier Story has an approved BUILD.

## 2. HLD context

> See **HLD-05067746c91deddd** § 2. Framework summary

**Rollout phase:** Phase B — cleanup and steering
**Owns:** `sc4` (Published managed-temp guidance)
**Consumes:** `sc1` (Managed temp scope and base), `sc2` (Temp ownership and deletion authority)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `s1`: Own authoritative base provenance, project and daemon scope, per-user metadata placement, launch reservation and borrower state, process observation, pin lifecycle, claim fencing and recovery, and the MCP/local contracts. Define the supported proof boundary and fail closed when it cannot be established. — owns `sc1`, `sc2`
- `s2`: Own supervised cadence, configured class retention, strict 85% mode selection, aged-unregistered progress, contained platform removal, volume telemetry and local pressure delivery. Reclaim only from a recognized scope using a valid claim and tested platform primitives. — owns `sc3`
- `s4`: Own the producer matrix, scoped child routing, caller-owned shutdown and evidence classification and publication. Qualify actual paths, native cache detachment and durable references, including readiness and sweep outcomes.

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `ManagedTempGuidance`

```typescript
interface ManagedTempGuidance { canonicalSource: string; managedRegion: string; requiredActions: readonly string[] }
```

**Returns:** `ManagedTempGuidance` — Canonical source and marker-delimited guidance for host parity and producer qualification.

**Errors:**
- `Managed temp tools unavailable` when Mixed-version host or older daemon. The instructions explain the availability check and safe stop for work that needs managed temporary storage.

**Preconditions:**
- Follow the repository's existing steering selection, opt-in and host lifecycle.

**Postconditions:**
- Guidance names the authoritative path and lease lifecycle. User-authored text outside managed markers is preserved.

### 3.2 `ManagedTempReadiness`

```typescript
type ManagedTempReadiness = 'ready' | 'unsupported' | 'scope-denied' | 'unreachable' | 'failed'
```

**Returns:** `ManagedTempReadiness` — Documented handling derived from Story 1 read-only readiness operation and tool discovery.

**Errors:**
- `Unsupported tool route` when MCP listing or backing daemon lacks the operation or platform capability.

**Preconditions:**
- Capability and scope are checked for this checkout and requested operation.

**Postconditions:**
- Ready alone enables the managed requirement. Managed runtime failures are surfaced before unmanaged output.

## 4. Data model changes

### 4.1 `Managed steering region` — invariant-change

The canonical source owns one temp guidance section. Each supported configured target has at most one managed region authored by injection. A target file can also contain arbitrary user guidance. Generated VS Code and JetBrains copies are packaging mirrors, with a parity check against the canonical section. Treat the ordered canonical action list and readiness matrix as the machine-checkable sc4 oracle. Package parity verifies exact managed section content and action order. Runtime tests use fake current/legacy MCP and daemon endpoints to check the named operations and status outcomes.

**Call sites:**
- `src/prompts/steering-block.md`
- `src/daemon/steering-inject.ts`
- `scripts/sync-client-runtime-assets.mjs`
- `vscode-plugin/src/hosts/steering-body.ts`
- `vscode-plugin/src/hosts/specs.ts`
- `jetbrains-plugin/build.gradle.kts`
- `src/daemon/status.ts`

## 5. Diagrams

- [Component dependencies](./component-dependency.html)

## 6. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `sc1` | consumes | Steering directs callers to resolve the full checkout path through the published MCP resolver and use the returned location. Host code neither hashes the path nor manufactures a project key. |
| `sc2` | consumes | Use Story 1's typed readiness and launch protection, lease renewal, evidence pin/retirement and verified-quiescence release. No ownership transfer is advertised until Story 1 supports it. |
| `sc4` | implements | Publish the ordered action list and readiness outcomes in the canonical section. S4 qualifies actual launches against those actions, and package parity checks the same section in all managed host deliveries. |

## 7. Error paths

**Error cases**

- **Host and daemon support different tool sets** (recoverable)
  - Detection: Status or MCP discovery lacks managed-temp support
  - Response: Publish the conditional availability wording and instruct the agent to surface the blocker before producing unmanaged temp.
  - User impact: The user can identify which runtime is missing support.
- **Existing file contains custom guidance** (recoverable)
  - Detection: Only a managed region is replaceable by existing inject and refresh.
  - Response: Keep notes, other sections and explicit opt-outs intact.
  - User impact: Custom steering survives refresh.
- **Refresh target cannot be written** (recoverable)
  - Detection: Existing injection reports a failed outcome.
  - Response: Surface the target failure and allow a later refresh; no partial rewrite or false readiness.
  - User impact: That target can still hold its previous instructions.
- **Tool listing and daemon differ** (recoverable)
  - Detection: Current MCP probe cannot execute the requested admitted capability
  - Response: Report unsupported, distinguish unreachable and scope-denied, and do not start an opted-in managed write.
  - User impact: Clear recovery action for missing capability or admission.
- **Packaged host is offline at install** (recoverable)
  - Detection: Managed block loads before compatibility can be probed
  - Response: Keep conditional discovery instructions and apply the requirement only after ready.
  - User impact: Existing host setup behavior remains available.
- **Managed operation fails after readiness** (recoverable)
  - Detection: Allocation, prepare launch or evidence call returns a transient or durable failure
  - Response: Stop before unmanaged writes, preserve protection already acquired and report the exact failed operation.
  - User impact: Avoids unsafe fallback.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Second refresh with the same managed block | Byte-stable output for unmodified targets. |
| Packaged asset used before daemon connection | Managed capability precondition is visible and tool calls are contingent on discovery. |
| Managed region already present | Replace only the managed region and preserve adjacent text and opt-outs. |
| MCP absent or old in either version direction | Keep conditional guidance; classify per readiness matrix. |

## 8. Test strategy

**Test framework:** `Repository test coordinator and Node test runner, with deterministic fixtures and injected clock or filesystem probes where necessary.`

**Test levels**

- **contract** — Exact agent actions and tool discovery
  - Subjects: `Guidance actions and capability matrix`
  - Fixtures: `Current and pre-capability daemon/MCP versions`
- **integration** — Managed refresh and package parity
  - Subjects: `Marked refresh preservation`, `Packaged steering parity`
  - Fixtures: `Opted-in and opted-out repos, custom text, supported host bundles`
- **contract** — Exercise reviewed cross-story failure boundaries
  - Subjects: `Exact ordered action oracle including reserve, quiescence, evidence hold and retirement.`, `Mixed MCP and daemon versions, missing host setup, admission denial, timeout and post-readiness operation errors.`, `Daemon refresh and packaged host parity preserve user text with refresh repeated.`
  - Fixtures: `Isolated authority and payload filesystem probes, with interrupted-process and mixed-version test doubles where applicable.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Guidance actions and capability matrix`, `Packaged steering parity`, `Exact ordered action oracle including reserve, quiescence, evidence hold and retirement.`, `Mixed MCP and daemon versions, missing host setup, admission denial, timeout and post-readiness operation errors.` |
| `ac2` | `Marked refresh preservation`, `Packaged steering parity`, `Daemon refresh and packaged host parity preserve user text with refresh repeated.` |

## 9. Alternatives considered

### 9.1 a1: Canonical steering section — **CHOSEN**

Publish one capability-gated section through supported hosts.

Distribute canonical guidance and require a live admitted compatibility probe before applying the managed producer contract.

### 9.2 a2: Host-specific snippets

Maintain separate instructions for each host.

Add manual template fragments independently to each supported agent and publish examples in documentation.

**Rejected because:** Separate templates drift across existing repositories and package releases.

## 10. References

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/HLD.md`
- **[[c2]]** `doc` `/tmp/.insrc/cross-story-design-review-05067746c91deddd.md`
- **[[c3]]** `step-output` `s4`
- **[[c4]]** `step-output` `s5`
- **[[c5]]** `step-output` `s6`
- **[[c6]]** `code` `src/prompts/steering-block.md`
- **[[c7]]** `code` `src/daemon/steering-inject.ts`
- **[[c8]]** `code` `scripts/sync-client-runtime-assets.mjs`
- **[[c9]]** `code` `vscode-plugin/src/hosts/steering-body.ts`
- **[[c10]]** `code` `vscode-plugin/src/hosts/specs.ts`
- **[[c11]]** `code` `jetbrains-plugin/build.gradle.kts`
- **[[c12]]** `code` `src/daemon/status.ts`

## Citations

- **[[c1]]** `prior-artifact` `docs/epics/manage-project-temporary-storage-E2026120205067746/HLD.md`
- **[[c2]]** `doc` `/tmp/.insrc/cross-story-design-review-05067746c91deddd.md`
- **[[c3]]** `step-output` `s4`
- **[[c4]]** `step-output` `s5`
- **[[c5]]** `step-output` `s6`
- **[[c6]]** `code` `src/prompts/steering-block.md`
- **[[c7]]** `code` `src/daemon/steering-inject.ts`
- **[[c8]]** `code` `scripts/sync-client-runtime-assets.mjs`
- **[[c9]]** `code` `vscode-plugin/src/hosts/steering-body.ts`
- **[[c10]]** `code` `vscode-plugin/src/hosts/specs.ts`
- **[[c11]]** `code` `jetbrains-plugin/build.gradle.kts`
- **[[c12]]** `code` `src/daemon/status.ts`
