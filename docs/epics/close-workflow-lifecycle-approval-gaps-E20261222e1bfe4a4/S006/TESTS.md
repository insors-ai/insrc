<!-- insrc:artifact TESTS-e1bfe4a4e63b6e95-s6 -->

# Tests: e1bfe4a4e63b6e95 s6

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 48 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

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

Run at 2026-12-30T14:47:12.982Z on commit `2786fccc1`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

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
| `src/workflow/amendments/__tests__/definition-notes.test.ts` | 0 | 12 | 0.6 s |  |

## t4

Run at 2026-12-29T11:51:51.547Z on commit `c7a695ef4`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/daemon/__tests__/workflow-definition-note.test.ts: the daemon call refuses an unregistered repo, forwards refusals, and writes a pending AMD that insrc_present lists as presented**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | workflow.proposeDefinitionNote is registered, audited as modifying and refuses a missing or unregistered repo | `src/daemon/__tests__/workflow-definition-note.test.ts` |
| pass | workflow.proposeDefinitionNote forwards each coded refusal and writes nothing | `src/daemon/__tests__/workflow-definition-note.test.ts` |
| pass | workflow.proposeDefinitionNote writes one pending AMD that insrc_present lists as presented | `src/daemon/__tests__/workflow-definition-note.test.ts` |

**integration: src/mcp/__tests__/definition-note-tool.test.ts: argument validation, forwarding, description wording; tool-list snapshot and steering rows**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | insrc_definition_note refuses bad arguments before calling the daemon | `src/mcp/__tests__/definition-note-tool.test.ts` |
| pass | insrc_definition_note forwards a valid note to workflow.proposeDefinitionNote and relays the answer | `src/mcp/__tests__/definition-note-tool.test.ts` |
| pass | insrc_definition_note says proposing never approves and names insrc_present and insrc_workflow_approve | `src/mcp/__tests__/definition-note-tool.test.ts` |
| pass | insrc_definition_note has a steering catalog row in the steering block, CLAUDE.md and AGENTS.md | `src/mcp/__tests__/definition-note-tool.test.ts` |
| pass | MCP tool surface matches the recorded names, descriptions and input schemas | `src/mcp/__tests__/forward-step.test.ts` |

**unit: src/daemon/__tests__/repo-call-audit.test.ts, repo-call-table.test.ts and daemon-doc-repo-table.test.ts pass with the new row**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | repo-call-audit.test.ts: every method of the handler registry and every step phase has an audit entry marked modifying, read-only or daemon-store | `src/daemon/__tests__/repo-call-audit.test.ts` |
| pass | repo-call-table.test.ts: every registered RPC method and step phase is a table row or on the reviewed read-only list, and every row names a registered method | `src/daemon/__tests__/repo-call-table.test.ts` |
| pass | daemon-doc-repo-table.test.ts: docs/daemon.md lists the methods of the table and the refusal codes | `src/daemon/__tests__/daemon-doc-repo-table.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/daemon-doc-repo-table.test.ts` | 0 | 1 | 0.3 s |  |
| `src/daemon/__tests__/repo-call-audit.test.ts` | 0 | 3 | 1 s |  |
| `src/daemon/__tests__/repo-call-table.test.ts` | 0 | 1 | 1 s |  |
| `src/daemon/__tests__/workflow-definition-note.test.ts` | 0 | 3 | 0.9 s |  |
| `src/mcp/__tests__/definition-note-tool.test.ts` | 0 | 4 | 0.7 s |  |
| `src/mcp/__tests__/forward-step.test.ts` | 0 | 6 | 2.6 s |  |

## t5

Run at 2026-12-30T14:51:30.320Z on commit `7292f154b`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/workflow/amendments/__tests__/definition-notes.test.ts: getEffectiveDefinition latest-wins with replacedBy, orphaned notes, no-notes identity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | getEffectiveDefinition: the latest approved note on an item is current, earlier ones are replacedBy it, a note on a removed item is orphaned, and no notes reads as before | `src/workflow/amendments/__tests__/definition-notes.test.ts` |

**integration: src/workflow/__tests__/definition-notes-readers.test.ts: requireApprovedEpic, readPlanUpstream, the design.story and design.epic contexts and the tracker context show the original text with the note**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | requireApprovedEpic and readPlanUpstream return the stored Define with its approved notes; plan sees the Story notes | `src/workflow/__tests__/definition-notes-readers.test.ts` |
| pass | the design.story and design.epic contexts show each note beside the original item text, and notes on removed items apart | `src/workflow/__tests__/definition-notes-readers.test.ts` |
| pass | the tracker context shows the note beside the criterion and the constraint, and lists removed-item notes apart | `src/workflow/__tests__/definition-notes-readers.test.ts` |
| pass | a Define with no notes reads exactly as before in every reader | `src/workflow/__tests__/definition-notes-readers.test.ts` |
| pass | the build implement prompt shows the Story notes beside the original text, and nothing when there are none | `src/workflow/__tests__/definition-notes-readers.test.ts` |
| pass | two notes on a removed item: the earlier is shown as replaced by the later in plan, build, the design contexts and the tracker | `src/workflow/__tests__/definition-notes-readers.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/__tests__/definition-notes-readers.test.ts` | 0 | 8 | 0.8 s |  |
| `src/workflow/amendments/__tests__/definition-notes.test.ts` | 0 | 12 | 0.6 s |  |

## t6

Run at 2026-12-29T12:24:12.285Z on commit `2538b2f7f`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/workflow/__tests__/definition-notes-readers.test.ts: renderDefinePage and each re-render path show the note; no-notes output is unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | renderDefinePage shows each note beside its item with its reason and deciding record, and a Define with no notes renders byte-for-byte as before | `src/workflow/__tests__/definition-notes-readers.test.ts` |
| pass | every DEF page re-render path keeps the notes: extend, tracker link, question resolution, revise and the tracker auto-push relink | `src/workflow/__tests__/definition-notes-readers.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/__tests__/definition-notes-readers.test.ts` | 0 | 8 | 0.9 s |  |

## t7

Run at 2026-12-30T14:52:48.625Z on commit `7292f154b`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: src/daemon/__tests__/workflow-definition-note.test.ts: approving the note through the approve pipeline flags no record, leaves every LLD's staleness unchanged, and commits the re-rendered DEF page with the AMD head**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | approving the note through the approve pipeline flags no record, leaves every LLD's staleness unchanged, and commits the re-rendered DEF page with the AMD head | `src/daemon/__tests__/workflow-definition-note.test.ts` |
| pass | an HLD amendment commits the same files as before; a failed DEF page write leaves the note approved and is reported | `src/daemon/__tests__/workflow-definition-note.test.ts` |

**unit: src/workflow/amendments/__tests__/definition-notes.test.ts: approveAmendment approves a note without driftTargeted or flagging**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | approveAmendment approves a note without driftTargeted or flagging | `src/workflow/amendments/__tests__/definition-notes.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/workflow-definition-note.test.ts` | 0 | 7 | 1 s |  |
| `src/workflow/amendments/__tests__/definition-notes.test.ts` | 0 | 12 | 0.6 s |  |

## t8

Run at 2026-12-30T14:29:39.499Z on commit `5a7aba56d`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: Propose, present and approve a note on a throwaway repository; DEF page and design.story start show it; no LLD flagged; missing-criterion refusal**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S006/evidence/t8-smoke.md section 6 (re-run on throwaway insrc-t8b-s6, commit 5a7aba56d): refusal, proposal, user-approved note, commit 96ac146, no new LLD flag, DEF page, design.story start prompt carrying the ac3 note

**smoke: End EPIC-a9c381c41406d482 as superseded by STORY-e1bfe4a4e63b6e95-s6**

Reported by the builder, not run by the gate: **pass**. Evidence: t8-smoke.md section 7; commit 0537630dc (after ISSUE-e6fe1bd40fa2d434's fix went live)
