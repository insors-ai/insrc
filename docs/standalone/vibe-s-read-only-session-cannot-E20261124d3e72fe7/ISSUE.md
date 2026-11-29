<!-- insrc:artifact ISSUE-d3e72fe73ee775a2 -->

# Vibe's read-only session cannot call the insrc MCP analyze tools headlessly because --enabled-tools does not bypass vibe's separate agent-approval gate

## Reproduction

1. Build a CliProvider with kind 'vibe' and call runReadOnlySession with a prompt asking it to call the insrc analyze MCP tool, against a repo whose .vibe/config.toml correctly registers the insrc MCP server (confirmed live 2026-11-24 with INSRC_LIVE_TESTS=1 against the real vibe and vibe-app-server binaries, repo /home/subho/work/dev/insors/insrc).
2. Expected: the model calls the insrc analyze tool (now correctly named mcp_insrc.insrc_analyze / mcp_insrc.insrc_analyze_step, per READ_ONLY_SESSION_VIBE_TOOL_NAMES) and the call succeeds, since it is in the enabled-tools set.
3. Observed: the call is denied. One live run reported the tool call was 'denied by the approval callback with tool_denied'; another live run (same setup) reported the model could not find any insrc_* tool at all ('capability search returned zero insrc_* tools'). Both runs used the same --enabled-tools arguments; read_file and grep (vibe's own built-in tools, also in the enabled set) worked normally in every run, and the write-refusal check (no file created) also held in every run -- only the MCP-provided insrc tools are affected.
4. Separately confirmed via `vibe --help` (2026-11-24, real installed vibe CLI): vibe has a second, independent authorization layer on top of --enabled-tools -- an agent policy selected by --agent <ask|accept-edits|smart-approve|auto-approve> (or --auto-approve as a shorthand for the auto-approve agent), which the read-only session never sets.

## Root cause

readOnlySessionOnce's vibe branch (src/agent/providers/cli-provider.ts:581-592) and runVibe (src/agent/providers/cli-provider.ts:666-716) build the read-only session's enabledTools/args purely from READ_ONLY_SESSION_VIBE_TOOL_NAMES (src/agent/providers/cli-provider.ts:118), and runVibe's verifyRuntime check (src/agent/providers/cli-provider.ts:697-710) only verifies that the runtime's reported tools match that allowlist and that `bypassToolPermissions === false` (src/agent/providers/cli-provider.ts:699) -- i.e. it treats --enabled-tools as the complete authorization story, the same way codex's --sandbox read-only and claude's --allowedTools are. But vibe --help (confirmed live) shows --enabled-tools only controls WHICH tools exist in the session; whether calling one of them executes or is denied is governed by a SEPARATE --agent policy (default 'ask' unless --agent/--auto-approve is passed), which the read-only session never sets (runVibe only sets agentConfig.autoApprove from args.includes('--auto-approve') at src/agent/providers/cli-provider.ts:694, and the read-only session's args never include that flag). Under the default 'ask' policy with no interactive approver attached (the read-only session runs headlessly via -p), a call to a provided (MCP) tool is denied rather than answered, which is what the live runs observed for the insrc analyze tools; vibe's own built-in read_file/grep tools are unaffected because they are not gated by this provided-tool approval mechanism.

## Fix intent

Determine, by investigating vibe's actual session/start agentConfig surface, whether a narrower authorization exists that allows ONLY the insrc MCP server's tools to execute without requiring the blanket --auto-approve/bypassToolPermissions=true bypass that runVibe's verifyRuntime check (src/agent/providers/cli-provider.ts:699) currently treats as a sign the session is unsafe. If such a narrower mechanism exists, the read-only session should use it so the insrc analyze tools can run while the rest of the existing safety invariant (no blanket approval bypass) is preserved; if no such mechanism exists, the fix intent and its safety tradeoffs need to be decided as part of the design before any code changes.

## Citations

- **[[c1]]** `code` `src/agent/providers/cli-provider.ts:581-592`
- **[[c2]]** `code` `src/agent/providers/cli-provider.ts:666-716`
- **[[c3]]** `code` `src/agent/providers/cli-provider.ts:697-710`
- **[[c4]]** `code` `src/agent/providers/cli-provider.ts:118`
- **[[c5]]** `code` `src/agent/providers/cli-provider.ts:694`

## Reconciliation (Epic `unify-vibe-one-plain-cli-adapter`, Story s6)

### CLOSED (superseding the 2026-11-29 "stays open" reconciliation below)

As first reconciled below, s2's own live qualification run on 2026-11-29 resolved
`status:'unavailable'` -- genuine, structurally-proven, not a defect in the qualification
suite itself. Investigating that specific blocker found three real, narrower defects in
vibe-adapter.ts's read-only launch profile and qualification check (tracked and fixed
separately: `ISSUE-9583f52fe5a2248f` for the `--enabled-tools` naming + missing
`--auto-approve`, commit `fb6842103`; the `search_tool_functions` bypass-absence exemption,
commit `f93450a99`). With both fixed, a fresh live run against the real installed vibe 3.1.5
binary on 2026-11-30 (`docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S002/TESTS.md`'s
Addendum) resolved `status:'qualified'`, `allowedTools: ['insrc_analyze', 'insrc_analyze_step']`,
with a `provenAgainst` record carrying s2's CURRENT field names (`stableDescriptorHash`,
`effectiveConfigFingerprint` -- never the HLD's original, now-superseded
`{ binaryVersion, effectivePolicy }` shape): `provenAgainst: { stableDescriptorHash:
"ee41f104306eb3a428f06d9f188c92367f47d24d766e8aa0e5190ec38633e768", effectiveConfigFingerprint:
"6d6dbd74a396024fac1caee428e0f220d51b7e90f25bbda3e44985f67bf0ab86" }`. Reproduced twice. This
issue's originally-reported symptom -- the insrc analyze tools cannot be called in a read-only
Vibe session -- is now resolved end-to-end in this environment. Closed on that live-qualified
evidence.

### Prior reconciliation (2026-11-29) — superseded, kept for history

Per this Story's own error-path design ("s2's live qualification suite fails to qualify the read-only mode... ISSUE-d3e72fe73ee775a2 stays open, citing the specific qualification failure reason"), this issue is NOT closed. Story s2 correctly built and unit/integration-tested the adapter-owned qualification MECHANISM — `ReadOnlyCapability.status: 'qualified' | 'unavailable'`, never caller-supplied, bound to a `provenAgainst` record now shaped `{ stableDescriptorHash, effectiveConfigFingerprint }` (`src/shared/vibe-adapter.ts:118`), not the HLD's original, now-superseded `{ binaryVersion, effectivePolicy }` shape. But s2's own LIVE qualification run against the real installed binary (`docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S002/TESTS.md`) resolved `status:'unavailable'`, reason: *"allow-side probe: insrc_analyze and/or insrc_analyze_step did not show a confirmed completed call (attempt 2/2)"* — the insrc MCP connector was not registered in the model's own callable toolset in that live run, even though `config.enabled_tools` correctly listed the two connector tools. s2's own build accepts this as a genuine, structurally-proven "stays unavailable" outcome (not a code defect in the qualification suite itself), but it means THIS issue's own originally-reported symptom — the insrc analyze tools cannot be called in a read-only Vibe session — has not actually been resolved end-to-end in this environment; it is now blocked on the MCP connector's own registration/visibility, a different specific cause than the approval-gate cause this issue originally diagnosed. Left open, citing this specific current blocker, rather than closed on the mechanism's correctness alone.
