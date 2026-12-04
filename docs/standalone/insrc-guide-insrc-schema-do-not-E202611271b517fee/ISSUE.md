<!-- insrc:artifact ISSUE-1b517fee7dfb9f1c -->

# insrc_guide/insrc_schema do not document the HLD amendment mechanism, and the one place they mention it points at a dead CLI command

## Reproduction

Call insrc_schema({tool:'insrc_workflow_step'}): its description says amendments are reviewed with `insrc workflow amend <slug> --list`. That subcommand does not exist -- src/cli/command.ts's runWorkflow switch only implements list/chain/run/review/findings/resolve/approve/reject/ack-stale/sync/deferred (verified via module.profile on src/cli/command.ts, which confirms it exports only CommandCtx and runCommand with 20 entities and no 'amend' handler among them). Separately, call insrc_guide({workflow:'define'}) or insrc_guide({workflow:'design.story'}): each mentions an amendment only in a single aside sentence (define: a pending storyBoundary.addStory HLD amendment; design.epic: so a Story's LLD validates without amending the Epic). insrc_guide has no workflow key dedicated to amendments at all (the full set is triage, brainstorm, define, design.epic, design.story, plan, build, review, code-review, tracker, bugfix), so there is no section documenting the 10 amendment kinds, how one is proposed, or how it is approved.

## Root cause

insrc_workflow_step's registered tool description in src/daemon/guide-sections.ts carries a stale CLI-era reference ('insrc workflow amend <slug> --list') that was never updated when the CLI moved to its current command set; the amendment mechanism itself (src/workflow/amendments/types.ts: 10 kinds across sharedContract.*, storyBoundary.*, nonFunctional.retarget, rollout.*) is proposed only as an emergent side effect of define's scope.assess extend path and design.story's finalize step (src/workflow/orchestrator.ts, the proposeAmendment call sites around line 1387 and line 2383), never via a directly-callable action -- and the canonical steering content src/prompts/steering-block.md, which insrc_guide serves from via <!-- insrc:guide:KEY:start/end --> markers, was never given a dedicated amendment section to explain this, leaving only the two passing asides inside define/design.epic's own sections.

## Fix intent

Correct or remove the dead 'insrc workflow amend <slug> --list' CLI reference from insrc_workflow_step's tool description, and add a dedicated amendment section (or materially expand the existing define/design.story asides) to src/prompts/steering-block.md covering: what an amendment is, the 10 kinds, that a pending one is an emergent step-output side effect of define/design.story rather than a direct call, and that it is approved through the existing insrc_present + insrc_workflow_approve({artifactPath}) gate like any other artifact. Mirror the change into vscode-plugin/assets/steering-block.md if that file is a synced copy of the canonical source.

## Citations

- **[[c1]]** `analyze-bundle` `src/cli/command.ts` — "profile.exports: ["CommandCtx", "runCommand"], entityCount: 20 -- module.profile via insrc_analyze_step confirms command.ts's full surface; no 'amend' handler is among its exports or entities."
- **[[c2]]** `code` `src/cli/command.ts:166-298` — "runWorkflow's switch: case 'list'/'ls', case 'chain', case 'run', case 'review', case 'findings', case 'resolve', case 'approve', case 'reject', case 'ack-stale', case 'sync', case 'deferred' -- no ca"
- **[[c3]]** `code` `src/workflow/amendments/types.ts:43-215` — "export type Amendment = SharedContractFieldAdd | SharedContractFieldRemove | SharedContractRename | SharedContractMethodAdd | StoryBoundaryReassignOwnership | StoryBoundaryAddConsumer | StoryBoundaryA"
- **[[c4]]** `code` `src/workflow/orchestrator.ts:1366-1387` — "amendmentRec.amendment.type = 'storyBoundary.addStory'; proposedBy: { workflow: 'define', stepId: 'scope.assess' }; await proposeAmendment(intent.repoPath, amendmentRec); -- define's extend path propo"
- **[[c5]]** `code` `src/workflow/orchestrator.ts:2344-2384` — "const proposals = collectAmendmentProposals(stepOutputs); ... proposedBy: { workflow: 'design.story', stepId: p.stepId }; await proposeAmendment(intent.repoPath, record); -- design.story's finalize co"
- **[[c6]]** `code` `src/prompts/steering-block.md:205-405` — "<!-- insrc:guide:triage:start -->...<!-- insrc:guide:bugfix:end --> -- the full set of guide markers present (triage, brainstorm, define, design.epic, design.story, plan, build, review, code-review, t"
