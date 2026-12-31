<!-- insrc:artifact EXT-e1bfe4a4e63b6e95-s6 -->

# Extend: close-workflow-lifecycle-approval-gaps — Note a changed or retired definition constraint or criterion

> **Extends Epic `close-workflow-lifecycle-approval-gaps`** — this builds on existing docs + code; no new Epic was created.

**Scope:** M   ·   **New Story:** `s6`

Extends Epic `close-workflow-lifecycle-approval-gaps` (e1bfe4a4e63b6e95) with a Story that takes over EPIC-a9c381c41406d482: typed definition notes through the amendment lifecycle, building on src/workflow/amendments/*.

## Added Story

### s6: Note a changed or retired definition constraint or criterion

**User value:** When an approved Epic definition's constraint or acceptance criterion goes out of date, a person can approve a typed note that rewords or retires it with a reason, and every stage that reads the definition shows the original text with the note beside it, without reopening the definition or disturbing approved designs.

**Acceptance criteria:**
- **ac1:** Given an approved Epic definition with a constraint or acceptance criterion that no longer holds, when a session proposes a note that rewords or retires it with a reason, then the note is recorded as a pending amendment, presented through insrc_present, and takes effect only after a person approves it through insrc_workflow_approve.
- **ac2:** Given an approved note on a definition item, when design.story, design.epic, plan, build, the tracker or the definition page reads that item, then it shows the original text with the note's new wording or retirement and its reason beside it.
- **ac3:** Given an approved note, when it is applied, then the HLD's hash does not change and no design record is marked stale because of it.
- **ac4:** Given a proposed note naming a constraint or criterion that does not exist in the definition, when it is proposed, then it is refused with a reason naming the missing target and nothing is written.
- **ac5:** Given this Story's BUILD approved, when the records are reviewed, then EPIC-a9c381c41406d482 can be ended as superseded by this Story through insrc_workflow_end.

## Building on

- `prior-artifact` .insrc/artifacts/EPIC-a9c381c41406d482.json — draft Epic for definition amendments
- `prior-artifact` .insrc/artifacts/LLD-a9c381c41406d482-s1.json — This Story adds a typed note, the definition.supersede amendment, that says a constraint or criterion is now worded differently or is retired, with the reason.
- `code` src/workflow/amendments/types.ts:118 — readonly type:      'storyBoundary.addStory';
- `prior-artifact` .insrc/artifacts/DEF-e1bfe4a4e63b6e95.json — s2: an approved document whose content needs to change can be revised through a supported path

## Next

Proposed HLD amendment `AMD-e1bfe4a4e63b6e95-2` (pending approval — it adds the new Story's boundary).

Approve the HLD amendment (`AMD-e1bfe4a4e63b6e95-2`) and the updated Epic, then run `design.story` for the new Story `s6` to produce its LLD.

```
insrc_workflow_step phase=start workflow=design.story params={"epicHash":"e1bfe4a4e63b6e95","storyId":"s6"}
```
