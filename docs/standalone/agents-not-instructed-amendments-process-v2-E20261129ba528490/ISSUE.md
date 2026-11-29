<!-- insrc:artifact ISSUE-ba5284905845641e -->

# Agents are not instructed on the amendments process on v2 (insrc_guide lacks the amendment section; dead "insrc workflow amend" CLI still referenced) — fix post installer-merge

## Reproduction

On branch v2: call insrc_guide with no workflow — the returned validWorkflows list (triage, brainstorm, define, design.epic, design.story, plan, build, review, code-review, tracker, bugfix) has no amendment entry, and src/prompts/steering-block.md mentions amendments only in passing (lines ~270-287). The insrc_workflow_step tool description, docs/workflow.md (~333-342) and src/workflow/chain.ts nextStep() (~341,356,372,393) still tell agents to run the invented CLI "insrc workflow amend|approve|sync ...", which does not exist (src/cli/command.ts runWorkflow has no amend/approve-path dispatch). Consequence: a host agent cannot learn the 11 amendment kinds or the propose/approve mechanism from insrc_guide/insrc_schema and is pointed at a dead command instead.

## Root cause

The fix for this exact gap was made on the origin/installer branch (commits be8771128 "remove dead insrc workflow amend CLI reference; add amendment guide section" and bf8f82b9e "correct the amendment guide section kind count and proposal shape", story 1b517fee7dfb9f1c/s1 — the logged ISSUE cited in GH #318) but installer has not been merged into v2, so v2 HEAD carries neither the insrc:guide:amendment steering section nor the corrected MCP tool description. Separately, chain.ts nextStep() and docs/workflow.md on v2 still document the invented CLI (GH #318).

## Fix intent

POST-MERGE (after origin/installer merges into v2): port commits be8771128 + bf8f82b9e (steering-block amendment guide section + MCP tool-description pointer to insrc_guide({workflow:'amendment'}) + guide-section tests). Then repair the v2 residual tracked as GH #318: chain.ts nextStep() review-amendment/approve/tracker cases must return real insrc_workflow_approve / insrc_workflow_step call shapes (threading real AMD ids from listAmendments), and docs/workflow.md must drop every invented --list/--show/--approve/--reject flag. Acceptance: insrc_guide lists amendment and returns the section; no "insrc workflow amend" string remains in src/mcp/server.ts, chain.ts, or docs/workflow.md; guide-section tests green.

## Citations

- **[[c1]]** `code` `src/prompts/steering-block.md`
- **[[c2]]** `code` `src/workflow/chain.ts`
- **[[c3]]** `code` `src/mcp/server.ts`
- **[[c4]]** `doc` `docs/workflow.md`
- **[[c5]]** `commit` `be8771128 (origin/installer)`
- **[[c6]]** `commit` `bf8f82b9e (origin/installer)`
- **[[c7]]** `issue` `GH #318 / ISSUE-1b517fee7dfb9f1c`
