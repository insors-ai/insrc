# WSL designs — second detailed cross-review

2026-12-06. Source baseline: `b255b46b3c18b8c091c609661a90114b84b10172`.

**Recommendation: hold LLD approval for correction/clarification.** This pass found **three MED findings**: one direct design contradiction and two material recovery/publication contract gaps. They are not observed production defects: this Epic has no implementation or native qualification yet. The earlier follow-up's claim of no remaining material design conflict was too broad; this review supersedes that recommendation.

This is a read-only author review, not independent reviewer signoff or a retained automated review result. Automated review endpoints remain unavailable and were not invoked. No lifecycle-managed artifact or approval was changed.

## Reviewed versions and method

Approved DEF r2 and HLD r4; pending LLD revisions S1/S2/S3/S4 r2, S5 r3, S6/S7 r4 and S8 r2. Exact content/file hashes, source references and checks are in [second-pass evidence](evidence/cross-review-second-pass-2026-12-06.json).

I retraced first installation, selection/enrollment, guarded candidate execution, persistent COMMIT, uncertain replies and historical queries, source-journal recovery, IDE disposal, receipt publication and cleanup handoff. I compared the normal flows with their error branches and proposed proving cases, rather than treating matching declarations or test-title counts as semantic proof. Fresh analyzer queries were supplemented by direct current-source reads. An ambiguous generic `commit` usage probe selected an unrelated UI function; that result was excluded from source-actor conclusions.

## R2-01 — MED: the expected unrevised cleanup contract both permits and blocks delivery

**Classification:** confirmed contradiction. **Owner:** S8.

**Locations:** [S8 LLD](S008/LLD.md), §3.4 line 219; §6 lines 262–265; edge case line 275. HLD sc7 also expressly permits `cleanupContractState: 'requires-governed-revision'`.

The normal design permits a valid WSL delivery handoff while the separate cleanup contract still needs revision. T7 and destructive cleanup remain blocked independently. However, the error case “Old cleanup requirements or their approvals still describe NTFS/native Windows” responds by retaining preview/pending delivery state and withholding a published receipt.

**Trigger:** all native delivery evidence and human BUILD approvals are valid, but the currently expected legacy T7 contract is still unrevised. The main flow allows publication with `requires-governed-revision`; the error branch refuses it. Implementers following different sections would produce different delivery gates. The S8 sequence agrees with the main flow, so the error branch also conflicts with the visual.

**Required correction:** distinguish an honestly declared pending cleanup revision from a false `revised-and-approved` claim. Pending cleanup reconciliation should produce a published delivery handoff with `requires-governed-revision`, while T7 remains blocked and `destructiveCleanupQualified:false`. Refuse a claim of completed reconciliation when its referenced revisions/approvals are absent or mismatched. Do not make the external cleanup revision an accidental prerequisite for otherwise valid delivery publication.

**Proving cases:** complete delivery with unrevised cleanup publishes the truthful receipt/handoff and still refuses T7; falsely claiming revised-and-approved without exact approved references refuses; actual independent cleanup qualification is never inferred from either result.

## R2-02 — MED: source-journal correlation and recovery after the COMMIT window need an explicit contract

**Classification:** material underspecification, not proof that safe recovery is impossible. **Owners:** S5 with S2's retained-ownership producer.

**Locations:** [S5 LLD](S005/LLD.md), §3.3–3.5 lines 398/409/418 and COMMIT fault fixtures at lines 536–538; HLD sc6 mutation/recover inputs at lines 380–389. Code: `src/daemon/source-update-transaction.ts:187`, `:195`, `:199`, `:157`, `:354`; `src/daemon/source-transaction-host.ts:197`; `src/native/source-actor/main.c:414`.

S5 introduces a durable operation UUID/input/origin ledger while preserving the source journal's own transaction identity and outcome-before-settle ordering. It promises cross-ledger crash reconciliation and original-operation inspection, but does not define the durable join or the transition through a new `recover` command. Repeating original id A with a different recover input must refuse; using recovery id B needs an explicit relationship to A and its source transaction, with rules for updating A's retained lookup result while preserving B's result and fences.

Current source has useful integration machinery: `update(..., admitted)` supplies the source-generated UUID after its reserved record and before preparation. `lifecycle()` currently delegates without forwarding that callback. These are available seams, not an already implemented WSL correlation protocol. The new design should name the chosen join, its durable ordering, how the controller receives it and what happens if either record is the only one durable. No source journal V1 format change is inherently required.

There is also a concrete recovery boundary to classify. Current `finish()` durably publishes the source committed outcome before `host.settled()` invokes native COMMIT. If the creator dies in that interval, the native supervisor closes an uncommitted subtree. Source recovery treats a terminal committed decision as final; `host.settled()` merely verifies child closure when the candidate has exited and does not relaunch it. Thus a returned/settled source “committed” outcome is not itself proof of a live persistent COMMIT or restored running intent. The new sc6 bridge correctly says it must withhold success, but must specify the resulting ledger/recovery state and permitted next action for this exact case.

**Required correction:** document the operation↔source-transaction mapping and reservation/acknowledgement order for update and ordinary lifecycle controls. Define recovery admission while an operation is fenced, its target association, lock order, and the original versus recovery operation outcomes. For terminal-source/closed-candidate cases, explicitly choose truthful recovery-required or a separately controlled continuation under exact native proof; never treat a void `settled()` return as a committed-running receipt, replay the original mutation, or steal an unresolved owner.

**Proving cases:** crashes before/after the join callback; an older source outcome with the same command/release; source committed publication before native COMMIT; creator death with proved child closure; native COMMIT succeeded but side-ledger acknowledgement is lost; recovery B followed by inspection of both A and B; repeated recovery. Assert exact ledger states, selected release, observed versus intended running state, allowed next action and absence of duplicate effects. The existing generic fault-test titles need these expected outcomes, not just a list of injection points.

## R2-03 — MED: approval snapshot validity is not linearized with receipt publication

**Classification:** material concurrency/authorization-contract gap. **Owner:** S8; involve lifecycle/release owners if new shared coordination is selected.

**Locations:** [S8 LLD](S008/LLD.md), §3.3 line 207; HLD §3 finalization and sc7. Code: `src/workflow/artifact-core/store.ts:245`–262 describes per-artifact write/exclusive queues, not an automatically shared eight-BUILD-and-delivery transaction.

S8 re-reads all current BUILD revisions/approvals and then publishes under an exclusive **delivery-id** journal. That serializes competing finalizers for the delivery id. It does not, as specified, coordinate revisions/rejections of the upstream artifacts with those reads and the final receipt rename.

**Counterexample:** the finalizer reads BUILD A revision n approved; another workflow operation revises A to unapproved n+1 while finalizer reads the other BUILDs or fsyncs the index; the receipt is then published with the old approval snapshot. An artifact/validation revision can change without changing measured executable bytes, so byte-drift checks alone do not reject this schedule. Separate per-artifact atomic reads are not a defined atomic snapshot of all approval heads.

The later production signer may detect the mismatch by rechecking approvals; that is useful defense, but does not define when the receipt itself satisfies its “current approvals” claim. It also leaves the meaning of returning an existing receipt on same-id retry after an upstream revision/revocation unclear. This finding does not claim that immutable historical releases must become invalid whenever unrelated later development occurs: the missing part is the explicit point-in-time authorization and invalidation policy.

**Required correction:** define the authorization linearization point and bind `buildApprovalSnapshotDigest` to it. Specify a supported guard/compare-and-publish protocol, or an explicitly authorized immutable approval snapshot/epoch and its revocation rules. Define what a published receipt/status and same-id retry mean after relevant approval change, and which checks the independent production signer repeats. Do not assume the existing per-artifact store queue or delivery-id lock supplies cross-domain atomicity. Any new lifecycle integration must be tracked; alternatively revise the HLD explicitly if adopting different snapshot semantics.

**Proving cases:** revise/reject an upstream artifact between individual reads and between the last read and receipt publication, with executable bytes unchanged; concurrent finalizers and same-id retry; changed approval after publication but before signing. Expected outcomes must enforce the selected snapshot/epoch rule without automatic artifact approval or stale relabeling.

## Boundaries that remain consistent

The original foundational corrections largely hold: trusted selection/enrollment/control no longer needs a live daemon; application peer checks remain; S2 distinguishes bootstrap/request/transaction/installation scopes; actual guarded fixture execution and external immutable activation are separate; status/inspection and terminal-required are representable; S3 owns the operational port/wire while S5 composes payload codecs; both IDEs consume those earlier contracts and close request scope without implicitly stopping a committed daemon. No new conflicting shared field or Story ownership cycle was found.

Canonical Linux repository identity, repo.add membership, daemon-only LMDB/Lance, serial local CLI/Ollama providers, separate source/managed/Darwin authority and lower-level WSL destructive-cleanup refusal remain consistent. The T7 native-Windows/NTFS mismatch is deliberately unresolved; R2-01 concerns its unintended effect on delivery, not permission to relax cleanup gates. Historical T6 and rangeBase stay unchanged.

## Checks, evidence limits and disposition

Re-ran document validators: all eight shapes, exact HLD r4 anchors, owned declarations, ownership/scope, canonical integrity, authored-content/Markdown parity and **31 acceptance mappings / 63 proposed test titles** pass. These structural results do not close the three findings above.

Verified current hashes against prior rendering/visual-inspection evidence for all **11 companions**, and inspected the structured sources against the reviewed flows. This pass did not independently rerender them; no render pass can reconcile contradictory text requirements. The native Windows/WSL tuple, process/PTY behavior, credential/provider behavior and packaged journeys remain **could not verify**; no VM, native/product test, implementation, approval, commit or push occurred.

Correct S8's direct error-path contradiction, specify the S5/S2 recovery join and expected outcomes, and define the S8 authorization snapshot boundary before presenting affected revised artifacts for approval. Recheck their consumers after governed revision. The current pending LLDs and approved upstream artifacts were left byte-for-byte unchanged by this review.
