<!-- insrc:artifact BUILD-639cd2159a87aedb-s6 -->

# Build (plan-driven) — Story s6

**Standalone:** no  ·  **Created:** 2026-11-29T12:53:27.868Z  ·  **Updated:** 2026-11-30T06:22:42.815Z

**Commit:** 17dc08df2

## Summary

Epic impact: covers Stories s1, s2, s3, s4, s5 -- all five are now built and approved, verified directly against real shipped artifacts in this Plan's own context.assemble step. t2, t3, t4, t7 pass the validate gate cleanly. t1, t5 and t6 are real, independently re-verified work (live probes, new/corrected tests, all passing locally, four rounds of human code review addressed in full -- see /tmp/.insrc/code-review-639cd2159a87aedb-s6.md and the review packet's round-by-round responses) that the automated gate cannot pass while design/code review generation is disabled: it distrusts a hand-amended Task scope as unverifiable chat-authorization, not a finding against the work itself. This Story fixed five real defects found while re-verifying evidence, all in src/shared/vibe-config-access.ts or src/shared/vibe-adapter.ts: search_tool_functions wrongly failing vibe-adapter.ts's qualification bypass-absence check (t5's own prerequisite); upsertServer corrupting a config whose mcp_servers is a dotted sub-table header or preamble assignment with no array header (t6); the same corruption when UPDATING an existing entry's command/args field already defined via a dotted key or trailing sub-table; a sub-table-ownership scan that stopped at an unrelated intervening table and a dotted-key scan that mistook string content for a real key or blocked unrelated field updates (both found in code review round 3); and, found in code review round 4, two further gaps -- a text-scan blind spot (hex-escaped keys, a Unicode line separator inside a header comment) now closed by a final real-TOML-reparse backstop in commit(), and an explicit field clear that silently no-op'd when the field was already dotted. ISSUE-d3e72fe73ee775a2 is CLOSED on a fresh live qualification resolving 'qualified' with real provenAgainst hashes, reproduced twice. All three gate-rejected Tasks need human approval with an explicit override. tsc --noEmit clean across every commit.

## Tasks validated

- ✗ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`
- ✗ `t5`
- ✗ `t6`
- ✓ `t7`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/standalone/preserve-ollama-routing-claude-streaming-reviews-E20261110738d62b8/ISSUE.md` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `src/workflow/__tests__/s6-vibe-issue-reconciliation.test.ts` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `docs/standalone/support-activity-supervised-reviews-through-mistral-E2026110430962d0f/ISSUE.md` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `docs/standalone/pass-vibe-chat-prompts-correctly-programmatic-E20261105910fce32/ISSUE.md` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `docs/standalone/vibe-s-read-only-session-cannot-E20261124d3e72fe7/ISSUE.md` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `.insrc/artifacts/TASK-639cd2159a87aedb-s6-t1.json` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S006/PLAN.md` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `src/shared/vibe-adapter.ts` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S002/TESTS.md` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `docs/standalone/read-vibe-configs-real-toml-parser-E202611090b3114f8/ISSUE.md` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `src/shared/__tests__/vibe-config-access.test.ts` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `src/shared/vibe-config-access.ts` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `.insrc/artifacts/TASK-639cd2159a87aedb-s6-t6.json` — **insrc-build** (2026-11-30T06:22:42.815Z)
- `.insrc/artifacts/TASK-639cd2159a87aedb-s6-t5.json` — **insrc-build** (2026-11-30T06:22:42.815Z)
