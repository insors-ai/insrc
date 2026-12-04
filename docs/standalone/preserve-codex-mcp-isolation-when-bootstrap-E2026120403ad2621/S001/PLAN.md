<!-- insrc:artifact PLAN-03ad2621402b6e23-s1 -->

# Plan: STORY-03ad2621402b6e23-s1

## Summary

**Epic:** `preserve-codex-mcp-isolation-when-bootstrap`
**LLD run:** `wf-1796383791472-mj1k65`
**LLD effective hash:** `7e067163021d...`

Complete the existing Codex MCP isolation repair under approved LLD revision2. Keep the four original tasks: finish transport-valid exclusions using a static credential-free URL for disabled HTTP peers, preserve terminal refusal, qualify plugin-backed HTTP and owned interactive subprocess cleanup, then rerun regression/self-review on final bytes. Prior cleanup evidence does not qualify the still-pending HTTP production fix; final human BUILD approval and controlled activation remain separate.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Same standalone issue; no sibling Stories.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Build transport-valid invocation exclusions | M | approved r1 | — | unit: TransportProjectionAndArguments | [[c1]] [[c2]] |
| 2 | **`t2`** Make exclusion failures terminal without relaxed retries | M | approved r1 | `t1` | unit: NoRelaxedExclusionRecovery; unit: ReadOnlyProviderRegression | [[c1]] [[c3]] |
| 3 | **`t3`** Qualify native Codex configuration and runtime MCP surface | M | approved r1 | `t1`, `t2` | integration: NativeCodexConfigurationIsolation; live: NativeCodexToolSurface | [[c1]] [[c4]] |
| 4 | **`t4`** Complete regression, self-review and rollout readiness | S | approved r1 | `t2`, `t3` | smoke: ProviderRegressionAndRolloutReadiness | [[c1]] [[c5]] |

### 2.1 TASK-03ad2621402b6e23-s1-t1 — Build transport-valid invocation exclusions

Complete existing transport-aware invocation exclusions with parser-valid HTTP disabled entries, preserving narrow discovery projection and existing caller guarantees.

**Acceptance checks:**
- Discovery validates report objects, unique names and conservative enabled state; enabled peers require supported transport metadata. Disabled peers and insrc need no copied transport.
- Retain only stdio type/command or streamable_http type; validate HTTP URL presence without retaining it. Reject malformed or unsupported enabled transports with named refusal.
- Enabled stdio peers get enabled=false plus a correctly TOML-escaped discovered command. Positively identified HTTP peers get enabled=false plus the fixed URL http://127.0.0.1:9/insrc-disabled, without a command field or a copied configured URL. Explicitly disabled peers are omitted. Preserve exact insrc tool restrictions, --disable apps, missing/disabled-insrc errors and immutable inputs.
- No copied args/env/auth/headers/configured URLs, global configuration mutation, extra subprocess or cache. The HTTP loopback URL is a static structural value only, never an execution fallback. Keep valid fake discovery metadata and dotted/quoted names/command escaping coverage.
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
- Exact production discovery and combined argv parse in installed Codex and disable every discovered enabled peer. Cover the observed stdio plugin servers, an owned plugin-backed HTTP server, a top-level HTTP server and escaped names. Assert the fixed HTTP URL in effective disabled entries; top-level inheritance alone is insufficient.
- Shared config before/after checks and an independent concurrent CLI snapshot show no global mutation. Interactive NativeRpc owns its new process group and sweeps on exit/error/abort/dispose; pending requests reject promptly, disposal is bounded to five seconds and unconfirmed group/platform closure is an explicit failure. Regress inherited-pipe parent exit, cancellation, pre-aborted startup and spawn failure; no executing descendant or credential copying.
- A corrected provider invocation returns a small schema-valid response; trusted CLI-correlated catalog/startup evidence proves excluded MCP servers expose no tools and insrc exposes only the allowed analyze tools. Model self-report and config-only evidence are insufficient. Final-byte evidence must retain the fixed HTTP transport values and --disable apps; fixture overlays may add setup fields but never remove production restrictions.
- Record Codex version, source identity, redacted argument shape, results and limitations. Missing trustworthy runtime evidence or env-skipped mandatory tests remain unverified and block a claim of qualification. Native built-in tools remain outside any exact allowlist claim.
- If the installed CLI supplies no trustworthy correlated runtime evidence, leave this task incomplete and report the concrete evidence gap; do not substitute config-only/model-self-report proof or broaden this issue into timeout/framework work.

### 2.4 TASK-03ad2621402b6e23-s1-t4 — Complete regression, self-review and rollout readiness

Finish the approved migration checks and document controlled activation separately from direct-provider qualification.

**Acceptance checks:**
- Run repository-owned build and appropriate provider regression suites under Node22.22.1+; serial native qualification must complete without unowned actors or concurrent LLM calls. Prior91-pass cleanup evidence predates the HTTP fix; rerun affected offline/native parsing and actual runtime qualification on the corrected HTTP production bytes.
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
