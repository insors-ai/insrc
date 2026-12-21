# S004 critical self-review — round 2

Review scope: current S004 source at `02bf9d3a8`, with emphasis on lifecycle, native authority, recovery/transfer custody, the T26 data-fact caches and the final qualification claims. This supplements the previous T26 self-check and **supersedes its “no additional source blocker” conclusion**. The historical 1,487-test pass and registered task verdicts remain historical evidence; they did not cover the defect below.

## Finding — P2: worker disposal abandons an accepted delivery's reconciliation

**Location:** `vscode-plugin/src/chat/chat-queue-worker.ts:789–807`, especially the drain predicate/body at lines 800–804. Related completion path: `qa-dispatch-coordinator.ts:102–103,170–187`; replacement admission: `qa-dispatch-ledger.ts:151–166`.

**Trigger:** dispose a session worker while a native Q&A outcome continuation is running, then let that existing child produce a successful terminal and exit. A replacement worker uses the same native host owner claim. This is worker/host teardown or replacement; ordinary webview detach/reattach is a different path and is not claimed broken.

**Actual behavior:** disposal disables ordinary scheduling and disposes the dispatcher. The retained drain pumps only `recoveryBridge` and `qaSourceRecovery`; it never pumps the dispatcher's already accepted actors. The native promise records its result and calls `changed`, but that reaches `schedule()`, which returns immediately for a disposed worker. The old actor never seals/persists its final closure, publishes completed delivery or retires its internal lease. A replacement worker cannot claim/replay the existing running attempt, correctly preserving the safety fence.

**Consequence:** a successful, already accepted native delivery stays `running`; its session gate and internal lease remain occupied, and the following ordinary message stays queued. The user is forced into unnecessary explicit recovery despite the old owner having received a successful terminal. No automatic replay, lost accepted answer, permission bypass or permanent irrecoverability was observed; those are not claims of this finding.

**Confirmed witness:** `dispose-repro-55ce9135-54be-4cb7-99c2-265511d11c8c.json` records one actual child in `departed` state, the actual successful terminal receipt read back from the dispatch ledger, delivery `running` before disposal/after disposal/after replacement, one retained internal lease, and a following ordinary row still `queued` with zero ordinary executions. The runner used a real owned Node child inside the existing isolated native fixture, not an authenticated vendor CLI. This is sufficient to reproduce the broker lifecycle failure; vendor failure is not involved.

Canonical diagnostic run: `55ce9135-54be-4cb7-99c2-265511d11c8c`; coordinator cleanup confirmed. The outer native wrapper also asserts namespace root exit 0 and waitpid ECHILD. Its TAP result passes **because it is a labelled defect-witness test expecting the stuck state**, not because disposal is correct. The earlier simpler diagnostic `ac578613-33fa-4533-8f0f-e93824a20c91` is retained separately.

**Why existing qualification missed it:** dispatcher tests explicitly keep calling `dispatcher.pump()`. Native provider tests detach/reattach observers while the worker stays alive, then dispose only after their work has settled. They do not drive the production worker's dispose-during-delivery boundary followed by late success and same-host worker replacement.

**Required fix direction:** keep servicing already accepted dispatcher actors after disposal until their native lifetime and canonical/queue settlement are positively reconciled. Do not restart ordinary polling or admit new work. `QaDispatcher.work()` already reconciles existing actors before its disposed check, so the worker must retain and service that lane. Preserve late-child/unknown-closure fencing, and inspect the analogous producer-settlement path as part of the lifecycle fix rather than merely clearing a lease.

**Required regression checks:** dispose before/after terminal and before child exit; successful/failed native completion; same-host replacement; permission follow-up children; uncertain canonical publication; unchanged outcome identity and no duplicate native launch; ordinary FIFO resumes only after verified settlement. Re-run affected/native qualification on the eventual changed frozen sources. Fix within the still-open story; this review did not create a separate issue or alter workflow records.

## Performance — measurement limitation, not a second confirmed code defect

Three unprofiled results on unchanged relevant source bytes are now retained:

| Run | Complete host-to-ack p95 | Outcome |
| --- | ---: | --- |
| `048afb71-56aa-4ba3-b463-7dad583e2367` | 516.31 ms | failed 500 ms budget |
| final frozen `2e017c7e-b5de-41a8-ba83-9a614ac7f729` | 498.05 ms | passed, 1.95 ms margin |
| review rerun `e666b40a-80bd-4e44-96bc-3520ad2fd686` | 299.22 ms | passed |

The review rerun also passed the delayed-write/fault case. The relevant earlier source hashes were independently compared to current files and all match. The final qualification is a valid passing reference snapshot; it does not establish a stable cross-run or universal hardware SLA. The large variance remains explicit. No threshold was relaxed, no samples removed, and no CPU-profile result was promoted. These results do not establish a particular background-load cause, so none is asserted.

## Other review checks

- Revisited producer staging/native source receipts and discard fencing, recovery bridge/control/action ownership and forwarding, immutable logical outcome versus retry-attempt identity, independent permission ceiling, and transfer file/receipt custody. No additional demonstrated authority bypass or implicit resend was found in the inspected paths.
- Reviewed exact-current-byte head facts and record facts. They retain scope/reader separation, private parsed result copies, current aggregate duplicate/audit checks and fresh physical/ownership/durability checks. The uncached reader does not normalize accepted terminal data into a different value; its shape/order contract is reconstructed on cache hits. No additional cache correctness defect was demonstrated.
- Actual production authoring remains disabled. A future enabled-but-unqualified policy deliberately blocks launch and retains recovery in the current implementation/tests; this is documented behavior, not reported here as a newly discovered bypass.
- Approved-definition companion rendering was already exercised by the unchanged-source final qualification. No new installed VS Code GUI test was performed in this round.
- The analyzer's graph is incomplete (ignored/unresolved cross-file edges), so it was used as navigation only. Findings above rely on direct source tracing and executed diagnostics, not a graph completeness assumption.
- The separate `insrc_present`/BUILD handoff blocker remains unresolved; this review neither investigates that backend workflow defect nor treats it as proof that S004 runtime code is correct.

## Disposition

Recommend fixing the confirmed disposal gap before BUILD approval. Product source files, lifecycle records, native configuration and production activation were not changed by this review. New files are review diagnostics, copied owned-run evidence and this feedback document. No fixes, approval, commit, push, install or daemon restart were performed.
