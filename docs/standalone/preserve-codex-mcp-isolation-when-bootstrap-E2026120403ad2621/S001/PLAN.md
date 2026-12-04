<!-- insrc:artifact PLAN-03ad2621402b6e23-s1 -->

# Plan: STORY-03ad2621402b6e23-s1

## Summary

**Epic:** `preserve-codex-mcp-isolation-when-bootstrap`
**LLD run:** `wf-1796375030789-c0ejxb`
**LLD effective hash:** `229a0bd0895b...`

Repair Codex read-only sessions by constructing valid transport-aware MCP exclusions and removing recovery that drops them. Test failure paths and existing caller guarantees, then verify the installed CLI's configuration and actual MCP surface separately. Finish with regression and controlled rollout readiness; unavailable runtime proof stays unverified.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone issue with no built sibling stories.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Build transport-valid invocation exclusions | M | — | — | unit: TransportProjectionAndArguments | [[c1]] [[c2]] |
| 2 | **`t2`** Make exclusion failures terminal without relaxed retries | M | — | `t1` | unit: NoRelaxedExclusionRecovery; unit: ReadOnlyProviderRegression | [[c1]] [[c3]] |
| 3 | **`t3`** Qualify native Codex configuration and runtime MCP surface | M | — | `t1`, `t2` | integration: NativeCodexConfigurationIsolation; live: NativeCodexToolSurface | [[c1]] [[c4]] |
| 4 | **`t4`** Complete regression, self-review and rollout readiness | S | — | `t2`, `t3` | smoke: ProviderRegressionAndRolloutReadiness | [[c1]] [[c5]] |

### 2.1 TASK-03ad2621402b6e23-s1-t1 — Build transport-valid invocation exclusions

Extend the existing ephemeral discovery projection and combined TOML argv builder, with boundary tests and fixture updates.

**Acceptance checks:**
- Discovery validates report objects, unique names and conservative enabled state; enabled peers require supported transport metadata. Disabled peers and insrc need no copied transport.
- Retain only stdio type/command or streamable_http type; validate HTTP URL presence without retaining it. Reject malformed or unsupported enabled transports with named refusal.
- Enabled stdio peers get enabled=false plus a correctly TOML-escaped discovered command; HTTP peers get enabled=false only; disabled peers are omitted. Preserve exact insrc tool restrictions, missing/disabled-insrc errors and immutable inputs.
- No copied args/env/auth/headers/URLs, global configuration mutation, extra subprocess or cache. Update existing valid fake-server fixtures to supply metadata; cover dotted/quoted names and command escaping.
- Test malformed discovery objects/names and command/name control characters with literal TOML round-trip assertions or explicit refusal; sensitive sentinel values are absent from the retained projection, overrides and new validation diagnostics.

### 2.2 TASK-03ad2621402b6e23-s1-t2 — Make exclusion failures terminal without relaxed retries

Remove exclusion-removal recovery and guard the typed refusal from outer transient retry, preserving other provider contracts.

**Acceptance checks:**
- Recognized bootstrap rejection yields CodexMcpServerOverrideUnsafeError immediately, names the server and never invokes a queued success with fewer exclusions.
- Metadata and override refusals are non-transient for both internalRetry settings, including server names containing transient-error text. Remove obsolete removal-retry expectations and warnings.
- Ordinary permitted transient retries retain all required exclusions and the original remaining budget; preserve capability admission, strict-read-analyze denial, project-layer refusal, cwd/schema/model options and timeout/cancellation cleanup.
- Diagnostics expose server/reason without raw command, configuration, credentials or task content. No judge/MCP deadline-framework or other-provider changes.

### 2.3 TASK-03ad2621402b6e23-s1-t3 — Qualify native Codex configuration and runtime MCP surface

Run serial owned native qualification against freshly built provider bytes; separately prove configuration semantics and actual exposed tools.

**Acceptance checks:**
- Exact combined argv parses in installed Codex and reports every discovered enabled peer disabled, including the observed plugin-server case; exercise an owned HTTP fixture and escaped-name case.
- Shared config before/after checks and an independent concurrent CLI snapshot show no global mutation; test processes and temporary files are owned and cleaned without credential copying.
- A corrected provider invocation returns a small schema-valid response; trusted CLI-correlated catalog/startup evidence proves excluded MCP servers expose no tools and insrc exposes only the allowed analyze tools. Model self-report and config-only evidence are insufficient.
- Record Codex version, source identity, redacted argument shape, results and limitations. Missing trustworthy runtime evidence or env-skipped mandatory tests remain unverified and block a claim of qualification. Native built-in tools remain outside any exact allowlist claim.
- If the installed CLI supplies no trustworthy correlated runtime evidence, leave this task incomplete and report the concrete evidence gap; do not substitute config-only/model-self-report proof or broaden this issue into timeout/framework work.

### 2.4 TASK-03ad2621402b6e23-s1-t4 — Complete regression, self-review and rollout readiness

Finish the approved migration checks and document controlled activation separately from direct-provider qualification.

**Acceptance checks:**
- Run repository-owned build and appropriate provider regression suites under Node22.22.1+; serial native qualification must complete without unowned actors or concurrent LLM calls.
- Self-review the complete diff against LLD error, ownership, budget and capability obligations; record evidence and unresolved limitations without invoking removed review endpoints.
- Record a controlled daemon activation and loaded-provider verification procedure after qualifying bytes and draining owned work; distinguish cached-daemon behavior from direct-provider evidence. No other Codex session termination, global configuration changes or automatic insecure rollback.
- Do not mark complete or deploy unqualified bytes when mandatory evidence is missing; preserve final human build approval and report separate tracker-binding follow-on failures.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| TransportProjectionAndArguments | `t1` |
| NoRelaxedExclusionRecovery | `t2` |
| ReadOnlyProviderRegression | `t2`, `t4` |
| NativeCodexConfigurationIsolation | `t3` |
| NativeCodexToolSurface | `t3` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/LLD.md`
- **[[c2]]** `prior-artifact` `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/LLD.md#3-contract-details` — "Contract and ephemeral data-model obligations, including validated transport metadata, invocation-only overrides, exact insrc tools and conservative refusal."
- **[[c3]]** `prior-artifact` `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/LLD.md#5-error-paths`
- **[[c4]]** `prior-artifact` `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/LLD.md#6-test-strategy`
- **[[c5]]** `prior-artifact` `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/LLD.md#7-migration`
