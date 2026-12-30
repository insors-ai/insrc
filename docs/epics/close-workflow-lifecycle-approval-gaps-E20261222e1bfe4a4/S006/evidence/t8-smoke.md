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

## 6. Re-run on a fresh throwaway (after the first t8 validation)

The first validation failed because design.story start was not exercised live and the refusal ran on the real repository. Re-run on the installed daemon `27147e616`:

Throwaway `/home/subho/work/tmp/insrc-t8b-s6`, built the same way (this Epic's committed DEF/HLD/AMD-1..3/EXT/EPIC/STORY/LLD records and pages, committed as `fixture`, the same local-only tracker entry). `repo.add` → `{"ok":true,"conversion":{"schema":"current","conversion":"not-needed"}}`. Before the note: LLD s1 `completed` with the stale flag ISSUE-e6fe1bd40fa2d434's BUILD set; s2–s5 `completed`, s6 `approved`, no flag.

- Refusal on the throwaway: `insrc_definition_note` on criterion `ac99` → `definition-target-absent` "criterion 'ac99' is not among Story s6's acceptance criteria"; the store held AMD-1..3 plus the one proposal below, nothing else.
- Proposal: ac3 reworded (reason "t8 smoke (re-run): …", decidingRecord LLD-e1bfe4a4e63b6e95-s6) → `AMD-e1bfe4a4e63b6e95-4`, pending. `insrc_present` → presented.
- The user answered "approved"; `insrc_workflow_approve` → approved 2026-12-30T14:28:46Z, no `driftFlagged`; followOn `artifact-commit` committed `96ac146` (AMD-4 json, log, DEF.md), push failed (no remote).
- After: LLD flags unchanged (s1 keeps its earlier flag; s2–s6 none). DEF page under ac3: `_Definition note:_ Now reads: Given an approved note, when it is approved, …`.
- design.story start: `insrc_workflow_step({phase:'start', workflow:'design.story', params:{epicHash:'e1bfe4a4e63b6e95', storyId:'s6'}})`, then the plan turn; the `context.assemble` prompt's Story detail carries ac3 with its original given/when/then and `"note": {"status":"replaced","text":"Given an approved note, when it is approved, …","reason":"t8 smoke (re-run): …","amendmentId":"AMD-e1bfe4a4e63b6e95-4","decidingRecord":"LLD-e1bfe4a4e63b6e95-s6"}`. The run was then dropped (no further turn; nothing written to the throwaway).
- Cleanup: unregistered with `repo.remove`, folder deleted, `~/.insrc/repo-config.json` restored from the backup.

The real-repository refusal in section 5 stays as a second observation.

## 7. End EPIC-a9c381c41406d482

After the ISSUE-e6fe1bd40fa2d434 fix went live (daemon `27147e616`), `insrc_present({documents:['LLD-a9c381c41406d482-s1','EPIC-a9c381c41406d482']})` → LLD `presented` (headDigest `ccf2f09a…`), EPIC in `endable` (`b8920476…`). On the user's "yes, end both", `insrc_workflow_end` superseded both by `STORY-e1bfe4a4e63b6e95-s6` (LLD revision 2, outside write adopted; EPIC revision 1). Committed in `0537630dc`.
