# s6/t8 live smoke — definition notes on the installed daemon

Date: 2026-12-30. Daemon: `5f9438526` (pid 1225031), restarted after pushing v2. The MCP server was reconnected with `/mcp`.

Throwaway repository `/home/subho/work/tmp/insrc-t8-s6`: a copy of this Epic's committed records (DEF, HLD, AMD-1..3, EXT, EPIC/STORY heads, LLD s1–s6 with their pages), committed as `fixture`. `repo.add` answered `{"ok":true,"conversion":{"schema":"current","conversion":"not-needed"}}`. A per-repo entry `{type:'github', owner:'t8-local-only', repo:'no-remote'}` was added to `~/.insrc/repo-config.json` so the approval check-in runs; the repo has no git remote, so nothing reached GitHub. The user's config was backed up first and restored at cleanup.

## 1. Propose through the MCP tool

`insrc_definition_note({ repo, epicHash: 'e1bfe4a4e63b6e95', target: {kind:'criterion', storyId:'s6', criterionId:'ac3'}, effect: {kind:'replaced', text: 'Given an approved note, when it is approved, then the HLD's hash does not change, no design record is flagged as drifted, and the approval commit carries the re-rendered definition page.'}, reason: 't8 smoke: …', decidingRecord: 'LLD-e1bfe4a4e63b6e95-s6' })`
→ `{"amendmentId":"AMD-e1bfe4a4e63b6e95-4"}` (pending; proposing did not approve).

`insrc_present({documents:['AMD-e1bfe4a4e63b6e95-4']})` → `presented: ["AMD-e1bfe4a4e63b6e95-4"], notPending: []`.

## 2. Approve with the user's yes

The user answered "approved" in chat. `insrc_workflow_approve({artifactPath: '.insrc/artifacts/AMD-e1bfe4a4e63b6e95-4.json'})` →
approved at 2026-12-30T09:09:28.990Z, no `driftFlagged`, no `driftFlagFailures`, no `definitionPageFailure`;
followOn `artifact-commit` ok: `committed: true, pushed: false` ("push failed: fatal: No configured push destination").

## 3. Checks

- AMD lifecycle `approved`; its approval has no `driftTargeted`.
- LLD s1–s5 `completed`, s6 `approved`: none flagged (no `stale` on any).
- DEF page line 177–178:
  `- **ac3:** Given an approved note, when it is applied, …`
  `  - _Definition note:_ Now reads: Given an approved note, when it is approved, … (AMD-e1bfe4a4e63b6e95-4; LLD-e1bfe4a4e63b6e95-s6). Reason: t8 smoke: …`
- Real git commit `30136c5 chore(workflow): design.epic approved — check in artifacts + tracker refs`:
  `.insrc/artifacts/AMD-e1bfe4a4e63b6e95-4.json`, `.insrc/artifacts/AMD-e1bfe4a4e63b6e95-4.log.jsonl`, `docs/epics/…/DEF.md`.
  The Define's json and log were handed to the commit but unchanged by a note approval, so git recorded no change for them.
- After the commit, `git status` showed ` M .gitignore` and `?? .gitattributes`: written by registration (repo.add's existing defaults), not by the approval.

## 4. Cleanup

Unregistered with `repo.remove`, deleted the folder, restored `~/.insrc/repo-config.json` from the backup.

## 5. Missing-criterion refusal (installed daemon `27147e616`, real repository)

`insrc_definition_note({ epicHash: 'e1bfe4a4e63b6e95', target: {kind:'criterion', storyId:'s6', criterionId:'ac99'}, effect: {kind:'retired'}, reason: 't8 smoke: …' })`
→ `{"error":"definition-target-absent","detail":"criterion 'ac99' is not among Story s6's acceptance criteria"}`.
No AMD file was written: the store still holds AMD-e1bfe4a4e63b6e95-1..3 only, and `git status` shows no AMD change.

## 6. design.story start

Not exercised live: the throwaway with the approved note was deleted before this check, and the real repository holds no approved note. The reader path (requireApprovedEpic → getEffectiveDefinition, used by design.story start) is covered by t5's tests in `src/workflow/__tests__/definition-notes-readers.test.ts`.

## 7. End EPIC-a9c381c41406d482

After the ISSUE-e6fe1bd40fa2d434 fix went live (daemon `27147e616`), `insrc_present({documents:['LLD-a9c381c41406d482-s1','EPIC-a9c381c41406d482']})` → LLD `presented` (headDigest `ccf2f09a…`), EPIC in `endable` (`b8920476…`). On the user's "yes, end both", `insrc_workflow_end` superseded both by `STORY-e1bfe4a4e63b6e95-s6` (LLD revision 2, outside write adopted; EPIC revision 1). Committed in `0537630dc`.
