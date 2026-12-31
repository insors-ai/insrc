<!-- insrc:artifact ISSUE-467db7a3ef5e87a1 -->

# Support ISSUE and LLD anchors in automatic tracker lifecycle hooks

## Reproduction

With GitHub tracking enabled, approve a standalone sized defect ISSUE and synthesize its Story LLD. Observed on 2026-11-21 for ISSUE-175ab0d1d56838a9 and LLD-175ab0d1d56838a9-s1: LLD was written, but the response reported issueReadiness.status=not-ready, kind=rejected, unit=epic, reason='cannot read the Define: Define artifact not found ... DEF-175ab0d1d56838a9.json'. Its diagnostic explicitly recognizes this as an ISSUE-anchored bugfix with no Define/HLD by design. No GitHub issue was created by that tracker step. Expected: recognize the actual ISSUE root and ensure/link the appropriate tracker issue idempotently, without requiring synthetic upstream documents. [c4]

Additional reproduction, 2026-12-20: standalone feature LLD-04c4bdff636fc8b9-s1 uses its LLD as the work-item anchor, with meta.standalone=true and no DEF or ISSUE root by design. Draft readiness reported missing Define. Registered MCP approval succeeded, but tracker-push failed with cannot read parent Define DEF-04c4bdff636fc8b9.json, and document attachment failed because the story was not bound to an issue. The separate non-fast-forward git push failure is not part of this defect. [c20]

## Root cause

The automatic draft-readiness path uses generic unit issue creation. In src/workflow/tracker/unit-issue.ts, ensureUnitIssueDetailed unconditionally reads readDefineArtifact before deriving issue content and hierarchy; the catch returns 'cannot read the Define'. This assumes every root is a Define, which conflicts with the valid standalone bugfix route. src/workflow/draft-issues.ts exposes the readiness dispatcher; src/workflow/bugfix/tracker.ts already supplies ISSUE-specific creation/reuse, so the failure is an integration mismatch between existing paths, not an absent GitHub transport. Full downstream parent/Task behavior needs design before implementation. [c1][c2][c3]

Additional diagnosed path: src/workflow/draft-issues.ts DraftMeta omits standalone and unitsOf always selects Epic plus Story for design.story and plan. src/workflow/tracker-auto.ts pushStory unconditionally reads Define and ensures an Epic; the approval pipeline invokes autoPushStoryOnLld. The missing-Define assumption therefore affects LLD-anchored standalone features as well as ISSUE-anchored bugfixes. Downstream task ownership and binding must be assessed as part of the correction. [c21][c22][c23]

## Fix intent

Make automatic tracker readiness resolve the true work-item anchor and honor ISSUE-anchored bugfix roots, reusing appropriate existing tracker creation/binding behavior. Preserve Define-based Epic/feature flows, parent/Story/Task associations, approval/team gates, tracker-disabled and failure outcomes, and duplicate prevention/retry semantics. Add regressions for ISSUE-only root and sized bugfix LLD/plan paths, ordinary Define roots, existing issue reuse and partial tracker failures. Do not fabricate Define/HLD artifacts or weaken gates to hide the error. This record is logging only; implementation remains separate from the Node runtime work. [c1][c2][c3][c4]

Consolidated scope, authorized 2026-12-20: cover legitimate LLD-anchored standalone features in addition to ISSUE-anchored bugfixes. Draft LLD/PLAN readiness, approval publication, document attachment and downstream task bindings must honor the actual canonical anchor, preserve ordinary DEF-based Epic behavior and reuse existing issue identity/retry machinery. Add regressions for both non-DEF roots, approval and task publication, policy/permission failures, partial failures and duplicate prevention. Reconcile the approved Q&A rollout through supported tools after validation, without altering approved rollout content. Preserve the original issue identity; do not fabricate a Define. The explicit tracker push/sync/post workflow correction ISSUE-5f9d4ab4c90c0b4c (#295) is completed related work, not this automatic-hook correction. ISSUE-8642adc9c61331d3 is duplicate evidence to be withdrawn in favor of this issue. Migration implementation and git divergence remain outside scope. [c20][c21][c22][c23][c24]

## Citations

- **[[c1]]** `code` `src/workflow/tracker/unit-issue.ts`
- **[[c2]]** `code` `src/workflow/draft-issues.ts`
- **[[c3]]** `code` `src/workflow/bugfix/tracker.ts`
- **[[c4]]** `prior-artifact` `docs/standalone/use-daemon-owned-node-runtime-predictable-E20261120175ab0d1/S001/LLD.md`
- **[[c5]]** `stakeholder` `User request 2026-11-21: log tracker Define-root failure as a separate issue before approving the Node runtime LLD.`
- **[[c20]]** `prior-artifact` `.insrc/artifacts/LLD-04c4bdff636fc8b9-s1.json`
- **[[c21]]** `code` `src/workflow/draft-issues.ts`
- **[[c22]]** `code` `src/workflow/tracker-auto.ts`
- **[[c23]]** `code` `src/daemon/approve-pipeline.ts`
- **[[c24]]** `prior-artifact` `.insrc/artifacts/ISSUE-5f9d4ab4c90c0b4c.json`
