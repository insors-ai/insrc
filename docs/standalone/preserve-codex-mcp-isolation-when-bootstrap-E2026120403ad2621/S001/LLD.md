<!-- insrc:artifact LLD-03ad2621402b6e23-s1 -->

# LLD: STORY-03ad2621402b6e23-s1 — Preserve Codex MCP isolation when bootstrap rejects disable overrides

## Summary

**Epic:** `preserve-codex-mcp-isolation-when-bootstrap`
**HLD base run:** `wf-1796383791472-mj1k65`
**HLD effective hash:** `7e067163021d...`

Preserve complete invocation-local MCP exclusions and terminal refusal without relaxed retries. Repair HTTP plugin bootstrap by giving disabled HTTP peers a fixed credential-free loopback URL instead of relying on unavailable transport inheritance. Keep stdio metadata projection, native built-in policy and --disable apps unchanged. Qualify with owned plugin fixtures and an interactive RPC test client that owns its process group, observes disposal and bounds cancellation/cleanup. No shared configuration, public API, persistence or caller deadline changes.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. Epic impact analysis

**Does not apply**: Same standalone issue, no sibling Stories.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal-shared

### 3.1 `discoverCodexMcpServers`

```typescript
discoverCodexMcpServers(binPath: string, cwd: string, timeoutMs: number, signal?: AbortSignal): Promise<readonly CodexMcpServerStatus[]>
```

**Parameters:**
- `binPath: string` — Installed Codex CLI.
- `cwd: string` — Invocation working directory.
- `timeoutMs: number` — Remaining existing overall budget.
- `signal: AbortSignal` _(optional)_ — Existing cancellation signal.

**Returns:** `Promise<readonly CodexMcpServerStatus[]>` — Current name/enabled snapshot with only the transport discriminator and, for stdio, a nonempty command. Retain neither args/env/auth/header values nor remote URLs.

**Errors:**
- `CodexMcpServerOverrideUnsafeError` when An enabled non-insrc entry has unknown/missing transport type or missing/blank stdio command; name the server and refuse before exec.
- `Existing discovery/timeout/cancellation errors` when CLI list failure, malformed envelope/names, exhausted budget or cancellation.

**Preconditions:**
- Preserve current conservative enabled parsing: only explicit false establishes disabled; unknown enabled status is treated as enabled.
- Transport information comes from the CLI report, never from hard-coded built-in names or reading/copying global credential files.

**Postconditions:**
- No additional discovery/preflight process or capability cache.
- Disabled entries need no disable transport and can remain metadata-free.
- The discovered transport is an ephemeral projection owned by this call, not a persisted server registry.

### 3.2 `codexReadOnlySessionArgs`

```typescript
codexReadOnlySessionArgs(schemaPath: string, cwd: string, modelArgs: readonly string[], servers: readonly CodexMcpServerStatus[]): string[]
```

**Parameters:**
- `schemaPath: string` — Owned structured-output schema file.
- `cwd: string` — Repository directory.
- `modelArgs: readonly string[]` — Existing model/effort argv.
- `servers: readonly CodexMcpServerStatus[]` — Validated per-call server snapshot.

**Returns:** `string[]` — Existing read-only sandbox and one combined TOML override: insrc keeps exactly its analyze-tool restriction; enabled non-insrc stdio peers receive enabled=false plus their discovered command; known streamable_http peers receive enabled=false plus the fixed credential-free URL http://127.0.0.1:9/insrc-disabled. This structural URL makes both plugin-backed and top-level disabled entries valid without retaining or copying the configured URL/auth. Explicitly disabled peers receive no override. Every execution retains --disable apps for the implicit hosted-app bridge.

**Errors:**
- `CodexMcpServerNotRegisteredError` when Required insrc registration absent.
- `CodexMcpServerDisabledError` when insrc disabled; do not re-enable it.
- `CodexMcpServerOverrideUnsafeError` when An enabled non-insrc entry lacks validated supported transport metadata, including direct internal helper callers.

**Preconditions:**
- Validate direct helper input as well as discovered data; no default transport guessing.
- Known transport forms for this change are stdio and streamable_http. Unknown future forms refuse.

**Postconditions:**
- No enabled entry is omitted from the required exclusion set.
- Disabled stdio commands are structural configuration only; those servers must not start or expose tools.
- Do not inject stdio fields into HTTP entries or copy any configured URL/credentials into argv. For a positively identified HTTP peer only, use the fixed loopback discard URL http://127.0.0.1:9/insrc-disabled with enabled=false; it is a parser-valid placeholder, never a fallback execution endpoint.
- Preserve existing TOML quoting for server names including dots and escaping for command values; do not mutate caller arrays/objects.
- No new exclusions or global settings are written; no globally registered server is removed/stopped.
- No disabled peer starts or exposes tools. Plugin-backed HTTP entries must not rely on transport inheritance into the top-level override; native qualification covers this exact source.

### 3.3 `runReadOnlySession`

```typescript
runReadOnlySession<T>(prompt: string, schema: StructuredSchema, opts: ReadOnlySessionOpts): Promise<T>
```

**Parameters:**
- `prompt: string` — Read-only task.
- `schema: StructuredSchema` — Existing answer schema.
- `opts: ReadOnlySessionOpts` — Existing execution/capability/deadline/cancellation options.

**Returns:** `Promise<T>` — Schema-valid answer from an invocation retaining every required enabled-server exclusion; no native built-in tool allowlist is inferred.

**Errors:**
- `CodexMcpServerOverrideUnsafeError` when Required metadata is unavailable or Codex rejects a required MCP override through the recognized bootstrap-error path.
- `Existing capability-admission, project-config, discovery, CLI, schema, deadline and cancellation errors` when Preserve current conditions and typed propagation.

**Preconditions:**
- Capability-policy admission remains before every subprocess; do not qualify Codex for strict-read-analyze.
- Keep the existing total budget across configuration walk, discovery, exec and ordinary permitted transient retries.

**Postconditions:**
- Remove the unsafe-server recovery that filters attemptServers and retries with reduced exclusions.
- A typed MCP exclusion refusal is non-transient under both internalRetry settings; no inner or outer relaxed retry, provider substitution or silent policy downgrade.
- A diagnostic identifies refusal/server/reason without logging command, prompt, schema, args/env/auth/raw configuration.
- Normal transient retries retain full transport-valid exclusions and consume only the existing remaining budget.
- Owned subprocess/process-group and temporary-schema cleanup remain scoped to this invocation.
- Configuration-list evidence is not actual tool-surface evidence; live qualification must inspect a correlated tool catalog/observed startup rather than accept an LLM assertion.
- Existing global registry snapshot assumptions are unchanged; this fix does not claim atomic isolation against concurrent external configuration mutation.

### 3.4 `CodexMcpServerOverrideUnsafeError`

```typescript
class CodexMcpServerOverrideUnsafeError extends Error { constructor(readonly serverName: string); }
```

**Parameters:**
- `serverName: string` — Registration whose exclusion could not be established.

**Returns:** `CodexMcpServerOverrideUnsafeError` — Existing named refusal identity/serverName, with a clear exclusion-unavailable message.

**Preconditions:**
- Reuse the existing error; no invented global fallback mechanism.

**Postconditions:**
- Never convert refusal to a successful judge result or a retry without exclusions.

## 4. Data model changes

### 4.1 `CodexMcpServerStatus` — field-add

Internal ephemeral projection: add optional transport union {type:'stdio';command:string}|{type:'streamable_http'}. Existing name/enabled fields remain. For an enabled non-insrc entry metadata is mandatory by runtime invariant; optionality permits insrc/disabled records and minimizes unrelated caller churn. Discovery array owns0..N status records; each record has0..1 validated transport, not shared across calls. No persisted entity, storage migration, IPC schema or ownership relation changes. Direct helper callers with enabled peers must now supply metadata or receive explicit refusal.

```
transport?: { readonly type: 'stdio'; readonly command: string } | { readonly type: 'streamable_http' } | undefined
```

**Call sites:**
- `src/agent/providers/cli-provider.ts`

## 5. Error paths

**Error cases**

- **Enabled peer has incomplete or unsupported transport metadata.** (terminal)
  - Detection: Discovery or direct argv validation finds an unknown discriminator, absent transport, or non-string/blank stdio command; validate a known HTTP report's URL presence without retaining its value.
  - Response: Throw the existing named exclusion refusal before judge exec; log only the server/reason.
  - User impact: Explicit unavailable session rather than guessed or relaxed isolation.
- **Codex rejects an exclusion despite the validated transport shape.** (terminal)
  - Detection: Existing recognized invalid-transport bootstrap message from the invoked CLI.
  - Response: Return CodexMcpServerOverrideUnsafeError immediately; no attemptServers filtering or inner/outer retry for this refusal.
  - User impact: The server is named; no semantic verdict or success is invented.
- **Required insrc is absent/disabled or a project config layer cannot be excluded.** (terminal)
  - Detection: Existing discovery gates and project-config layer walk.
  - Response: Preserve existing typed refusals and do not enable insrc or alter project/global configuration.
  - User impact: User must provide a supported invocation configuration.
- **Discovery/CLI/schema failure is unrelated to exclusion rejection.** (terminal)
  - Detection: Existing subprocess result, JSON/report parsing or structured-answer validation.
  - Response: Preserve existing error identity/classification and ordinary bounded transient behavior; every retry retains all exclusions.
  - User impact: No successful answer without the existing schema checks.
- **Deadline expires or caller cancels during walk/discovery/exec.** (terminal)
  - Detection: Existing total-budget checks, process-group timeout or AbortSignal.
  - Response: Keep the existing timeout/cancellation result and close only owned children/schema files; no fresh budget.
  - User impact: No orphaned judge or partial success.
- **The same server appears more than once in discovery.** (terminal)
  - Detection: Duplicate registration name while validating the report.
  - Response: Refuse ambiguous discovery rather than emit duplicate TOML keys or choose an arbitrary transport; no exec.
  - User impact: Clear configuration/discovery error without an unsafe default.
- **The interactive qualification parent exits while descendants retain stdio, or the test cancels.** (terminal)
  - Detection: Owned child exit/error, test AbortSignal, or the bounded disposal wait.
  - Response: Reject pending RPC calls, sweep only the newly-created process group using existing helpers, and bound close to five seconds. Observe disposal; report child-not-closed, group-not-empty or unsupported platform evidence as unconfirmed, never as successful cleanup.
  - User impact: Qualification fails explicitly without waiting indefinitely or claiming orphan-free disposal.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Only enabled insrc is registered. | Existing insrc tool restriction and successful-path schema handling; no peer disable entries. |
| codex_app is explicitly disabled; cua_repl is enabled stdio. | Omit the redundant codex_app override; keep cua_repl enabled=false plus its discovered command. No hard-coded server-name exception. |
| A mixture of enabled stdio and streamable_http peers. | Each stdio peer gets enabled=false and its discovered command; each known HTTP peer gets enabled=false plus the fixed credential-free loopback URL. Never inject command into HTTP or copy any configured URL/auth. |
| Server names contain dots/quotes and command paths contain spaces/backslashes. | One combined quoted TOML table through argv, preserving literal names and values without shell evaluation. |
| Multiple enabled peers reject exclusion. | The first rejection ends this call; later mocks/peers are not reached through exclusion removal. |
| Unknown enabled flag, disabled server with absent metadata, or stale/foreign direct helper input. | Only explicit false permits omission. Enabled/unknown peers require supported metadata; disabled records may omit metadata. Do not mutate the input snapshot. |
| Other Codex sessions are active. | No config file writes, global unregister/disable commands or shared process termination. This call's argv controls only its own invocation; no new atomic-registry guarantee. |
| An enabled streamable_http peer is provided only by a plugin manifest. | The static loopback URL supplies the top-level disabled entry's transport. Bootstrap parses; the plugin peer never starts or exposes tools. No plugin identity discovery or configured endpoint copy. |

**Invariants to preserve**

- The existing read-only API/error/cwd/schema and capability-policy boundaries are consumed; strict-read-analyze is not newly qualified for Codex. [[c2]]
- Invocation-local overrides, conservative enabled state and insrc-only MCP analyze-tool restriction remain mandatory. [[c3]]
- Existing caller budgets/cancellation and schema validation remain in force; judge/MCP deadline framework work is outside this issue. [[c2]]
- Original Story a9ae072ce3b7b794/S001 and issue08f9dd3412bc10f0 remain historical references; removing prior relaxed-recovery behavior is an intentional compatibility correction. [[c1]]
- The implicit hosted-app bridge remains disabled with the validated --disable apps flag; no fallback removes this control. Native qualification helper changes stay test-local and do not change judge/MCP timeout policy. [[c3]]

## 6. Test strategy

**Test framework:** `Node built-in tests/tsx with repository-owned coordinator on Node22.22.1+. Serial provider/live work only. The cleanup repair has passed 91 tests with zero skips in run7beb1e0a-a22f-47f0-b5b7-2f75d1df5503; this predates the production HTTP repair. A controlled credential-free Codex0.172.0 probe validates the proposed fixed-loopback HTTP syntax for top-level and plugin-backed entries; it is configuration evidence only. After HTTP implementation, rerun affected unit/native/plugin and serial actual tool-surface qualification on the final bytes. Missing or skipped mandatory evidence remains unverified.`

**Test levels**

- **unit** — Validate the narrow discovery projection and transport-appropriate invocation argv.
  - Subjects: `TransportProjectionAndArguments`
  - Fixtures: `Extend existing fake discovery reports in src/agent/providers/__tests__/cli-readonly-session.test.ts with stdio/HTTP metadata; retain explicit malformed cases.`, `Cover explicit false versus absent enabled flags, missing/blank command, unknown type, malformed HTTP report, duplicate names, dotted/quoted names, command escaping, HTTP without injected command, enabled insrc checks and input immutability.`, `Assert no retained/copied args/env/auth/headers/URLs; enabled peers always have required disable entries.`, `Assert fixed HTTP URL equals http://127.0.0.1:9/insrc-disabled, with enabled=false and no command; original URL/auth sentinels never enter projection/argv/errors. Preserve all stdio and conservative-enabled cases.`
- **contract** — Prove rejection never relaxes exclusions and unchanged provider boundaries remain intact.
  - Subjects: `NoRelaxedExclusionRecovery`, `ReadOnlyProviderRegression`
  - Fixtures: `Replace existing removal-retry success expectations with first-rejection refusal and an unconsumed queued-success response.`, `Assert both internalRetry settings, transient-looking server names and multiple failures never create a second exclusion-relaxed exec.`, `Retain ordinary safe success/schema, project-layer, capability-admission, transient retry, timeout/cancellation and owned cleanup regressions, including policy observation tests and strict-schema tests.`
- **integration** — Verify real CLI configuration semantics with invocation-scoped fixtures and no model assertions.
  - Subjects: `NativeCodexConfigurationIsolation`
  - Fixtures: `Under the owned test coordinator, run the exact combined override through codex mcp list --json and inspect every discovered enabled state; include the live codex_app/cua_repl regression.`, `Use an owned temporary config for an HTTP fixture; do not edit user/project config or copy credentials.`, `Hash/check shared config before/after and verify another concurrent CLI configuration snapshot remains unchanged; retain CLI version, redacted argv shape and confirmed cleanup.`, `Create a credential-free owned CODEX_HOME containing a local enabled plugin manifest with an HTTP server, plus a top-level HTTP server. Discover through the production helper and apply its exact combined override; assert successful native parsing and both peers disabled. Do not only test top-level config inheritance.`, `Exercise extracted NativeRpc under controlled parent exit with a descendant retaining stdout/stderr, cancellation during an outstanding request, pre-aborted startup and spawn failure. Require bounded settlement and no executing descendant. Preserve explicit unconfirmed disposition if a platform/group cannot be established as gone. Cleanup assertions run after disposal, not instead of it.`
- **live** — Verify the actual resulting model MCP surface and successful/refused session behavior.
  - Subjects: `NativeCodexToolSurface`
  - Fixtures: `Serial INSRC_LIVE_TESTS=1 qualification via CliProvider and the installed Codex CLI; a successful small schema response must be from the corrected full-exclusion argv.`, `Correlate the owned CLI thread with authoritative tool-catalog/startup evidence showing only the allowed insrc MCP tools and no excluded companion startup/tool exposure; model self-report alone is insufficient.`, `If this CLI version does not expose a trustworthy catalog/startup proof, record the live requirement as unavailable rather than pass it; do not infer an exact native built-in tool allowlist.`, `Include explicit missing/unsupported transport and rejected-override refusal with no relaxed follow-up; no global server mutations.`, `Use the test AbortSignal for the owned app-server. The RPC client owns a fresh group, sweeps on exit/abort/dispose and observes closure. Equivalent runtime catalogs must include the revised transport-valid HTTP restrictions, even when fixture setup overlays transport fields. A native success without the fixed transport or --disable apps is not qualifying evidence.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `TransportProjectionAndArguments`, `NativeCodexConfigurationIsolation` |
| `ac2` | `NoRelaxedExclusionRecovery`, `NativeCodexToolSurface` |
| `ac3` | `ReadOnlyProviderRegression`, `NativeCodexConfigurationIsolation` |
| `ac4` | `ReadOnlyProviderRegression`, `NativeCodexToolSurface` |

## 7. Migration

**State before:** This Story already removed exclusion-relaxing retry and disabled implicit hosted apps. Critical review confirmed two remaining gaps: plugin-backed HTTP enabled=false-only entries fail bootstrap, and direct-child NativeRpc disposal can hang on inherited descendant pipes. The cleanup repair has passed the owned 91-test run; production HTTP code remains unchanged pending this revised contract's approval.

**State after:** HTTP peer exclusions retain the known HTTP transport type with a static credential-free loopback URL and enabled=false. Both native plugin-backed and top-level configuration cases parse without copying endpoints/auth. Native qualification owns its interactive process group, cancels pending requests, bounds disposal and refuses unconfirmed cleanup. No public/persistent/IPC change, relaxed retry or native built-in qualification.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. Approve this revised LLD and align the existing plan's t1 HTTP acceptance text with the fixed-loopback disabled transport. Continue the existing ISSUE/Story/tasks, without opening another issue or editing historical source Stories. — ↩ rollbackable
2. Implement the approved HTTP contract and its plugin regression. Preserve the built test-local process ownership repair. Run owned offline/native parsing regressions and serial actual MCP surface qualification against final bytes; record versions, source identity and observed disposal. A successful configuration probe is not model/tool-surface proof. — ↩ rollbackable
3. Deploy using the existing controlled daemon-update/restart procedure only after qualifying the built provider and draining active owned work. A running daemon may cache the old provider: direct new-provider qualification and loaded-daemon verification are distinct. Do not terminate other Codex sessions or alter their global MCP configuration. — ↩ rollbackable
4. Verify supported Codex read-only sessions retain all exclusions, and unsupported configurations produce explicit refusal. Do not automatically roll back to removal-based recovery or silently select another provider. Any source rollback needs an explicit operator decision and must not be described as preserving the corrected isolation guarantee. — ↩ rollbackable

**Backward compat:** The public read-only API, schema, caller budgets, named refusal and stdio behavior remain. Disabled HTTP entries now replace only their invocation-local URL with the fixed non-credential loopback value; configured URL/auth are not retained in discovery or arguments. Disabled peers still never execute. This intentionally corrects the prior incomplete HTTP override; no shared config changes. Native built-ins remain outside the read/analyze guarantee.

## 8. Alternatives considered

### 8.1 a1: Transport-valid disabled entries without endpoint retention — **CHOSEN**

Keep the existing projection and fill disabled HTTP entries with a fixed loopback URL.

Preserve stdio command exclusion and HTTP transport discriminator. HTTP entries contain enabled=false and url=http://127.0.0.1:9/insrc-disabled, a static syntactic transport value unrelated to any configured endpoint. Keep hosted apps disabled and typed terminal refusal. Reuse killProcessGroup and observeOwnedProcessDisposal in test-local interactive RPC ownership with abort and bounded shutdown.

### 8.2 a2: Plugin origin projection and namespace-specific exclusions

Discover plugin identities and disable each server in its original configuration namespace.

Extend discovery to retain plugin identity and configuration namespace, then generate per-plugin MCP policy overrides alongside top-level exclusions. Use the same bounded process-group ownership repair for qualification.

**Rejected because:** Current CLI report lacks plugin origin, requiring extra discovery/config-reading and a wider metadata contract. Namespace complexity is unnecessary for disabled-only transport.

## 9. References

- **[[c1]]** `prior-artifact` `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/ISSUE.md`
- **[[c2]]** `analyze-bundle` `design.story s1 provider-api-and-consumers` — "Analyzer caller coverage is incomplete; direct source inspection supplements it. Existing capability admission, schema handling, invocation ownership and caller budgets are preserved. Direct source cr"
- **[[c3]]** `code` `src/agent/providers/cli-provider.ts` — "Concrete existing error identities underlying the contract's legacy-error categories: Error for discovery/report failures and unparseable or absent answers; AbortError-named Error for cancellation; Co"
- **[[c4]]** `step-output` `design.story s1 live-config-compatibility and s6 test.strategy; s8 checklist.verify` — "Local acceptance labels: ac1 transport-valid exclusion; ac2 no relaxation; ac3 invocation/caller/budget preservation; ac4 actual tool-surface qualification. December4 configuration probes support the "
- **[[c5]]** `prior-artifact` `docs/standalone/cliprovider-runreadonlysession-s-read-only-tool-E20261124a9ae072c/S001/LLD.md`
- **[[c6]]** `prior-artifact` `docs/standalone/codexreadonlysessionargs-blanket-per-server-disable-override-E2026112408f9dd34/S001/LLD.md`
- **[[c7]]** `step-output` `design.story s2 through s8` — "Contract, error paths, test strategy and migration are carried from their authoring steps. No persistent entity relationship, module dependency or user-facing layout changes require a visual companion"
- **[[c8]]** `code` `src/agent/providers/__tests__/helpers/native-codex-rpc.ts` — "Test-local interactive client reuses killProcessGroup and observeOwnedProcessDisposal, binds AbortSignal, rejects pending calls and bounds close to five seconds with explicit unconfirmed-disposal fail"
- **[[c9]]** `doc` `docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/review-fixes-evidence.json` — "Owned91-pass cleanup qualification predates production HTTP repair. Controlled credential-free Codex0.172.0 parser probe validates enabled=false plus fixed loopback URL for top-level and plugin-backed"
