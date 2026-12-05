<!-- insrc:artifact PLAN-e6ab560bd85d30c1-s1 -->

# Plan: STORY-e6ab560bd85d30c1-s1

## Summary

**Epic:** `enable-exact-installer-candidate-qualification-before`
**LLD run:** `wf-1796466538792-exa3ov`
**LLD effective hash:** `d820b7ae3bc9...`

Build private installer candidate packaging and native qualification around one immutable inventory. Exercise production installers and packaged IDEs against those exact artifacts before enabling promotion. Preserve legacy installed behavior and keep fixture results and local baseline failures visible in the final test record.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone follow-up bugfix, with the existing installer epic used as a consuming context.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Define sealed installer candidate and phase receipt identities | M | — | — | unit: sealed-candidate-inventory-rejects-role-digest-and-target-mismatch; unit: retained-exact-receipt-rejects-ambiguous-scenario-and-legacy-format-alias | [[c1]] [[c2]] [[c3]] |
| 2 | **`t2`** Stage exact production bundles and IDE archives privately | L | — | `t1` | integration: private-native-stage-uses-production-artifacts-without-publication-output; integration: private-staging-uses-canonical-script-and-ide-package-bytes | [[c1]] [[c2]] [[c4]] |
| 3 | **`t3`** Execute exact manual installer scenarios in owned guest scopes | L | — | `t1`, `t2` | integration: native-receipt-rejects-preflight-only-execution-and-unclosed-actor; integration: private-delivery-capability-rejects-other-owner-and-candidate-roles | [[c1]] [[c2]] [[c3]] [[c5]] |
| 4 | **`t4`** Prove native packaged IDE asset consumption | M | — | `t2`, `t3` | integration: packaged-vscode-consumes-exact-archive-and-terminal-script-in-both-modes; integration: packaged-jetbrains-consumes-exact-archive-and-terminal-script-in-both-modes | [[c1]] [[c4]] [[c5]] [[c6]] |
| 5 | **`t5`** Promote only a complete evidence-bound candidate | L | — | `t1`, `t2`, `t3`, `t4` | integration: normal-installer-and-ide-reject-unpromoted-candidate; integration: installed-legacy-offline-control-and-deferred-windows; integration: promotion-rejects-fixtures-boolean-evidence-and-incomplete-or-mixed-receipts; integration: promotion-retains-exact-payload-launcher-and-ide-archive-digests; integration: promotion-conflict-interruption-and-idempotent-retry | [[c1]] [[c2]] [[c3]] [[c7]] |
| 6 | **`t6`** Qualify the frozen candidate on native macOS and Linux | L | — | `t1`, `t2`, `t3`, `t4`, `t5` | live: native-macos-exact-candidate-predecessor-upgrade-and-ide-consumption; live: native-linux-exact-candidate-predecessor-upgrade-and-ide-consumption; smoke: exact-candidate-local-promotion-and-retained-full-suite-results | [[c1]] [[c5]] [[c6]] [[c7]] [[c8]] |

### 2.1 TASK-e6ab560bd85d30c1-s1-t1 — Define sealed installer candidate and phase receipt identities

Add the versioned candidate inventory and exact phase receipt contracts at the existing installer qualification boundary. Separate immutable content metadata from authoritative public admission.

**Acceptance checks:**
- Require a single canonical inventory per native target. Bind measured baseline, release roles, repository/branch/source commits, separate predecessor and successor manifests and archives, launcher and runtime bytes, native control, and both IDE packages with size and SHA-256.
- Require distinct compatible predecessor and successor identities. Reject missing, duplicate, aliased, malformed, wrong-target and mismatched file roles. Require predecessor IDE artifacts for IDE-upgrade scenarios.
- Derive one stable candidate digest independent of workspace paths. Scope each future receipt to one target, candidate digest, registered scenario, run ID, exact observed digests, outcome, owner closure and protected-host sentinel. Reject stale, mixed or incomplete evidence before it can be used by promotion.
- Keep separate, recognizable formats for internal candidate content, qualified published records and legacy installed receipts. Continue rejecting candidate content at legacy qualified boundaries.

### 2.2 TASK-e6ab560bd85d30c1-s1-t2 — Stage exact production bundles and IDE archives privately

Extend the canonical writer path to assemble complete native payloads, terminal assets and both true IDE distributions in a private immutable candidate set before live evidence exists.

**Acceptance checks:**
- Use clean committed native inputs, independently pinned source revisions, the private Node/npm policy, production payload collectors and ZIP limits, existing migration manifest checks and native load probes.
- Use the production bundle, script, VSIX and JetBrains ZIP paths with versioned immutable content metadata. Preserve exact script/control and IDE identity, including the predecessor package when required. Distinguish assembly and structural verification from public release admission.
- Create no qualified public descriptor, upload manifest or remotely discoverable release in staging. Use owner-controlled output, never overwrite a conflicting candidate, retain uncertain cleanup, and preserve the current production publisher's evidence gate until the promotion task replaces it.

### 2.3 TASK-e6ab560bd85d30c1-s1-t3 — Execute exact manual installer scenarios in owned guest scopes

Extend the retained native qualification runner with a scoped private delivery adapter and required actual manual install and upgrade operations.

**Acceptance checks:**
- Bind read-only private delivery access to the runner, exact candidate, installation home, scenario and run identity. Environment markers and user-selected opaque flags cannot grant access. Keep the route outside normal public selection and avoid a global trust or host login change.
- Preflight exact target, frozen checkout, scoped home and endpoint, runtime executable, artifact bytes, previous owner closure, disk headroom and trusted deadlines. Fail closed if a real eligible predecessor cannot reach the privately admitted successor.
- Run the exact terminal bootstrap, installed manager and application in bundle and dev cases. Observe role consumption, private runtime and real predecessor and successor transitions through actual readiness, installed receipt and owned exit markers. Generic harness success, preflight-only completion, synthetic packages and host fixtures cannot produce an exact receipt.
- Retain phase and raw diagnostic digests, protected-host snapshots and confirmed process/lease closure. Prior incomplete or failed receipts stay readable and do not confer promotion credit.
- Authorize each request by exact candidate role from the same scoped run. Close its private transport with the corresponding owned installer actors before admitting another phase. Preserve closure and retained diagnostics if either actor or transport remains uncertain.

### 2.4 TASK-e6ab560bd85d30c1-s1-t4 — Prove native packaged IDE asset consumption

Extend the actual VS Code and JetBrains test entry points to consume exact prebuilt archives and emit guest receipt observations through the shared scoped path.

**Acceptance checks:**
- Load and upgrade the bound predecessor and successor VSIX or JetBrains ZIP in disposable native profiles. Verify the package bytes, same exact terminal script and selected endpoint before and during execution. Reuse the real terminal and observation drivers without rewriting packaged scripts or substituting fixture releases.
- Bind actual IDE startup/terminal execution, consent, the exact running release and required lifecycle observations to the native receipt. Retain failed/partial diagnostics and closure separately.
- Admit macOS JetBrains through the signed-in Aqua context with the actual JetBrains Runtime graphics probe, and verify the native graphical context for both Linux IDEs. Treat missing native prerequisites as unavailable.
- Exercise both delivery modes with each packaged IDE. Run the surrounding host checks for scoped admission, package verification and receipt plumbing at this task boundary. Save real native guest release claims for the endpoint cycle.

### 2.5 TASK-e6ab560bd85d30c1-s1-t5 — Promote only a complete evidence-bound candidate

Replace the production packaging prerequisite loop with native evidence verification and atomic release output after exact qualification. Keep normal discovery and legacy installed behavior coherent.

**Acceptance checks:**
- Reverify complete target-native receipt coverage, SHA-256 and sizes for observed artifacts, exact source/target, native execution, lock exclusion, interrupted replacement, pinned runtime, live installation and upgrade, operator authority, and owned closure. Reject legacy booleans, preflight-only/fixture outcomes, changed/missing evidence, mixed candidates and stale partial runs.
- Create the authoritative record and qualified consumer descriptor only through promotion. Retain the exact payload, bootstrap, native binding, launcher, VSIX and JetBrains bytes. Validate final copies under the owner and commit publication output atomically, with idempotent exact repeat and conflict rejection. No remote publication occurs during this task.
- Normal discovery, launcher and public IDE packaging require the verified release authority path. Reject private records and drafts. Preserve existing format-2 qualified releases and the previously verified installed offline runtime path. Keep Windows deferred.
- Re-read the authoritative retained phase journal, admitted actor identity and raw records through the owned promotion boundary. Do not accept structurally valid JSON with no coordinator provenance. A private launch capability cannot satisfy public authority.

### 2.6 TASK-e6ab560bd85d30c1-s1-t6 — Qualify the frozen candidate on native macOS and Linux

Freeze the implementation and run one bounded retained release proof cycle on macOS ARM64 UTM and Linux ARM64 OrbStack using exactly the staged candidate bytes.

**Acceptance checks:**
- Prepare distinct compatible predecessor and successor assets and complete manual bundle and dev, packaged VS Code, and packaged JetBrains native install/upgrade rows with actual artifact consumption on both admitted targets. Record exact release, runtime, IDE, source, kernel and baseline identities, outcome, timings, raw digest references, and unchanged protected installation sentinels.
- Use the USB UTM slow profile, independent guest-local per-phase supervisor, separate drain bound, and valid native desktop sessions. Resume only unset rows after proven owner closure. Preserve prior failures and unavailable native targets, and keep Windows deferred.
- Verify an isolated local promotion of exactly those bytes after all qualifying receipts exist. If eligible inputs or required native results remain unavailable or fail, retain the precise blocker and make no release qualification claim.
- Run the end-of-story suites in coherent host batches after all implementation tasks are built. Preserve documented local baseline failures without treating them as release proof or a reason to skip release-specific tests. Preserve cleanup requirements and use filenames alone only as a starting point for baseline comparison.
- Use the existing S8 six-hour macOS phase ceiling with at least five hours fifteen minutes admission headroom, the verified 40-minute build and 80-minute file bounds, the four-hour coordinator run bound and independent cleanup. Record actual file and nested deadlines, physical guest filesystem and separately identified scratch work. Keep verified prior phase evidence when the next target remains unavailable.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| sealed-candidate-inventory-rejects-role-digest-and-target-mismatch | `t1` |
| normal-installer-and-ide-reject-unpromoted-candidate | `t5` |
| installed-legacy-offline-control-and-deferred-windows | `t5` |
| private-native-stage-uses-production-artifacts-without-publication-output | `t2` |
| promotion-rejects-fixtures-boolean-evidence-and-incomplete-or-mixed-receipts | `t5` |
| promotion-retains-exact-payload-launcher-and-ide-archive-digests | `t5`, `t6` |
| promotion-conflict-interruption-and-idempotent-retry | `t5` |
| native-macos-exact-candidate-predecessor-upgrade-and-ide-consumption | `t4`, `t6` |
| native-linux-exact-candidate-predecessor-upgrade-and-ide-consumption | `t4`, `t6` |
| native-receipt-rejects-preflight-only-execution-and-unclosed-actor | `t3` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/enable-exact-installer-candidate-qualification-before-E20261205e6ab560b/S001/LLD.md#3-contract-details`
- **[[c2]]** `prior-artifact` `docs/standalone/enable-exact-installer-candidate-qualification-before-E20261205e6ab560b/S001/LLD.md#4-data-model-changes`
- **[[c3]]** `prior-artifact` `docs/standalone/enable-exact-installer-candidate-qualification-before-E20261205e6ab560b/S001/LLD.md#6-error-paths`
- **[[c4]]** `prior-artifact` `docs/standalone/enable-exact-installer-candidate-qualification-before-E20261205e6ab560b/S001/LLD.md:139`
- **[[c5]]** `prior-artifact` `docs/standalone/enable-exact-installer-candidate-qualification-before-E20261205e6ab560b/S001/LLD.md#7-test-strategy`
- **[[c6]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S008/PLAN.md:108`
- **[[c7]]** `prior-artifact` `docs/standalone/enable-exact-installer-candidate-qualification-before-E20261205e6ab560b/S001/LLD.md#8-migration`
- **[[c8]]** `prior-artifact` `docs/standalone/enable-exact-installer-candidate-qualification-before-E20261205e6ab560b/S001/LLD.md#9-alternatives-considered`
