# s3/t8 — live smoke check (2026-12-28)

Daemon: installed source at `c84092f21` (pid 15695), restarted after pushing `v2`; MCP server reconnected with `/mcp`.

Throwaway repo: `/home/subho/work/tmp/insrc-t8-s3`, a git repo holding a copy of this Epic's records
(`*e1bfe4a4e63b6e95*`, its `docs/epics/` folder and the schema-2 marker). Registered with `repo.add`. Before the check:
LLD-s1 and LLD-s2 `completed`, LLD-s3 `approved`, none flagged. Two amendments were proposed there with the amendment
store (fixture setup, proposer `s4`, which neither owns nor uses sc3 or sc4):

- AMD-e1bfe4a4e63b6e95-4: `sharedContract.fieldAdd` sc3 `overrideNote?: string` (sc3 is owned by s2, used by nobody)
- AMD-e1bfe4a4e63b6e95-5: `sharedContract.fieldAdd` sc4 `driftNote?: string` (sc4 is owned by s3, used by nobody)

## smoke: an approved amendment flags only the LLD it alters — PASS

Both amendments presented with `insrc_present` (`presented`), then approved with `insrc_workflow_approve` on the user's yes.

| Amendment | `driftFlagged` | LLD-s1 | LLD-s2 | LLD-s3 |
|---|---|---|---|---|
| AMD-4 (sc3) | `[LLD-…-s2]` | not flagged | flagged | not flagged |
| AMD-5 (sc4) | `[LLD-…-s3]` | not flagged | (from AMD-4) | flagged |

Each flag: `lifecycle.stale = { upstream: { entityId: AMD-…, type: AMD, relation: amended-by }, upstreamRevision: 1, since }`.
Both amendments carry `driftTargeted: true`. No `driftFlagFailures`.

## smoke: insrc_present reports the flags — PASS

`insrc_present([LLD-s2, LLD-s3])`: `drift` map for both names (cause AMD-4 / AMD-5, kind `amendment`, revision 1);
LLD-s3 (approved) in `revisable` with `revisionDigests`; LLD-s2 (completed) in `acknowledgeable` with `driftDigests`.

## smoke: the acknowledgement clears the flag with the reason recorded — PASS

On the user's yes, `insrc_workflow_ack_drift(LLD-s2, driftDigests entry, reason)` returned
`resolution: acknowledged`, the reason, the cleared cause (AMD-4) and `status: completed`.
Head after: status `completed`, revision 1 (content unchanged), `lifecycle.stale` absent. Change log: `operation: ack-stale`,
`outcome: { result: acknowledged, summary: "t8 smoke: the sc3 overrideNote field does not change s2's design" }`.

## smoke: a revision clears another flag with resolution 'updated' — PASS

On the user's yes, LLD-s3 was revised (one change: `driftNote?: string | undefined;` added to the sc4 `DriftFlag` sketch
in `hldContextSlice.ownedContracts`), bound to its `revisionDigests` entry. The 33 KB body was passed through the
`insrc_workflow_revise` handler (`handleInsrcWorkflowRevise` in `src/mcp/server.ts`) from a script reading the body from a
file, rather than typed into the tool call. Result: `status: draft`, `revision: 2`. Head after: `lifecycle.stale`
absent. Change log: `operation: update`, `status: approved -> draft`, `outcome.data.driftResolution = { resolution:
updated, cleared: { upstream: AMD-5 … } }`. The LLD page was re-rendered at the same time.

## cleanup — PASS

The throwaway repo was unregistered with `repo.remove` and its folder deleted.

## Appendix: raw records captured during the run

Baseline, read from the throwaway heads before the amendments were approved (status, `lifecycle.stale`):

```
LLD-s1 completed not flagged
LLD-s2 completed not flagged
LLD-s3 approved  not flagged
```

`insrc_present([AMD-…-4, AMD-…-5])` (repo /home/subho/work/tmp/insrc-t8-s3):

```json
{"presented":["AMD-e1bfe4a4e63b6e95-4","AMD-e1bfe4a4e63b6e95-5"],"notPending":[],"headDigests":{"AMD-e1bfe4a4e63b6e95-4":"3971c25f…","AMD-e1bfe4a4e63b6e95-5":"636f018d…"}}
```

The user's in-chat reply to the approval question naming both amendments: "approved".

`insrc_workflow_approve` responses:

```json
{"approved":[{"path":".../AMD-e1bfe4a4e63b6e95-4.json","result":{"workflow":"design.epic","approvedAt":"2026-12-28T13:33:28.642Z","driftFlagged":["LLD-e1bfe4a4e63b6e95-s2"]}}],"skipped":[],"codeReview":[]}
{"approved":[{"path":".../AMD-e1bfe4a4e63b6e95-5.json","result":{"workflow":"design.epic","approvedAt":"2026-12-28T13:33:30.371Z","driftFlagged":["LLD-e1bfe4a4e63b6e95-s3"]}}],"skipped":[],"codeReview":[]}
```

Heads read right after both approvals (status, `lifecycle.stale`):

```
LLD-s1 completed null
LLD-s2 completed {"upstream":{"entityId":"AMD-e1bfe4a4e63b6e95-4","type":"AMD","relation":"amended-by"},"upstreamRevision":1,"since":"2026-12-28T13:33:28.650Z"}
LLD-s3 approved  {"upstream":{"entityId":"AMD-e1bfe4a4e63b6e95-5","type":"AMD","relation":"amended-by"},"upstreamRevision":1,"since":"2026-12-28T13:33:30.375Z"}
AMD-4 "driftTargeted": true
AMD-5 "driftTargeted": true
```

`insrc_present([LLD-…-s2, LLD-…-s3])` (excerpt; LLD-s3's full revisionContent omitted):

```json
{"presented":[],"notPending":[],"revisable":["LLD-e1bfe4a4e63b6e95-s3"],"revisionDigests":{"LLD-e1bfe4a4e63b6e95-s3":"e5492ab98a98cbcf40bce5b3110b7c66ce1bc82dec1eded1c376ca0f22432514"},
 "acknowledgeable":["LLD-e1bfe4a4e63b6e95-s2"],"driftDigests":{"LLD-e1bfe4a4e63b6e95-s2":"99fc7e73e911902cb4a409ba8a7e246e46392962a68ffe7bb53f0ceb691a7b91"},
 "drift":{"LLD-e1bfe4a4e63b6e95-s2":{"causedBy":{"artifactId":"AMD-e1bfe4a4e63b6e95-4","kind":"amendment","revision":1},"since":"2026-12-28T13:33:28.650Z"},
          "LLD-e1bfe4a4e63b6e95-s3":{"causedBy":{"artifactId":"AMD-e1bfe4a4e63b6e95-5","kind":"amendment","revision":1},"since":"2026-12-28T13:33:30.375Z"}}}
```

The user's in-chat reply to the question naming both actions: "yes, acknowledge s2 and revise s3".

`insrc_workflow_ack_drift(LLD-…-s2, expectedHeadHash 99fc7e73…)` response:

```json
{"flaggedArtifactId":"LLD-e1bfe4a4e63b6e95-s2","resolution":"acknowledged","reason":"t8 smoke: the sc3 overrideNote field does not change s2's design","resolvedAt":"2026-12-28T13:35:16.430Z","cleared":{"upstream":{"entityId":"AMD-e1bfe4a4e63b6e95-4","type":"AMD","relation":"amended-by"},"upstreamRevision":1,"since":"2026-12-28T13:33:28.650Z"},"status":"completed"}
```

`handleInsrcWorkflowRevise(LLD-…-s3, expectedHeadHash e5492ab9…)` response:

```json
{"artifactId":"LLD-e1bfe4a4e63b6e95-s3","status":"draft","revision":2,"headHash":"f764970bfb01a481215ea58bc75502738eabd93e391aff67d06ed000ff92f25d"}
```

Heads and last change-log entries read after both actions:

```
LLD-s2 completed rev 1 stale null
LLD-s3 draft     rev 2 stale null
LLD-s2 log: {"operation":"ack-stale","revision":{"number":1,"contentHash":"519869e2…"},"outcome":{"result":"acknowledged","summary":"t8 smoke: the sc3 overrideNote field does not change s2's design"}}
LLD-s3 log: {"operation":"update","revision":{"number":2,"contentHash":"901297bf…"},"status":{"from":"approved","to":"draft"},"outcome":{"result":"revised","summary":"t8 smoke: bring the sc4 sketch up to date with AMD-e1bfe4a4e63b6e95-5","data":{"driftResolution":{"flaggedArtifactId":"LLD-e1bfe4a4e63b6e95-s3","resolution":"updated","resolvedAt":"2026-12-28T13:35:37.644Z","cleared":{"upstream":{"entityId":"AMD-e1bfe4a4e63b6e95-5","type":"AMD","relation":"amended-by"}, …}}}}}
```

Cleanup: `repo.remove` for /home/subho/work/tmp/insrc-t8-s3 returned `{"ok":true}`; `ls /home/subho/work/tmp` then
reported "No such file or directory". `repo.list` afterwards:

```json
["/home/subho/work/dev/insors/insors-extraction","/home/subho/work/dev/insors/console","/home/subho/work/dev/insors/odr-ui","/home/subho/work/dev/insors/insrc","/home/subho/work/dev/insors/insrc/.insrc/tmp/worktrees/wsl-s1"]
```
