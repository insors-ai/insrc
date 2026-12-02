<!-- insrc:artifact BUILD-9583f52fe5a2248f-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-11-29T16:00:12.941Z  ·  **Updated:** 2026-11-29T16:05:35.101Z

**Commit:** fb6842103

## Scope

Fix vibe --enabled-tools flag values AND add --auto-approve so read-only sessions actually get the two analyze tools (ISSUE-9583f52fe5a2248f)

## Triage rationale

Small, localized bugfix confined to buildArgv's read-only branch in src/shared/vibe-adapter.ts plus its related tests; no LLD needed.

## Summary

Fixes buildArgv's read-only branch in src/shared/vibe-adapter.ts: (1) the --enabled-tools value changed from connector_insrc_&lt;toolId&gt; to the MCP display-name form insrc_&lt;toolId&gt; (live-verified against vibe 3.1.5: the server is registered as "insrc", and --enabled-tools matches {server}_{tool}, not a connector_ prefix -- that form matched nothing, so the mcp_insrc connector never mounted); (2) added buildApprovalArgs('auto') (--auto-approve) to the same branch, since even with the corrected name, vibe's default headless approval policy denied every tool call including the two allowed ones. candidateNameForms gained the new display-name form (alongside the existing bare/connector_/mcp_insrc. forms, for robustness); runQualificationSuite's required-catalog echo was aligned to the new name. Live-verified end-to-end: insrc_analyze succeeds, file_system.bash and file_system.read_file stay denied ("Tool call denied: ... Tool execution denied by approval policy"), and an out-of-allowlist insrc tool (insrc_schema) isn't even registered -- so --enabled-tools's own allowlist, not the approval flag, is what keeps the read-only guarantee. Updated vibe-adapter-readonly-argv.test.ts, vibe-adapter-readonly-qualification.test.ts (all fixture enabled_tools/toolName values), and cli-provider-readonly-vibe.test.ts to the new naming and the added --auto-approve flag. tsc --noEmit clean; the five affected test files (52 tests) all pass. The two Kotlin/native-broker/Ollama-transport failures seen in a broader glob sweep are pre-existing and unrelated (confirmed out of scope of this change -- different subsystems entirely, and reproduce from resource contention when running many heavy suites outside the project's own test coordinator).

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/agent/providers/__tests__/cli-provider-readonly-vibe.test.ts` — **insrc-build** (2026-11-29T16:05:35.101Z)
- `src/shared/__tests__/vibe-adapter-readonly-argv.test.ts` — **insrc-build** (2026-11-29T16:05:35.101Z)
- `src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts` — **insrc-build** (2026-11-29T16:05:35.101Z)
- `src/shared/vibe-adapter.ts` — **insrc-build** (2026-11-29T16:05:35.101Z)
