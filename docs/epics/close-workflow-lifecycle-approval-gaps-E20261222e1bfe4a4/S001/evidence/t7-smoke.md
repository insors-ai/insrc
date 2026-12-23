# t7 smoke evidence (2026-12-23)

Run through the live MCP tools against the installed daemon at `6d974b97d` (restarted 10:56 IST after
fs.inotify.max_user_watches was raised; see ISSUE-8839c82c6acf437e for why earlier starts died).

## Temp-repo ISSUE approved with defer, then resumed

- Throwaway repo `/tmp/insrc-t7-smoke-EBKKlY`, registered with `repo.add`, converted with `repo.convert` apply,
  ISSUE-c892d05112f419bc written through the `issue` workflow. The user said yes in chat to approve it with defer and resume it.
- `insrc_present` reported it `presented`.
- `insrc_workflow_approve` with `defer: "t7 smoke check: approve without starting the bugfix chain"`: `approved` holds it,
  `followOn` is `[{ kind: "bugfix-deferred", ok: true, note: <the reason> }]`, and no nextCall.
- `workflow.pending` afterwards lists it with `"deferred": true` and its `headHash`
  `a4ebf464cac57a35b78deb1deda6b823a4b4af5e2fef4e7c6a49d0c7cb276425`.
- `insrc_workflow_resume` with that digest: `{ artifactId, revision: 1, followOn: { kind: "bugfix-advance", ok: true },
  nextCall: { tool: "insrc_build_step", params: { phase: "implement", target: "(standalone-bugfix)", ... } } }`.
- A second `insrc_workflow_resume` with the same digest: `{ error: "not-deferred", currentStatus: "approved" }`.
- Defect found and fixed in this Task: a bare artifact id as `artifactPath` was refused by the live daemon
  (`Expected a .md, .html, or .json path, got '/tmp/insrc-t7-smoke-EBKKlY/ISSUE-c892d05112f419bc'`): the repo gate treats
  `artifactPath` as a path inside the repo. The MCP tools now send a bare id as `<repo>/.insrc/artifacts/<id>.json`.
  The live runs above used the `.json` path.
- The throwaway repo was unregistered with `repo.remove` and deleted afterwards.

## Four ISSUE records

The user was shown all four with `insrc_present` (all `presented`) and in chat said
"yes, approve the throwaway with defer, end B, C, D", naming B = ISSUE-eec7696bfe221265, C = ISSUE-9bf89afcc1bf58b1 and
D = ISSUE-7fa297efd4bd1c59. ISSUE-467db7a3ef5e87a1 stays open on the user's decision: another session's records still treat
it as a live defect. Each end passed the record's `headDigests` entry as `expectedHeadHash`. Read back from disk:

- ISSUE-eec7696bfe221265: status `superseded`; supersedes ['ISSUE-516707441b5dc636']; last log entry `supersede` draft -> superseded at 2026-12-23T05:44:16.164Z, summary: "Superseded by ISSUE-516707441b5dc636, which redid this issue for every provider and shipped (BUILD approved, b0d07ddd8)."
- ISSUE-9bf89afcc1bf58b1: status `withdrawn`; supersedes none; last log entry `withdraw` draft -> withdrawn at 2026-12-23T05:44:16.180Z, summary: "Fixed by ISSUE-b97752e9: approving a BUILD no longer replaces the Story's change log with uncommitted files (BUILD-516707441b5dc636-s1 kept all 16 entries through approval with a dirty tree on 2026-12-12)."
- ISSUE-7fa297efd4bd1c59: status `withdrawn`; supersedes none; last log entry `withdraw` draft -> withdrawn at 2026-12-23T05:44:16.192Z, summary: "Fixed by commit 139836a1d (2026-10-31): the review pane shows every document a chat turn presents, not only the last."
