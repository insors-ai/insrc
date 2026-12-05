<!-- insrc:artifact ISSUE-c7db4ef8b4f270bb -->

# Check in every approved artifact's files and attached companions before attaching

## Reproduction

Observed on 2026-12-02 on the foundation epic 5324e04f06fc2842. (1) Approve a design.epic HLD whose companion diagram (er-model.html) was changed since its last commit. The check-in commit lists the HLD and Define .json and .md and the change logs of the HLD head and the epic head, then the attach step runs and fails on the diagram with 'has uncommitted changes: commit the file first', so the diagram is not linked on the epic issue; the Define's own change log (DEF-<hash>.log.jsonl) stays modified in the working tree. (2) Approve a Define, or an extend record (EXT-<hash>-s9) with its document S009/EXT.md: the approval returns no check-in or attach at all, and the extend record, its log, its document, the STORY records and many BUILD records stay untracked in git. Expected: every approved artifact's own files, its change log and the companion documents that the attach step links are committed together before the attach, and define, extend, issue and build approvals are checked in like design ones.

## Root cause

src/daemon/approve-pipeline.ts decides what to check in by a fixed per-workflow list and gates the whole follow-on by workflow. commitApprovedArtifacts builds its file set by workflow: for design.epic it adds the HLD and Define .json and .md, then the head files (json, log, feedback) of the approved artifact and of the unit head, so the Define's own change log and any companion file the HLD points to are never in the set. attachApprovedDocuments runs after the commit and links the HLD's companions by permalink, which requires them to be committed; a companion that changed since its last commit makes the attach fail. approvePipelineFollowOn skips every approved artifact whose workflow is not in DESIGN_WORKFLOWS (design.epic, design.story, plan), so approvals of define, extend, issue and build artifacts never reach commitApprovedArtifacts, and their records and documents are left untracked. Grounded by direct reads of the file; the analyzer was not run.

## Fix intent

Make the check-in follow the approved artifact instead of a fixed list: commit the artifact's own files, its change log and feedback lines, the Define and its log where the workflow adds it, and every companion document the attach step will link, in the check-in commit before the attach step runs, so no attach fails for an uncommitted companion. Extend the follow-on so approvals of define, extend, issue and build artifacts are checked in the same way, with their documents and folders, without triggering tracker publication they do not need. The design (which files each approval kind owns, how companions are discovered, and which approvals get the check-in without a publish step) is for the Story's LLD.

## Citations

- **[[c1]]** `code` `src/daemon/approve-pipeline.ts:45` — "export async function commitApprovedArtifacts(approval: ApprovalResult): Promise<CommitArtifactsResult | undefined> {"
- **[[c2]]** `code` `src/daemon/approve-pipeline.ts:66` — "if (approval.workflow === 'design.epic') { add(hldArtifactPaths(repoPath, epicHash, anchor, kind, epicSlug)); add(defineArtifactPaths(repoPath, epicHash, anchor, kind, epicSlug)); }"
- **[[c3]]** `code` `src/daemon/approve-pipeline.ts:92` — "export async function attachApprovedDocuments(approval: ApprovalResult, commit: CommitArtifactsResult | undefined): Promise<{ attach: AttachUnitResult | { skipped: string }; commit?: CommitArtifactsRe"
- **[[c4]]** `code` `src/daemon/approve-pipeline.ts:114` — "const DESIGN_WORKFLOWS = new Set(['design.epic', 'design.story', 'plan']);"
- **[[c5]]** `code` `src/daemon/approve-pipeline.ts:136` — "if (!DESIGN_WORKFLOWS.has(result.workflow)) continue;"
