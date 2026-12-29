<!-- insrc:artifact TESTS-e1bfe4a4e63b6e95-s6 -->

# Tests: e1bfe4a4e63b6e95 s6

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 25 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-29T11:13:55.928Z on commit `cc03bedb5`. Tests check: **passed**. 18 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/workflow/amendments/__tests__/definition-notes.test.ts: record validator accepts a note and refuses mixed bases and malformed targets or effects**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | record validator accepts a note and an HLD kind, each with its own base | `src/workflow/amendments/__tests__/definition-notes.test.ts` |
| pass | record validator refuses mixed or missing bases | `src/workflow/amendments/__tests__/definition-notes.test.ts` |
| pass | record validator refuses a note with a malformed target or effect | `src/workflow/amendments/__tests__/definition-notes.test.ts` |

**unit: src/workflow/amendments/__tests__/store.test.ts and src/workflow/convert/__tests__ pass unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | proposeAmendment writes a record then readAmendment returns it | `src/workflow/amendments/__tests__/store.test.ts` |
| pass | nextAmendmentId advances past existing entries | `src/workflow/amendments/__tests__/store.test.ts` |
| pass | fieldAdd appends a documented field marker to interfaceSketch | `src/workflow/amendments/__tests__/applier.test.ts` |
| pass | altered LLDs per amendment type; proposing LLD excluded | `src/workflow/amendments/__tests__/drift-targets.test.ts` |
| pass | getEffectiveHld with no amendments returns base unchanged | `src/workflow/amendments/__tests__/effective-and-staleness.test.ts` |
| pass | stored flags reported with cause; chain status shows it | `src/workflow/amendments/__tests__/staleness.test.ts` |
| pass | nextAmendmentId returns the same AMD text for existing amendment files and the next counter | `src/workflow/amendments/__tests__/next-amendment-id.test.ts` |
| pass | convert-amendments.test.ts: a flat amendment becomes a head with a lifecycle from its stamps | `src/workflow/convert/__tests__/convert-amendments.test.ts` |
| pass | convert-apply.test.ts: apply converts every artifact in the stated order and refuses while the delivery reader reads legacy stamps | `src/workflow/convert/__tests__/convert-apply.test.ts` |
| pass | convert-repeat.test.ts: a second apply writes nothing more, and an apply crashed at each step is rolled back and then reruns cleanly | `src/workflow/convert/__tests__/convert-repeat.test.ts` |
| pass | convert-verify.test.ts: an approved legacy head verifies with no difference and a planted difference is reported | `src/workflow/convert/__tests__/convert-verify.test.ts` |
| pass | convert-lifecycle-backfill.test.ts: the lifecycle and the migrated entries are computed from the legacy fields | `src/workflow/convert/__tests__/convert-lifecycle-backfill.test.ts` |
| pass | convert-marker.test.ts: the marker is written last and only when every head is clean | `src/workflow/convert/__tests__/convert-marker.test.ts` |
| pass | migrated-head.test.ts: an approved head keeps its revision number, status and approval and a crash at each step then a rerun leaves one entry per id | `src/workflow/convert/__tests__/migrated-head.test.ts` |
| pass | repair on a store with an uppercase head holding body.feedback and an approved flat amendment: the head is renamed, the feedback survives under the new id, and the amendment stays approved | `src/workflow/convert/__tests__/repair.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/amendments/__tests__/applier.test.ts` | 0 | 21 | 0.6 s |  |
| `src/workflow/amendments/__tests__/definition-notes.test.ts` | 0 | 3 | 0.3 s |  |
| `src/workflow/amendments/__tests__/drift-targets.test.ts` | 0 | 2 | 0.6 s |  |
| `src/workflow/amendments/__tests__/effective-and-staleness.test.ts` | 0 | 7 | 0.6 s |  |
| `src/workflow/amendments/__tests__/next-amendment-id.test.ts` | 0 | 1 | 0.6 s |  |
| `src/workflow/amendments/__tests__/staleness.test.ts` | 0 | 3 | 0.7 s |  |
| `src/workflow/amendments/__tests__/store.test.ts` | 0 | 14 | 0.6 s |  |
| `src/workflow/convert/__tests__/convert-amendments.test.ts` | 0 | 10 | 0.7 s |  |
| `src/workflow/convert/__tests__/convert-apply.test.ts` | 0 | 8 | 1.4 s |  |
| `src/workflow/convert/__tests__/convert-lifecycle-backfill.test.ts` | 0 | 6 | 0.6 s |  |
| `src/workflow/convert/__tests__/convert-marker.test.ts` | 0 | 2 | 0.6 s |  |
| `src/workflow/convert/__tests__/convert-repeat.test.ts` | 0 | 3 | 2.2 s |  |
| `src/workflow/convert/__tests__/convert-verify.test.ts` | 0 | 2 | 0.7 s |  |
| `src/workflow/convert/__tests__/migrated-head.test.ts` | 0 | 3 | 0.6 s |  |
| `src/workflow/convert/__tests__/repair.test.ts` | 0 | 12 | 1.3 s |  |

## t2

Run at 2026-12-29T11:16:26.361Z on commit `ad493afd0`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/workflow/amendments/__tests__/definition-notes.test.ts: an approved note leaves getEffectiveHash and scanLldStaleness unchanged; approvedInApplyOrder excludes it; applyOne throws; driftTargetStories returns []**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an approved note leaves the effective HLD, its hash and LLD staleness unchanged and is never applied | `src/workflow/amendments/__tests__/definition-notes.test.ts` |
| pass | approvedInApplyOrder excludes a note; the applier refuses one; driftTargetStories returns [] | `src/workflow/amendments/__tests__/definition-notes.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/amendments/__tests__/definition-notes.test.ts` | 0 | 5 | 0.6 s |  |

## t3

Run at 2026-12-29T11:29:24.482Z on commit `2b34b37ff`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/workflow/amendments/__tests__/definition-notes.test.ts: proposeDefinitionAmendment writes one pending AMD; each refusal names its target or field and writes nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | proposeDefinitionAmendment writes one pending AMD on the approved Define | `src/workflow/amendments/__tests__/definition-notes.test.ts` |
| pass | proposeDefinitionAmendment names a missing target and writes nothing | `src/workflow/amendments/__tests__/definition-notes.test.ts` |
| pass | two overlapping proposals get distinct ids and both notes are kept | `src/workflow/amendments/__tests__/definition-notes.test.ts` |
| pass | proposeDefinitionAmendment refuses an unapproved Define and an invalid note, writing nothing | `src/workflow/amendments/__tests__/definition-notes.test.ts` |
| pass | proposeDefinitionAmendment refuses a Define changed after its approval or unreadable, writing nothing | `src/workflow/amendments/__tests__/definition-notes.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/amendments/__tests__/definition-notes.test.ts` | 0 | 10 | 0.6 s |  |
