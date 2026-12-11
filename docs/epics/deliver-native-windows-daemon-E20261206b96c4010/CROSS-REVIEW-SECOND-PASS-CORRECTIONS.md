# WSL second-pass corrections and closure check

2026-12-06. Source baseline: `b255b46b3c18b8c091c609661a90114b84b10172`.

The three findings in [the second review](CROSS-REVIEW-SECOND-PASS.md) are addressed at the design level. The affected drafts were regenerated through `design.story`: **S2 r4, S5 r5 and S8 r3**. Approved DEF r2/HLD r4 and the other five LLDs are unchanged. No implementation, native qualification or approval was performed. This is an author closure check, not independent signoff or an automated review result.

## R2-01 — truthful cleanup reconciliation

[S8](S008/LLD.md) now expressly allows delivery publication with `requires-governed-revision` when the delivery evidence and current BUILD approvals otherwise qualify. Its error response no longer withholds delivery merely because legacy cleanup requirements remain unrevised. A false `revised-and-approved` claim refuses that claim; the operator may explicitly submit an honest pending-revision handoff. Both values retain `destructiveCleanupQualified:false`.

Traced the main flow, error response, edge case, proving fixtures and sequence together. Complete delivery plus unrevised cleanup yields a published prerequisite and blocked T7. Invalid approved-reconciliation references cannot become approved through fallback or publication. The old cleanup artifacts are not modified by this correction.

## R2-02 — exact operation/source/recovery join

[S5](S005/LLD.md) specifies private cardinalities, durable ordering and installation → source → short-ledger lock order for original operation A, source-generated transaction Q and explicit recovery operation B. The selected integration is in-process composition with the existing `LinuxSourceTransaction.update(..., admitted)` seam and proposed optional hook forwarding through `lifecycle()`. No source journal V1 or shared/public signature changes are required. The new private side ledger records the exact step→Q association before preparation/effects.

Recovery B captures the sole unresolved A once and records its own `recoveryOf` association. A's caller semantic digest excludes the internally derived recovery target, which is separately hashed as an execution decision. A finalized result stays immutable; inspection does not substitute B or a newer source outcome. Live/unknown controller ownership cannot be stolen.

[S2](S002/LLD.md) explicitly distinguishes native persistent COMMIT from source terminal state and `settled()` returning after child closure. Its sequence now labels the success and closed-candidate branches conditionally. S5's diagram returns inspection before a separate recovery request and separate B response.

The following is a manual trace of the specified outcomes, **not executed fault tests**:

| Durable facts after interruption | Original A / recovery B | Selected state and next action |
| --- | --- | --- |
| A reserved; no Q; exact controller closed and source baseline unchanged | A refused/not-executed; B reconciled | No source effects; explicit new operation allowed |
| Q reserved before join; unique captured controller/baseline and no-effects reservation proved | Attach exact recovery association, roll back Q; A refused; B reconciled | An older same-command outcome is insufficient; ambiguous identity remains fenced |
| Q rolled back | A refused; B reconciled only after closure and any restored running COMMIT proof | Preserve restored selection/intent; otherwise recovery-required |
| Q committed; intended stopped; old scopes closed | A succeeded-stopped; B reconciled | No daemon spawn |
| Q committed; live exact native COMMITTED owner; side acknowledgement lost | A succeeded-running; B reconciled | Rejoin the same owner/acknowledgement; zero duplicate spawn |
| Q committed; creator death closed the uncommitted candidate | A and B recovery-required | Preserve selected candidate and intended running; observed stopped only after full closure proof. Retire physical owner fence only after all scopes/source consistency are proved, retain history/pins, and require a new explicit start C under current trust/grant |
| Any owner/closure/intent proof uncertain | Recovery-required; unknown intent omitted | Retain fence; refuse C and automatic replay |
| B retried after a later operation | Return exact historical B associated with A/Q | Never retarget B or rewrite A; inspect later operations separately |

Routine update cannot convert intended-running/observed-stopped divergence into a silently stopped intent. The corresponding managed-lane terminal/COMMIT window follows the same outcomes. These expectations are included in the proposed proving fixtures, including callback fsync failures and recovery admission.

## R2-03 — publication and approval snapshot fixed point

[S8](S008/LLD.md) defines a new S8-specific coordinator in the artifact-owning daemon. A standalone script's local store queues or delivery-id lock are expressly insufficient. The coordinator holds a canonical sorted cohort of non-aggregate eligibility records, re-reads head/log integrity, exact approvals and reference closure, and only then acquires delivery-id journal exclusion. Membership drift releases all locks before bounded rediscovery. It performs no lifecycle write, pending-write repair, approval or roll-up while holding the cohort.

The existing lifecycle code holds aggregate units while cascading to members. S8 therefore excludes STORY/EPIC aggregate locks and defines eligibility from the guarded record closure. Canonical daemon ownership and worker queue coverage are required; the coordinator is proposed work within S8, not an existing universal transaction or approval hook.

Receipt publication has fixed point **Tpub** while the cohort is held: index/handoff, receipt and authoritative published journal are flushed and read back. A partial receipt file does not count as published. Uncertain crash recovery reacquires the guard and revalidates before claiming publication. A published receipt is immutable historical evidence about Tpub. Same-id retry returns that history, not new permission. The independent release owner must commit a protected, exact authorization at a separately guarded **Tauth** before issuing activation. Uncommitted validation, signer timeout or snapshot mismatch cannot authorize production. Keys remain with the release owner.

Manual schedule checks against the specified protocol:

| Concurrent event | Required result |
| --- | --- |
| Revision/rejection commits before cohort acquisition, including between discovery reads | Guarded current comparison rejects the stale snapshot even when executable bytes are unchanged |
| Revision/rejection requested after last guarded read or before receipt durability | Canonical writer queue waits until after Tpub; receipt's point-in-time claim holds |
| Different/same delivery finalizers overlap | Same sorted cohort-before-delivery ordering serializes shared inputs; no aggregate lock inversion |
| Dependency closure changes during discovery | Release cohort; rediscover and retry within bounds; no lockset extension under held locks |
| Receipt rename survives but published journal flush/readback is uncertain | Status remains recovery; restart must revalidate before declaring publication |
| Revision/rejection after Tpub but before new Tauth | Historical inspect/retry returns identical receipt; new activation refuses mismatched current approval cohort |
| Revision requested during protected Tauth commit | Waits until authorization commit; a mere validation response or incomplete signer handshake is insufficient |
| Ordinary later development after committed authorization | Retains historical evidence/authorization; explicit authenticated release revocation and key/sequence floors still apply |

No claimed atomic snapshot relies on unrelated executable-byte changes. No correction introduces automatic human approval, a generic completion hold or post-measurement payload edits. The release-owner coordination is required proposed S8 integration and must be implemented/tested before production use.

## Consumer and verification checks

Re-read S3's admission/closure/uncertain-write contract and both IDE LLDs' status/inspection/reconnect/disposal paths. They already consume separate intended/observed states, preserve operation ids and prohibit mutation replay. S1 verifies external grants without importing S8. S4 retains daemon-only storage and lower-level WSL cleanup refusal. No consumer signature change or reverse Story dependency is needed.

Repository document validators pass for all eight shapes, exact approved HLD slices, owned declarations, shared references/ownership, adjacent scope, structured visual definitions/descriptions and all **31 acceptance mappings / 70 proposed test titles**. Saved canonical integrity, authored-content parity and generated Markdown parity pass. All three changed sequence companions were freshly rendered without parser errors and visually inspected; the other eight companion hashes remain unchanged from their prior rendering/inspection evidence. Visual inspection led to the additional governed S2/S5 sequence corrections described above.

Exact revisions/hashes, checks, render fingerprints and source references are in [correction evidence](evidence/second-pass-corrections-2026-12-06.json). Product source diff is empty. The new test titles describe implementation obligations, not passing tests. Native Windows/WSL inventory, process/PTY behavior, providers and packaged journeys remain unverified. Automated reviews are unavailable and were not invoked.

The design-level blockers identified in the second pass are addressed; human approval of the actual pending artifacts remains required. This conclusion is scoped to these reviewed designs and recorded checks, not a guarantee of implementation correctness. T7 still requires governed cleanup-contract reconciliation and its own deployment/destructive qualification. Historical T6 and rangeBase `690ecf038b9ac81a8826e2327d29e5bfc6b4ba49` remain unchanged.
