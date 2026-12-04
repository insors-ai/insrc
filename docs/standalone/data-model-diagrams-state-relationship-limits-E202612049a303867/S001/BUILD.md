<!-- insrc:artifact BUILD-9a303867a75a3dde-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-04T18:02:24.527Z  ·  **Updated:** 2026-12-04T18:03:44.872Z

**Commit:** 51a0b6038

## Scope

Data model diagrams state relationship limits that the definition does not give.

1. The far end of a relationship line says exactly what the slot states: none or more, one or more, exactly one, or none or one.

2. The near end claims no limit that the definition does not state. Because a slot says nothing about it, it is drawn as 'none or more'. This replaces the earlier plan's 'exactly one' near end.

3. The test that pins the old lines is corrected, and covers a relationship that requires at least one of many, both by being required and by a stated minimum.

Pages already written are not rewritten by hand. They show the corrected lines the next time their record's diagrams are generated. Not part of this defect: any new way for a definition to state a limit on the near end, and the data model view in the editor panel, which shows the slot's own cardinality and draws no near end.

## Summary

Fixed the relationship lines on data model diagram pages (commit 51a0b6038, src/workflow/artifacts/companion/er.ts). The near end is drawn as 'none or more' instead of 'exactly one', and the far end of a relationship that needs at least one of many is drawn as 'one or more'. The pinned lines in er-page.test.ts are corrected and a new test covers every slot form, including required many and a stated minimum; the three affected tests failed before the fix. Self-check: all 227 tests under src/workflow/artifacts pass and the project typecheck is clean. The language-coverage Story s1 data model was rendered with the fixed generator into a scratch folder and viewed in headless Chrome: the diagram draws and the line ends match. Diagram pages already written were not changed. Not done or not checked: the full test sweep was not run; the editor panel view was not changed and its tests were not run.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/artifacts/companion/__tests__/er-page.test.ts` — **insrc-build** (2026-12-04T18:03:44.872Z)
- `src/workflow/artifacts/companion/er.ts` — **insrc-build** (2026-12-04T18:03:44.872Z)
