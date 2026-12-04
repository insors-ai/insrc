<!-- insrc:artifact BUILD-fed7c7ab804fa445-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-04T19:29:33.544Z  ·  **Updated:** 2026-12-04T19:33:03.869Z

**Commit:** d0544edae

## Scope

Re-rendering a record page can drop its Resolved questions section.

Root cause: the page renderers for a definition, a high-level design and a story design do not include the resolved answers; each writer that rewrites a page has to add that tail itself. Recording a resolution does so (src/workflow/questions.ts), and the automatic tracker push does so through a private helper (src/workflow/tracker-auto.ts). Two writers call the bare renderer instead: appending a Story to a definition (src/workflow/gates.ts) and linking documents to tracker issues (src/workflow/tracker/link.ts).

Fix intent: every writer that rewrites an existing definition, high-level design or story design page keeps the same tail the other rewriting writers produce, so a resolved answer never disappears from a page. The tail is assembled in one shared place. Stored records do not change, pages already rewritten are not repaired, and the repeated reference list in the tail is existing behaviour and is not changed.

## Summary

A new module, src/workflow/record-pages.ts, builds a rewritten Define, HLD or LLD page: the core render followed by the resolved answers and the citation list. All four writers that rewrite such pages use it: recording a resolution, the automatic tracker push, appending a Story to a Define and linking documents to tracker issues. The last two now also carry the repeated citation list that the other two already produced. Three tests were added. Self-check: the typecheck is clean; 45 test files that use the changed writers ran 282 tests, 279 passed and 3 failed; the same three fail on an untouched copy of the previous commit (two in handler-runtime.test.ts, one in artifact-write-inventory.test.ts). The full sweep was not run. Pages already rewritten are not repaired. Commit d0544edae.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/__tests__/questions.test.ts` — **insrc-build** (2026-12-04T19:33:03.869Z)
- `src/workflow/gates.ts` — **insrc-build** (2026-12-04T19:33:03.869Z)
- `src/workflow/questions.ts` — **insrc-build** (2026-12-04T19:33:03.869Z)
- `src/workflow/record-pages.ts` — **insrc-build** (2026-12-04T19:33:03.869Z)
- `src/workflow/tracker-auto.ts` — **insrc-build** (2026-12-04T19:33:03.869Z)
- `src/workflow/tracker/__tests__/link-issue-docs.test.ts` — **insrc-build** (2026-12-04T19:33:03.869Z)
- `src/workflow/tracker/link.ts` — **insrc-build** (2026-12-04T19:33:03.869Z)
