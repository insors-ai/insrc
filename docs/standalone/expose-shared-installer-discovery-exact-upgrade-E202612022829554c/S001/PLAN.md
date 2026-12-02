<!-- insrc:artifact PLAN-2829554c5b2cfbc5-s1 -->

# Plan: STORY-2829554c5b2cfbc5-s1

## Summary

**Epic:** `expose-shared-installer-discovery-exact-upgrade`
**LLD run:** `wf-1796192594709-6zfl9z`
**LLD effective hash:** `2829554c5b2c...`

Extend the shared installer with bounded read-only discovery and expose only verified, typed state from the installed manager. Use that same terminal entry to preserve fresh install identity after explicit cleanup and to validate an exact upgrade offer through owner admission. Prove the composed behavior and existing asset contract with scoped host tests so VS Code and JetBrains can consume the same installer surface.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Expose typed managed installer observation | M | — | — | integration: managed-bundle-dev-exact-ready-stopped-and-uncertain-matrix; unit: versioned-inspection-and-legacy-manager-wire-compatibility; integration: blocked-upgrade-exact-retry-and-redacted-diagnostics | [[c2]] [[c3]] [[c4]] |
| 2 | **`t2`** Deliver bounded read-only discovery in the canonical installer | M | — | `t1` | integration: fresh-home-read-only-discovery-without-node-or-daemon; integration: managed-bundle-dev-exact-ready-stopped-and-uncertain-matrix; integration: verified-canonical-asset-shared-inspect-and-interactive-argument-boundaries | [[c1]] [[c5]] [[c10]] |
| 3 | **`t3`** Preserve the exact terminal launch ID after install cleanup | M | — | `t1` | integration: explicit-install-cleanup-preserves-unused-launch-id-and-rejects-duplicates | [[c3]] [[c6]] [[c9]] |
| 4 | **`t4`** Carry the expected upgrade offer into the shared terminal | M | — | `t2`, `t3` | integration: verified-canonical-asset-shared-inspect-and-interactive-argument-boundaries; integration: expected-offer-mismatch-no-dependency-prompt-or-shutdown; integration: offer-changes-after-terminal-confirmation-fail-at-owner-admission; integration: manual-terminal-and-exact-offer-success-retain-same-terminal-tui | [[c1]] [[c7]] [[c8]] [[c9]] |
| 5 | **`t5`** Verify the composed shared installer on the host | M | — | `t4` | integration: fresh-home-read-only-discovery-without-node-or-daemon; integration: managed-bundle-dev-exact-ready-stopped-and-uncertain-matrix; integration: blocked-upgrade-exact-retry-and-redacted-diagnostics; integration: explicit-install-cleanup-preserves-unused-launch-id-and-rejects-duplicates; integration: verified-canonical-asset-shared-inspect-and-interactive-argument-boundaries; integration: expected-offer-mismatch-no-dependency-prompt-or-shutdown; integration: offer-changes-after-terminal-confirmation-fail-at-owner-admission; integration: manual-terminal-and-exact-offer-success-retain-same-terminal-tui; smoke: host-installer-regressions-and-s6-vsix-asset-verification | [[c5]] [[c6]] [[c8]] [[c9]] [[c10]] [[c11]] |

### 1.1 TASK-2829554c5b2cfbc5-s1-t1 — Expose typed managed installer observation

Extend the verified installed manager with one versioned, read-only response for the selected installation, using existing controller, receipt and lifecycle evidence.

**Acceptance checks:**
- Verify selected bundle or dev release, installed private Node and manager, installation ID, controller revision and endpoint without creating a lock or changing controller state.
- Distinguish verified stopped, exact ready instance, busy/blocked, unsupported and uncertain. Reject mismatched release, instance, endpoint or a controller revision change across the read.
- Return bounded selection, active/last operation, permitted hook ID/version/stage and exact eligible retry ID from owner evidence. Keep raw records, capabilities and proof private; retry still runs the existing owner gates.
- Preserve existing manager requests and event frames. Clients can identify unsupported typed observation explicitly.

### 1.2 TASK-2829554c5b2cfbc5-s1-t2 — Deliver bounded read-only discovery in the canonical installer

Add the read-only POSIX script mode and owner verification helper to the existing target-pinned asset. Run the managed observation path through the verified installed private runtime and selected manager.

**Acceptance checks:**
- Validate canonical home, installation identity and target. A genuinely fresh home produces a bounded missing result with no daemon, private Node, download, mkdir, spool or lock; partial, linked, inaccessible and recognizable legacy state fails closed.
- Managed discovery uses the script's pinned installed Node identity, verified runtime and control path, and the selected manager's typed observation through one bounded call. Unsupported older managers, unproved ownership, or exhausted deadlines yield typed failure.
- Pass only literal arguments and eligible child environment, use the helper bytes as bounded stdin instead of a single argv payload, and close the owned inspector on cancellation. Discovery cannot enter the interactive/POSIX publication path or mutate a daemon.
- Keep the existing qualified script and related metadata file set compatible with S6 VSIX verification.
- Successful inspection writes exactly one bounded typed frame to stdout. Malformed or unavailable inspector I/O fails closed without entering the interactive terminal flow.

### 1.3 TASK-2829554c5b2cfbc5-s1-t3 — Preserve the exact terminal launch ID after install cleanup

Keep S3's explicit cleanup on the old operation, then use the validated unused terminal launch identity to bind the fresh installation outcome without changing the controller schema.

**Acceptance checks:**
- Verify the optional launch ID is distinct and unused on fresh admission. Persist the matching install intent before fresh install side effects, under the existing operation owner. Keep cleanup on the old operation.
- Project association only from matching verified active/last operation evidence in the selected installation. Reject duplicate or old IDs before admitting a fresh install. An uncertain or superseded record cannot report a correlated success.
- Retain manual fresh-ID generation without an explicit launch ID, and preserve same-operation upgrade retry.

### 1.4 TASK-2829554c5b2cfbc5-s1-t4 — Carry the expected upgrade offer into the shared terminal

Extend the canonical POSIX script and terminal entry with the optional expected offer ID and validate it through the existing terminal and manager APIs.

**Acceptance checks:**
- Reject invalid, repeated or incompatible flags before mutable work. Expected-offer mode requires an eligible managed upgrade for the selected installation and never enters first-install cleanup.
- Freshly resolve the currently selected delivery offer and reject stale, absent or wrong-installation expectations before dependency prompts, service changes or daemon shutdown. Keep direct terminal confirmation for a matching offer.
- Revalidate the same offer at owner admission and cover changes after terminal confirmation. A mismatch refuses before dependency actions, shutdown or candidate selection. Preserve the manual prompts, cancellation and same-terminal TUI.

### 1.5 TASK-2829554c5b2cfbc5-s1-t5 — Verify the composed shared installer on the host

Run one combined scoped host check using the existing owner fixtures and the S6 VSIX asset validator. Record the boundary between exercised host behavior and release qualification.

**Acceptance checks:**
- Exercise fresh and managed discovery, legacy wire behavior, exact readiness and retry, install-ID recovery, and stale/matching/manual terminal flows with disposable homes and side-effect assertions.
- Verify official-format rendered installer bytes remain compatible with the existing target-matched S6 asset gate and preserve first-install/upgrade terminal handoff on success.
- Run scoped host installer and VSIX tests and record results and cleanup. Platform VM/release qualification and IDE wiring remain in their existing stories; Windows remains deferred.
- Record fixture evidence explicitly as host-only and leave native platform qualification to the installer epic's validation.

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| fresh-home-read-only-discovery-without-node-or-daemon | `t2`, `t5` |
| managed-bundle-dev-exact-ready-stopped-and-uncertain-matrix | `t1`, `t2`, `t5` |
| versioned-inspection-and-legacy-manager-wire-compatibility | `t1` |
| blocked-upgrade-exact-retry-and-redacted-diagnostics | `t1`, `t5` |
| explicit-install-cleanup-preserves-unused-launch-id-and-rejects-duplicates | `t3`, `t5` |
| verified-canonical-asset-shared-inspect-and-interactive-argument-boundaries | `t2`, `t4`, `t5` |
| expected-offer-mismatch-no-dependency-prompt-or-shutdown | `t4`, `t5` |
| offer-changes-after-terminal-confirmation-fail-at-owner-admission | `t4`, `t5` |
| manual-terminal-and-exact-offer-success-retain-same-terminal-tui | `t4`, `t5` |

## 3. References

- **[[c1]]** `prior-artifact` `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/LLD.md:34`
- **[[c2]]** `prior-artifact` `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/LLD.md:57`
- **[[c3]]** `prior-artifact` `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/LLD.md:157`
- **[[c4]]** `prior-artifact` `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/LLD.md:100`
- **[[c5]]** `prior-artifact` `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/LLD.md:144`
- **[[c6]]** `prior-artifact` `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/LLD.md:171`
- **[[c7]]** `prior-artifact` `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/LLD.md:121`
- **[[c8]]** `prior-artifact` `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/LLD.md:186`
- **[[c9]]** `prior-artifact` `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/LLD.md:269`
- **[[c10]]** `analyze-bundle` `scripts/render-installer-bootstrap.mjs:8`
- **[[c11]]** `prior-artifact` `docs/standalone/expose-shared-installer-discovery-exact-upgrade-E202612022829554c/S001/LLD.md:247`
