<!-- insrc:artifact BUILD-e6fe1bd40fa2d434-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-30T12:09:46.574Z  ·  **Updated:** 2026-12-30T12:15:45.569Z

**Commit:** 20f12bd17

## Scope

Ending a record whose content was written outside the store works the way approving it already does: withdraw and supersede adopt a head that is exactly one content change past its log (the adoption is logged, then the record is ended), still bound to the fingerprint insrc_present returned and still refused for any other integrity conflict (a hash mismatch, a log ahead of its head, a revision number raised by hand). insrc_present lists an open Epic or Story unit record that is named explicitly in a separate endable listing with its fingerprint, never as presented or approvable, so insrc_workflow_end can end it with the user's yes. Nothing else about approval, correction or the pending list changes.

## Triage rationale

Small bugfix (no design): two narrow gaps in existing paths: add withdraw/supersede to the existing adoption rule, and an additive endable listing in insrc_present; reuses the existing end call.

## Summary

Epic impact: does not apply; this is a standalone bugfix. It changes Story e1bfe4a4 s1's end path, named in the ISSUE's designImpact for LLD-e1bfe4a4e63b6e95-s1. A withdraw or supersede bound to the fingerprint insrc_present returned (insrc_workflow_end) now adopts a head written outside the store, by the same rule approve uses (adoptionOf: any raw content writes since the last logged revision, adopted as one entry at the head's revision; the ISSUE's "exactly one content change" means one adoption step, as approve does, pinned by a test). An unbound internal end (re-plan, supersession, signoff) and every other integrity conflict (hand-raised revision number, content restored to the logged one, hash mismatch) behave as before. Round 2: approve/review/complete keep their original adoption wording (pinned); ends log their own wording. The daemon's read-only workflow.revisionPresentable reports an open EPIC or STORY unit record as endOnly, and insrc_present lists it under endable with endableDigests and endableContent, never as presented, revisable or approvable. A hash-mismatched open unit is presented for correction first, as any other hash-mismatched record is, because the end call refuses a hash mismatch (pinned by a test); that is the existing correction path, unchanged. Tool-surface golden updated for the two changed descriptions.

## Tasks validated

- ✗ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/daemon/__tests__/workflow-end.test.ts` — **insrc-build** (2026-12-30T12:15:45.569Z)
- `src/daemon/__tests__/workflow-revise.test.ts` — **insrc-build** (2026-12-30T12:15:45.569Z)
- `src/daemon/workflow-end.ts` — **insrc-build** (2026-12-30T12:15:45.569Z)
- `src/daemon/workflow-revise.ts` — **insrc-build** (2026-12-30T12:15:45.569Z)
- `src/mcp/__tests__/fixtures/tool-surface.golden.json` — **insrc-build** (2026-12-30T12:15:45.569Z)
- `src/mcp/__tests__/forward-step.test.ts` — **insrc-build** (2026-12-30T12:15:45.569Z)
- `src/mcp/__tests__/present-dispatch.test.ts` — **insrc-build** (2026-12-30T12:15:45.569Z)
- `src/mcp/daemon-stream.ts` — **insrc-build** (2026-12-30T12:15:45.569Z)
- `src/mcp/server.ts` — **insrc-build** (2026-12-30T12:15:45.569Z)
- `src/workflow/artifact-core/__tests__/lifecycle-adopt.test.ts` — **insrc-build** (2026-12-30T12:15:45.569Z)
- `src/workflow/artifact-core/lifecycle-service.ts` — **insrc-build** (2026-12-30T12:15:45.569Z)
