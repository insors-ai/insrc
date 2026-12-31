# Proposed consolidation — ISSUE-467db7a3ef5e87a1

Prepared at user request; not yet applied to lifecycle records. Keep the original issue identity and draft status. Withdraw duplicate ISSUE-8642adc9c61331d3 with a reference to this issue.

## title

Support ISSUE and LLD anchors in automatic tracker lifecycle hooks

## reproduction

With GitHub tracking enabled, approve a standalone sized defect ISSUE and synthesize its Story LLD. Observed on 2026-11-21 for ISSUE-175ab0d1d56838a9 and LLD-175ab0d1d56838a9-s1: LLD was written, but the response reported issueReadiness.status=not-ready, kind=rejected, unit=epic, reason='cannot read the Define: Define artifact not found ... DEF-175ab0d1d56838a9.json'. Its diagnostic explicitly recognizes this as an ISSUE-anchored bugfix with no Define/HLD by design. No GitHub issue was created by that tracker step. Expected: recognize the actual ISSUE root and ensure/link the appropriate tracker issue idempotently, without requiring synthetic upstream documents. [c4]

Additional reproduction, 2026-12-20: standalone feature LLD-04c4bdff636fc8b9-s1 uses its LLD as the work-item anchor, with meta.standalone=true and no DEF or ISSUE root by design. Draft readiness reported missing Define. Registered MCP approval succeeded, but tracker-push failed with cannot read parent Define DEF-04c4bdff636fc8b9.json, and document attachment failed because the story was not bound to an issue. The separate non-fast-forward git push failure is not part of this defect. [c20]

## rootCause

The automatic draft-readiness path uses generic unit issue creation. In src/workflow/tracker/unit-issue.ts, ensureUnitIssueDetailed unconditionally reads readDefineArtifact before deriving issue content and hierarchy; the catch returns 'cannot read the Define'. This assumes every root is a Define, which conflicts with the valid standalone bugfix route. src/workflow/draft-issues.ts exposes the readiness dispatcher; src/workflow/bugfix/tracker.ts already supplies ISSUE-specific creation/reuse, so the failure is an integration mismatch between existing paths, not an absent GitHub transport. Full downstream parent/Task behavior needs design before implementation. [c1][c2][c3]

Additional diagnosed path: src/workflow/draft-issues.ts DraftMeta omits standalone and unitsOf always selects Epic plus Story for design.story and plan. src/workflow/tracker-auto.ts pushStory unconditionally reads Define and ensures an Epic; the approval pipeline invokes autoPushStoryOnLld. The missing-Define assumption therefore affects LLD-anchored standalone features as well as ISSUE-anchored bugfixes. Downstream task ownership and binding must be assessed as part of the correction. [c21][c22][c23]

## fixIntent

Make automatic tracker readiness resolve the true work-item anchor and honor ISSUE-anchored bugfix roots, reusing appropriate existing tracker creation/binding behavior. Preserve Define-based Epic/feature flows, parent/Story/Task associations, approval/team gates, tracker-disabled and failure outcomes, and duplicate prevention/retry semantics. Add regressions for ISSUE-only root and sized bugfix LLD/plan paths, ordinary Define roots, existing issue reuse and partial tracker failures. Do not fabricate Define/HLD artifacts or weaken gates to hide the error. This record is logging only; implementation remains separate from the Node runtime work. [c1][c2][c3][c4]

Consolidated scope, authorized 2026-12-20: cover legitimate LLD-anchored standalone features in addition to ISSUE-anchored bugfixes. Draft LLD/PLAN readiness, approval publication, document attachment and downstream task bindings must honor the actual canonical anchor, preserve ordinary DEF-based Epic behavior and reuse existing issue identity/retry machinery. Add regressions for both non-DEF roots, approval and task publication, policy/permission failures, partial failures and duplicate prevention. Reconcile the approved Q&A rollout through supported tools after validation, without altering approved rollout content. Preserve the original issue identity; do not fabricate a Define. The explicit tracker push/sync/post workflow correction ISSUE-5f9d4ab4c90c0b4c (#295) is completed related work, not this automatic-hook correction. ISSUE-8642adc9c61331d3 is duplicate evidence to be withdrawn in favor of this issue. Migration implementation and git divergence remain outside scope. [c20][c21][c22][c23][c24]

