# S004 disposal fix — critical review follow-up

Closes the product defect R2-1 in `../../review-round-2/REVIEW.md` (relative to T26's parent evidence directory). Work remains in approved S004/T26, issue #607. The regression fix passes; complete S004 qualification **fails** on the existing 500 ms recovery latency requirement. No BUILD approval, installation, activation, push or daemon change is claimed.

## What changed

`chat-queue-worker.ts` now retains reconciliation of accepted Q&A dispatch after worker disposal, alongside the existing recovery lanes. A completed native terminal and verified process departure can therefore settle canonical delivery and its protected queue lease. Ordinary queue admission remains disposed. Dispatch reconciliation is started independently of recovery pumping so held canonical publication cannot prevent forwarded Stop/recovery servicing. The coordinator already serializes its reconciliation; this adds no second success/authority path.

`qa-dispatch-coordinator.ts` also checks disposal immediately after asynchronous head inspection, before claiming another dispatch. This closes the race where disposal occurred while that inspection was awaited.

Four tests in `qa-worker-disposal.test.ts` use an owned actual Node subprocess, native child receipts, canonical session publication and protected queue storage. They cover:

- successful accepted delivery settling after disposal, with queued chat running once only after replacement;
- failed delivery retaining its needs-attention barrier without replay;
- held publication retaining occupancy, and uncertain postpublication observation reconciling without replay;
- disposal during asynchronous inspection admitting no attempt, lease or child.

The success assertion waits for both file publication and SQL settlement; those are separate durable boundaries. Tests retain terminal immutability, no ordinary execution while disposed, and exactly one native delivery call. Fixture cleanup reaps its child and the outer PID namespace verifies ECHILD.

## Harness corrections discovered during validation

The first full attempt (`36d1252f-f6df-4662-8b72-7e1a0e99cf2f`) exposed an observer-only T18 JSON truncation/read race. `qa-transfer-crash-child.ts` now publishes its metadata by exclusive same-directory temporary file and rename. Product fault targets and all 59 crash/I/O boundary assertions plus four retention races remain intact.

That attempt also showed Vibe legitimately returning another question in a fresh native context: the test's original producer-only ACK instruction was absent from the request supplied on restart. `qa-native-provider-matrix.ts` now puts that fixture instruction in its canonical request description and fails promptly on an unexpected new pending question. Product decoding, admission, outcome matching and queue gates are unchanged. The real 31-launch Vibe matrix passed after correction, including the five-turn restart case. No provider output is manufactured or automatically answered.

The interrupted first attempt remains interrupted. Recovery of its exact retained test owner required the matching coordinator close journal, all recorded native children departed, and its unique PID1 adopted-child/ECHILD proof; no age-only or PID-absence reclaim was introduced. Raw evidence is retained in this directory.

## Validation and remaining failure

The final complete run is `4442999a-d40d-4257-be56-f27b42696e2b`: **1,490 passed, one failed, zero skipped/cancelled/TODO, 118 files**. All four disposal regressions passed. Canonical backend/native builds, extension host/webview build and bundle, browser import boundaries, approved companion source/render tests, execution crash matrix, transfer matrix, widget/session suites and all three real native provider matrices passed.

The sole failed test is `native v2 Q&A input tabs and durable acknowledgement meet reference budgets`. Unprofiled p95: input 30.00 ms, tabs 41.80 ms, mutation-to-ack 442.70 ms, **full host-to-ack 503.7627 ms against 500 ms**. All 140 samples are retained. This measurement remains failed; previous passing runs and targeted tests do not replace it. This is the same narrowly margined performance requirement disclosed by the prior qualification, but its cause is not attributed to the disposal fix without evidence. T26 must not be marked qualified on these sources.

Targeted owned runs: `9e44027c-18bb-4a86-8a49-82fc77bdf3bb` (33/33), `e2606143-ed55-40db-91e4-c94ca4b17b43` (8/8, including actual Vibe and transfer matrix), and `1d85442f-04c7-41f1-b04b-cc2fd24b7198` (4/4 after the separate durable settlement wait). They establish the scoped fix, not full qualification.

`audit.json` independently verifies the final report, 525 explicit source hashes, unchanged nine HLD/LLD/PLAN approval bindings, no predecessor test-title loss or per-file count reduction, native source/config snapshots and runtime artifact hashes, departed native children and coordinator cleanup. `upstream-def.json` records the DEF hash recomputed using the actual lifecycle hash function. Namespace reports created during this serial run are retained with their time-window association explicitly labelled: 20 ECHILD reports, including the failed performance root. They are not relabelled as twenty successful roots.

`coordinator-runs/` retains raw logs, prepared fingerprints, child-close journals, results and cleanup for the final, interrupted, targeted and extension-build runs. The final `run-4442999a-.../qualification.json` remains `fail`. `builds-12ccb5ef-dd34-4468-8a56-88f014685d20.json` is the immutable current extension-build snapshot. The top-level `T26/builds.json` is a mutable current pointer; earlier snapshots and manifests remain historical and are not rewritten to conceal pointer changes.

## Cross-story review

S001 schema, component budgets and immutable group outcomes remain unchanged. S002 accessible questions, drafts/IME, stale-view handling and separate permission/workflow routes remain unchanged. S003's physical publication/CAS, native process authority, retention and queue receipt proofs remain fresh: disposal does not bypass any of them or force-release an unknown attempt. S004's schema-4 ownership, explicit recovery/transfer, compatibility refusal and default-disabled host authoring remain intact. No entity/cardinality, public IPC, persistence format, layout or user decision changes require amended design definitions or mocks; approved companion tests and rendering were rerun.

Manual source review found no additional disposal correctness blocker after these changes. Remaining qualification blocker: the measured full-host latency exceeds the approved limit. No installed VS Code GUI, physical power-loss, universal-machine timing, native built-in tool allowlist or remote exactly-once guarantee was verified. Automated code review remains unavailable; no human approval is inferred.

## Registered gate disposition

The registered `insrc_build_step validate` returned `passed:false`, `testsPassed:false`, `typecheckClean:true`, and `scopeRespected:true`. It independently accepted source/approval/evidence hashes, builds and native closure proofs. Besides the actual latency failure, its judge read the previous BUILD handoff before this call persisted the supplied replacement summary. Readback after the call confirms BUILD revision 46, current commit/fix and failed qualification disclosed, and T26 `passed:false`. No duplicate gate call was made merely to change that historical handoff observation; the latency failure remains. See `registered-validation.json`.
