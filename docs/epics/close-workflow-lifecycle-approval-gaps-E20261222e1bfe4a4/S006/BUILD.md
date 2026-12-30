<!-- insrc:artifact BUILD-e1bfe4a4e63b6e95-s6 -->

# Build (plan-driven) — Story s6

**Standalone:** no  ·  **Created:** 2026-12-29T11:12:29.304Z  ·  **Updated:** 2026-12-30T14:52:48.625Z

**Commit:** 7292f154b

## Summary

Epic impact: covers s1, s2, s3, s4 and s5. Self-review fix (2786fccc1): approveArtifactByJsonPath now refuses a definition note with DefinitionChangedError ('definition-changed: ...', nothing written, the note stays pending) when its Define is not at an approved revision, the noted item is gone, or the item was reworded since the note was proposed. A Define change that leaves the item as it was (an extend, another item) does not block it. New tests in src/daemon/__tests__/workflow-definition-note.test.ts pin both cases and the reader mark; they fail without the fix. The earlier t7 behaviour (no drift flagging, DEF page re-render and check-in) is unchanged.

## Tasks validated

- ✗ `t1`
- ✓ `t2`
- ✗ `t3`
- ✓ `t4`
- ✗ `t5`
- ✗ `t6`
- ✗ `t7`
- ✗ `t8`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/amendments/__tests__/definition-notes.test.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/amendments/applier.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/amendments/types.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s6.log.jsonl` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/amendments/drift-targets.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/amendments/store.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/amendments/definition-notes.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `AGENTS.md` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `CLAUDE.md` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `docs/daemon.md` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/daemon/__tests__/handler-runtime.test.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/daemon/__tests__/workflow-definition-note.test.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/daemon/repo-call-audit.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/daemon/threads/method-class.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/daemon/workflow-definition-note.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/mcp/__tests__/definition-note-tool.test.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/mcp/__tests__/forward-step.test.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/mcp/__tests__/schema-registry.test.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/mcp/daemon-stream.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/prompts/steering-block.md` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/amendments/__tests__/define-fixture.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/__tests__/definition-notes-readers.test.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/amendments/effective-definition.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/gates.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/runners/design-epic/index.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/runners/design-story/index.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/runners/design-story/standalone.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/runners/plan/index.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/runners/tracker/context.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/tracker/conventions.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/daemon/steps/build-step/render.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/runners/tracker/index.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/runners/tracker/schemas.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/daemon/workflow-revise.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/artifacts/define.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/questions.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/record-pages.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/tracker-auto.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/workflow/tracker/link.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `src/daemon/approve-pipeline.ts` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S006/evidence/t8-smoke.md` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `.insrc/artifacts/EPIC-a9c381c41406d482.json` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `.insrc/artifacts/EPIC-a9c381c41406d482.log.jsonl` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `.insrc/artifacts/LLD-a9c381c41406d482-s1.json` — **insrc-build** (2026-12-30T14:52:48.625Z)
- `.insrc/artifacts/LLD-a9c381c41406d482-s1.log.jsonl` — **insrc-build** (2026-12-30T14:52:48.625Z)
