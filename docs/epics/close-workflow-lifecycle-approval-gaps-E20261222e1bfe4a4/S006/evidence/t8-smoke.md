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
