<!-- insrc:artifact LLD-2829554c5b2cfbc5-s1 -->

# LLD: STORY-2829554c5b2cfbc5-s1 — Expose shared installer discovery and exact upgrade handoff for IDEs

## Summary

**Epic:** `expose-shared-installer-discovery-exact-upgrade`
**HLD base run:** `wf-1796192594709-6zfl9z`
**HLD effective hash:** `2829554c5b2c...`

Give VS Code and JetBrains one read-only way to discover an installation, inspect the selected daemon and recover the right operation. Let both clients hand an exact upgrade offer to the same native installer terminal. The installer verifies the offer before dependency consent or lifecycle work, and existing manual use keeps the same prompts and TUI handoff.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `terminalMain`

```typescript
terminalMain(args?: readonly string[]): Promise<void>
```

**Parameters:**
- `args: readonly string[]` — Shared arguments. Terminal install accepts an optional expected offer. Discovery is a separate read-only mode.

**Returns:** `Promise<void>` — One bounded typed discovery result in inspection mode. The invocation otherwise retains the existing interactive terminal contract.

**Errors:**
- `inspection-unavailable` when Home, target, executable or inspection capability cannot be verified.
- `offer-stale` when The current managed offer does not match the supplied ID.

**Preconditions:**
- Use a verified target-specific canonical script. Validate the normalized home, target, installation ID and mode before accessing installed paths.
- Read-only discovery accepts redirected stdin. An interactive install or upgrade requires a native terminal.

**Postconditions:**
- A fresh usable home returns missing without private Node or a daemon. Managed observation uses only the verified installed private runtime and selected release.
- A supplied expected offer applies only to an existing managed upgrade. Revalidate it before dependency prompts or shutdown.

### 2.2 `inspectController`

```typescript
inspectController(location: InstallationLocation): ControllerInspection
```

**Parameters:**
- `location: InstallationLocation` — Canonical home, installation identity and endpoint used by the shared owner.

**Returns:** `ControllerInspection` — Existing private controller result used to derive the disclosed inspection projection.

**Errors:**
- `controller-corrupt` when Managed identity or protected controller records disagree.

**Preconditions:**
- Run with owner-side bounded reads, with no controller lease acquisition.

**Postconditions:**
- Validate enrollment and controller using the existing parser. Keep raw snapshots, native handles and private records on the owner side.

### 2.3 `resolveInstalledControl`

```typescript
resolveInstalledControl(location: InstallationLocation, releaseId: string, target: Target, options?: { signal?: AbortSignal; integrity?: IntegrityOperation }): Promise<InstalledControl>
```

**Parameters:**
- `location: InstallationLocation` — Exact selected home and endpoint.
- `releaseId: string` — Release selected by the verified controller.
- `target: Target` — The qualified installation target.
- `options: { signal?: AbortSignal; integrity?: IntegrityOperation }` _(optional)_ — Existing operation-bounded verification context.

**Returns:** `Promise<InstalledControl>` — Owner-verified release control tuple and private runtime used to call the selected manager.

**Errors:**
- `candidate-conflict` when Selection, inventory, receipt, entrypoint or runtime identity differs.

**Preconditions:**
- Read the existing bundle or dev receipt. Verify contained files and native target before launching control.

**Postconditions:**
- Confirm selection again before exposing or using the tuple. Apply existing integrity scope and cancellation rules.

### 2.4 `managerMain`

```typescript
managerMain(args?: readonly string[]): Promise<void>
```

**Parameters:**
- `args: readonly string[]` — Existing installed-manager invocation or additive typed read-only inspection mode.

**Returns:** `Promise<void>` — In the inspection mode, returns versioned selection/readiness, operation diagnostics and exact eligible recovery identity.

**Errors:**
- `inspection-unsupported` when Installed manager does not expose the typed observation capability.
- `inspection-uncertain` when Owner observations are stale or cannot prove exact readiness.

**Preconditions:**
- Invoke only the owner-verified manager using its private Node. Do not attempt old-manager protocol fallbacks for typed inspection.

**Postconditions:**
- Retain legacy NDJSON request/event behavior in its existing mode. Keep inspection advisory and revalidate any later command under the existing owner rules.

### 2.5 `runTerminalInstall`

```typescript
runTerminalInstall(options: TerminalInstallOptions & { expectedOfferId?: string }): Promise<TerminalOutcome>
```

**Parameters:**
- `options: TerminalInstallOptions & { expectedOfferId?: string }` — Optional expected offer names the exact installation and candidate in the owner-generated token.

**Returns:** `Promise<TerminalOutcome>` — Existing terminal outcome scoped to verified installation identity.

**Errors:**
- `offer-stale` when Offer changed, disappeared, or belongs to another installation.
- `schema-invalid` when Expected offer is malformed, duplicated or combined with discovery.

**Preconditions:**
- A supplied expected offer must match the terminal's newly resolved eligible upgrade offer, using the currently selected delivery.

**Postconditions:**
- Stale returns before dependency acquisition/consent and graceful shutdown. Existing manager acceptance revalidation remains authoritative at admission. Terminal retains confirmation, Ollama choices and success-to-TUI.

## 3. Data model changes

### 3.1 `Canonical pre-runtime discovery mode` — new

Add an explicit read-only inspection mode to the existing target-rendered POSIX install script. Use the same verified delivery file already consumed by S6 T3. Do not add an installer asset or depend on system Node. For fresh discovery, validate the canonical absolute home and installation token, reject linked or unreadable path components, and require positive absence of managed and known legacy identity/data/socket markers. Check only bounded known paths. Classify a reachable or visibly present legacy installation as unmanaged and an ambiguous home as uncertain.

For a managed home use only the publisher-pinned private Node path and digest from the target script. Run a release-built, dependency-bounded read-only helper delivered within that exact verified script. Feed its fixed bytes via stdin so the helper size is independent of per-argument limits. Remove ambient Node injection settings and pass the home, identity and optional launch ID as literal data. Keep the helper out of runtime download, bootstrap publication, installation and owner-lock writes.

The helper reuses the canonical controller/receipt checks, verifies the selected installed manager and runtime, and invokes its versioned read-only mode for platform-owned readiness and retry projection. Distinguish verified stopped from absent connection or unclear ownership. Refuse damaged, foreign or unsupported state. Read limits and existing bounded deadline profiles apply to each stage and the end-to-end observation. The client cancels and drains its inspection child on deadline without killing the daemon. No home creation, downloaded runtime, spool file, lock creation or write occurs in discovery.

**Call sites:**
- `src/installer/location.ts:40`
- `src/installer/terminal-main.ts:24`
- `src/installer/installed-receipt.ts:42`

### 3.2 `Versioned selected-installation observation` — new

One bounded schema-versioned result identifies the requested installation and target, controller revision when present, selected bundle/dev release and verified control tuple when available, and a managed readiness variant containing the exact release and instance and canonical endpoint. Separate missing, unmanaged, unsupported, corrupt/uncertain, ready/stopped and busy/blocked outcomes. Select only under the existing receipt and controller ownership rules. Compare the observation against the same controller revision after the checks and fail closed on changes.

Project at most one current and one last operation. Include typed phase, failure code, permitted hook ID, version and stage when present in bound owner evidence, and exact original operation ID eligible for explicit retry. Existing private controller/receipt/exit/journal sources remain authoritative. A display projection never validates a hook, proves exit or authorizes a mutation. The manager revalidates ID, phase and ownership at explicit retry.

Public parts exclude protected capability values, leases, raw journal/controller state and environment credentials. Any operator-facing detail is bounded, sanitized and versioned. Older managers can answer existing requests; a missing typed inspection capability returns unsupported.

**Call sites:**
- `src/installer/controller-store.ts:57`
- `src/installer/manager-entry.ts:16`
- `src/installer/lifecycle-peer.ts:76`
- `src/installer/installed-launcher.ts:33`

### 3.3 `Install terminal launch and recovered operation identity` — invariant-change

The terminal supplies a non-secret, unique launch operation ID. Explicit first-install retry must still finish S3 cleanup under the old operation's owner first. An unused, caller-supplied launch operation ID then becomes the fresh install operation ID. Verify it is distinct from the interrupted ID and unused under the new operation lock. Persist the ordinary fresh intent before side effects. Without a supplied ID, keep generating a fresh ID as before.

The typed projection only links a launch ID to a matching verified active or last operation in the selected installation. At most one operation can own each submitted ID. A used or colliding ID is rejected or reported as an already bound operation when appropriate. If the controller has advanced beyond the available evidence, report uncorrelated and never infer that a later operation belongs to the launch. Upgrade retry always keeps its existing operation ID.

```
Keep the existing durable controller schema and separately owned old cleanup record. Preserve a new, unused caller launch operation ID across cleanup when provided.
```

**Call sites:**
- `src/installer/terminal-install.ts:30`
- `src/installer/controller-store.ts:57`
- `src/installer/manager-entry.ts:16`

### 3.4 `Expected upgrade offer handoff` — field-add

Add optional --expected-offer-id to the qualified POSIX installer and terminal bootstrap. Parse and reject malformed or duplicate arguments before mutable work. This field expresses an expectation, with direct user confirmation still owned by the terminal. With an expectation, require an existing managed installation, freshly resolve the current selected-delivery offer and compare exact ID. A stale, unavailable, wrong-home or incompatible offer ends the terminal attempt before prompts for dependencies, dependency service changes, shutdown or candidate selection.

Once the terminal has verified the offer and obtained consent, use the existing owner-checked upgrade admission to revalidate the accepted offer before changing lifecycle state. A manual invocation without the flag keeps terminal-driven offer selection, confirmation and TUI handoff. Windows remains deferred. VS Code and JetBrains consume the same contract in their own Stories.

```
Optional argument only. The existing ManagerRequest.acceptedOfferId is reused; machine install remains rejected.
```

**Call sites:**
- `src/installer/terminal-main.ts:24`
- `src/installer/terminal-install.ts:30`
- `src/installer/manager.ts:170`
- `src/installer/manager.ts:201`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Error paths

**Error cases**

- **Cold discovery encounters unsafe, foreign or unverified state** (recoverable)
  - Detection: The target/path/identity check fails, legacy markers appear, the verified runtime is unavailable, or an installed receipt/control does not match.
  - Response: Return a distinct bounded unmanaged, unsupported or uncertain result. Do not create a home, acquire a write lock, download a runtime or substitute a manager.
  - User impact: The IDE can report why managed actions are unavailable.
- **Observation is interrupted or crosses a controller revision** (recoverable)
  - Detection: The read deadline expires, the managed child is cancelled, readiness does not match, or the controller advances across the read.
  - Response: Close the owned inspection process and report uncertainty. Reject the outstanding observation. A new explicit read starts again.
  - User impact: The IDE cannot mistake a stale child response for daemon readiness.
- **A tracked launch ID is stale or already used** (recoverable)
  - Detection: Fresh-install admission finds an existing intent for the ID or the ID equals the old cleanup operation.
  - Response: Keep the original recovery ownership. Refuse reuse, or read back the exact already-bound operation when supported.
  - User impact: The terminal cannot attribute a new installation or later success to a different existing operation.
- **Expected upgrade offer is invalid or stale** (recoverable)
  - Detection: Argument validation fails or the current selected managed offer differs at terminal verification or manager admission.
  - Response: Report schema-invalid or offer-stale and exit without prompting for dependencies or changing the daemon or selected release. A request with an expectation never enters first-install recovery.
  - User impact: An IDE confirmation cannot authorize a newly selected candidate.
- **A blocked migration lacks usable owner evidence** (recoverable)
  - Detection: The observation cannot bind retry, hook stage/version or operation state to exact retained owner evidence.
  - Response: Report the certain fields and omit unproven retry or diagnostics. Explicit retry remains owner-gated.
  - User impact: The client sees what is known while protected proof remains private.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A fresh usable home has no runtime and no daemon | The target script emits a missing result without creating or modifying the home. |
| A manager responds on the IPC endpoint with a different installation or release | Return managed readiness uncertain and do not advertise start or recovery capability. |
| Explicit first-install cleanup precedes a new IDE launch | Retain the unused requested launch ID for the newly admitted operation, keep the old cleanup result individually owned, and project exact correlation. |
| Manual interactive install or upgrade provides no expected offer | Preserve current selection, prompts, cancellation and same-terminal TUI handoff. |

**Invariants to preserve**

- Canonical installation and private controller state remain owner-validated. Observations perform no installation, acquisition or controller writes. [[c3]]
- The installed manager executes only verified selected-release control with its private Node and revalidates mutations under normal owner rules. [[c4]]
- First-install cleanup and upgrade retry retain their separate admission paths. The original failed migration ID remains the retry identity. [[c5]]
- Terminal consent and manager revalidation govern upgrades. Successful installation hands the same terminal to the verified TUI after lock release. [[c6]]

## 6. Test strategy

**Test framework:** `Canonical Node 22 and node:test with node:assert/strict, shared installer disposable-home/terminal fixtures and existing VSIX asset-verification regression. Run only surrounding host tests per task and one combined scoped host run. VM/release qualification and IDE integration remain with their existing stories.`

**Test levels**

- **contract** — Validate read-only argument eligibility, typed projection/limits, public-data redaction and unchanged wire behavior.
  - Subjects: `fresh-home-read-only-discovery-without-node-or-daemon`, `managed-bundle-dev-exact-ready-stopped-and-uncertain-matrix`, `versioned-inspection-and-legacy-manager-wire-compatibility`, `blocked-upgrade-exact-retry-and-redacted-diagnostics`, `explicit-install-cleanup-preserves-unused-launch-id-and-rejects-duplicates`, `verified-canonical-asset-shared-inspect-and-interactive-argument-boundaries`
  - Fixtures: `Fresh, legacy, corrupt and managed temporary homes; verified selected bundle and dev records, stale/mismatched revision and endpoint, old manager, redirectable read-only child, no private runtime in fresh fixture.`
- **integration** — Exercise the rendered owner script, exact managed status and original terminal behavior through real bounded local control paths.
  - Subjects: `fresh-home-read-only-discovery-without-node-or-daemon`, `managed-bundle-dev-exact-ready-stopped-and-uncertain-matrix`, `blocked-upgrade-exact-retry-and-redacted-diagnostics`, `explicit-install-cleanup-preserves-unused-launch-id-and-rejects-duplicates`, `expected-offer-mismatch-no-dependency-prompt-or-shutdown`, `offer-changes-after-terminal-confirmation-fail-at-owner-admission`, `manual-terminal-and-exact-offer-success-retain-same-terminal-tui`, `verified-canonical-asset-shared-inspect-and-interactive-argument-boundaries`
  - Fixtures: `Controlled target-pinned Node and manifest/control assets, fake dependency effect and shutdown sentinels, canceled/stale offer and resumed install, native terminal fixture preserving prompt input/output and TUI.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `fresh-home-read-only-discovery-without-node-or-daemon`, `managed-bundle-dev-exact-ready-stopped-and-uncertain-matrix` |
| `ac2` | `versioned-inspection-and-legacy-manager-wire-compatibility`, `blocked-upgrade-exact-retry-and-redacted-diagnostics`, `explicit-install-cleanup-preserves-unused-launch-id-and-rejects-duplicates` |
| `ac3` | `expected-offer-mismatch-no-dependency-prompt-or-shutdown`, `offer-changes-after-terminal-confirmation-fail-at-owner-admission`, `manual-terminal-and-exact-offer-success-retain-same-terminal-tui` |
| `ac4` | `verified-canonical-asset-shared-inspect-and-interactive-argument-boundaries` |

## 7. Migration

**State before:** The installed manager accepts existing NDJSON actions after reading its selected receipt and private runtime. Installer inspection exposes partial state through message text. The canonical terminal resolves and confirms its own offer, and explicit first-install recovery issues a fresh ID. See [[c4]], [[c5]], [[c6]] and [[c7]].

**State after:** Existing installs retain their controller and durable records. Updated qualified scripts provide a no-write inspection mode, compatible installed managers return a versioned projection, and the canonical terminal supports an optional expected offer ID.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Ship additive inspection and expected-offer capabilities using normal qualified release publication. Leave existing controller and runtime state in place. — ↩ rollbackable
2. Detect typed observation support per selected installed manager and preserve existing ordinary requests and manual install/upgrade. A manager missing the capability remains explicitly unsupported until the user installs a compatible release through the normal managed path. — ↩ rollbackable
3. Preserve the new unused terminal launch ID across any subsequent explicit first-install cleanup using the existing durable fresh intent. Keep existing cleanup, prior results and migration proof under their original operation IDs. — ↩ rollbackable

**Backward compat:** Existing CLI arguments, manager events, receipts, snapshots, manual interactive flows and previous operation IDs remain readable without migration. Reverting the new control asset does not rewrite existing state. Machine inspection and exact-offer handoff are opt-in versioned surfaces.

## 8. Alternatives considered

### 8.1 a1: Read-only mode in the canonical terminal asset — **CHOSEN**

Use one verified target script for cold discovery and interactive installation.

Add a small pre-runtime discovery mode to the canonical script. For managed homes it verifies the already installed private Node, runs owner-built read-only probe logic carried by the verified script, and asks the verified selected manager for typed lifecycle observation. Extend the same terminal script to revalidate an optional expected offer.

### 8.2 a2: Separate release-owned native discovery executable

Publish a standalone per-target read-only discovery binary in addition to the canonical terminal script.

Add a separate target-built discovery executable to inspect fresh homes and invoke verified installed control for managed cases. Continue to use the canonical terminal script for expected-offer revalidation and interactive changes.

**Rejected because:** Covers the same requirements with an extra native asset, portability and qualification burden.

## 9. References

- **[[c1]]** `doc` `AGENTS.md`
- **[[c2]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md`
- **[[c3]]** `analyze-bundle` `src/installer/controller-store.ts:57`
- **[[c4]]** `analyze-bundle` `src/installer/installed-receipt.ts:42`
- **[[c5]]** `analyze-bundle` `src/installer/terminal-install.ts:30`
- **[[c6]]** `analyze-bundle` `src/installer/manager.ts:201`
- **[[c7]]** `analyze-bundle` `src/installer/manager-entry.ts:16`
- **[[c8]]** `analyze-bundle` `src/installer/lifecycle-peer.ts:76`
- **[[c9]]** `analyze-bundle` `src/installer/terminal-main.ts:24`
- **[[c10]]** `analyze-bundle` `src/installer/manager.ts:170`
- **[[c11]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S007/LLD.md`
- **[[c12]]** `code` `scripts/install.sh:18`
- **[[c13]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/PLAN.md`
