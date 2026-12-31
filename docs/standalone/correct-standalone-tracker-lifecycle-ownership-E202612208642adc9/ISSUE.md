<!-- insrc:artifact ISSUE-8642adc9c61331d3 -->

# Correct standalone tracker lifecycle ownership

## Reproduction

Generate a standalone feature LLD with meta.standalone=true and no Epic Define, with GitHub tracking enabled. Rollout LLD-04c4bdff636fc8b9-s1 is the observed case. Draft readiness reports an Epic not-ready because DEF-04c4bdff636fc8b9.json is absent. Approve the LLD through the registered MCP tool: approval succeeds, but tracker-push fails 'cannot read parent Define', and document attachment fails because the story is not bound to an issue. Expected: standalone story readiness and publication use the standalone work item's legitimate owner without inventing a parent Epic. The separate non-fast-forward git push failure is outside this defect.

## Root cause

src/workflow/draft-issues.ts defines DraftMeta without standalone and unitsOf unconditionally chooses Epic plus Story for design.story and plan. src/workflow/tracker-auto.ts autoPushStoryOnLld delegates to pushStory, which unconditionally reads a Define and ensures an Epic before the story. The production approval pipeline invokes this hook; standalone metadata therefore cannot prevent the missing-parent lookup. Existing ensureUnitIssueDetailed provides shared issue identity/binding and retry machinery; deeper ownership and downstream task paths need assessment in the fix design.

## Fix intent

Make standalone draft readiness and approval publication honor the canonical standalone owner and storage anchor, retain existing Epic behavior, ensure correct issue/document/task bindings without a fabricated Define, and retain fail-closed policy/permission behavior and retry idempotency. Add standalone-without-Define regressions for draft LLD/PLAN, approval and downstream task publication plus Epic regression coverage. After the fix is validated, reconcile the already-approved rollout story through supported workflow tools without changing its approved content. No migration implementation, git history rewriting or changes to human approval gates are included.

## Citations

- **[[c1]]** `code` `src/workflow/draft-issues.ts`
- **[[c2]]** `code` `src/workflow/tracker-auto.ts`
- **[[c3]]** `code` `src/workflow/tracker/unit-issue.ts`
- **[[c4]]** `code` `src/daemon/approve-pipeline.ts`
- **[[c5]]** `prior-artifact` `.insrc/artifacts/LLD-04c4bdff636fc8b9-s1.json`
- **[[c6]]** `stakeholder` `Observed registered insrc_workflow_approve result on 2026-12-20: approved LLD; tracker-push failed missing parent Define; document-attach failed unbound story.`
