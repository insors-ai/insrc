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
