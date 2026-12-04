<!-- insrc:artifact BUILD-1b517fee7dfb9f1c-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-11-27T05:33:54.796Z  ·  **Updated:** 2026-11-27T05:42:32.951Z

**Commit:** bf8f82b9e

## Scope

Correct/remove the dead 'insrc workflow amend <slug> --list' CLI reference from insrc_workflow_step's tool description, and add a dedicated amendment section to src/prompts/steering-block.md covering: what an amendment is, the 10 kinds, that a pending one is an emergent step-output side effect of define/design.story rather than a direct call, and that it is approved through the existing insrc_present + insrc_workflow_approve({artifactPath}) gate like any other artifact. Mirror into vscode-plugin/assets/steering-block.md if it is a synced copy.

## Triage rationale

Two isolated documentation-content fixes with no code-logic change: remove the dead CLI reference and add a dedicated amendment section to steering-block.md.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/daemon/__tests__/guide-sections.test.ts` — **insrc-build** (2026-11-27T05:42:32.951Z)
- `src/daemon/__tests__/guide-strip.test.ts` — **insrc-build** (2026-11-27T05:42:32.951Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-11-27T05:42:32.951Z)
- `src/mcp/server.ts` — **insrc-build** (2026-11-27T05:42:32.951Z)
- `src/prompts/steering-block.md` — **insrc-build** (2026-11-27T05:42:32.951Z)
