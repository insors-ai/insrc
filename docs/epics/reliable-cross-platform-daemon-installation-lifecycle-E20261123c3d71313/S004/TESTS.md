<!-- insrc:artifact TESTS-c3d71313f34bce71-s4 -->

# Tests: c3d71313f34bce71 s4

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 146 pass, 0 fail, 0 skipped, 0 not found; 8 reported by the builder and not run by the gate.

## t3

Run at 2026-12-01T10:17:28.497Z on commit `6e63b8851`. Tests check: **passed**. 15 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: missing-runtime-store-resolver-fails-before-launch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |

**integration: startup guard and exclusive data lease**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |
| pass | daemon data lease excludes separate processes survives GC and releases only on owner exit | `src/installer/__tests__/daemon-data-lease.test.ts` |

**integration: Candidate live after manager death denies competing store ownership; only admitted activating boot proceeds.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |
| pass | final admitted child survives manager loss without inheriting its controller lock | `src/installer/__tests__/live-admission.test.ts` |

**integration: thin-entry-guard-runs-before-path-capture-db-imports-and-live-store-declaration**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |

**integration: exclusive-data-lease-held-until-all-store-workers-close-or-actual-exit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | daemon data lease waits for every store and worker closure and coalesces disposal | `src/installer/__tests__/daemon-data-lease.test.ts` |
| pass | unconfirmed store closure retains original lease and rejects competing startup | `src/installer/__tests__/daemon-data-lease.test.ts` |

**integration: delayed-child-revalidates-live-admission-before-spawn-lease-and-store-open**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |
| pass | delayed spawn and pre-lease actors cannot launch from durable admission after manager exit | `src/installer/__tests__/live-admission.test.ts` |

**integration: owner-loss-before-final-grant-denies-start-owner-loss-after-grant-retains-single-owner**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | manager loss after lease but before final grant denies stores and releases only at child exit | `src/installer/__tests__/live-admission.test.ts` |
| pass | final admitted child survives manager loss without inheriting its controller lock | `src/installer/__tests__/live-admission.test.ts` |

**integration: receipt-selected-private-runtime-and-bound-ready-evidence-no-path-tools-node-or-sync-build**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |

**integration: Surrounding regression selector: src/daemon/__tests__/lifecycle-wiring.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the daemon approve handler and review-decision step use the repository's durable LifecycleService, refuse a head ahead of its log, use the request's person actor or insrc:approval, and a repository whose registry entry cannot be created is refused | `src/daemon/__tests__/lifecycle-wiring.test.ts` |

**integration: Surrounding regression selector: src/daemon/__tests__/lifecycle-adopt-wiring.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an approved artifact redrafted by a raw content write is approved again through the daemon approve handler | `src/daemon/__tests__/lifecycle-adopt-wiring.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/lifecycle-adopt-wiring.test.ts` | 0 | 3 | 0.8 s |  |
| `src/daemon/__tests__/lifecycle-wiring.test.ts` | 0 | 2 | 0.5 s |  |
| `src/daemon/__tests__/managed-boot.test.ts` | 0 | 1 | 55.8 s |  |
| `src/installer/__tests__/daemon-data-lease.test.ts` | 0 | 4 | 2 s |  |
| `src/installer/__tests__/live-admission.test.ts` | 0 | 7 | 5.5 s |  |

## t4

Run at 2026-12-01T10:43:26.394Z on commit `9eb03bc4a`. Tests check: **passed**. 14 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: ack cannot authorize restart**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | shutdown acknowledgement is distinct from exact operation instance and nonce completion | `src/installer/__tests__/lifecycle-evidence.test.ts` |
| pass | a detached wrapper and admitted child survive manager exit and only actual child exit completes shutdown | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**integration: wrapper receipt after child self-exit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a detached wrapper and admitted child survive manager exit and only actual child exit completes shutdown | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | natural and failed migration exit receipts survive manager self-exit without a shutdown request | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**integration: Candidate live after manager death denies competing store ownership; only admitted activating boot proceeds.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a detached wrapper and admitted child survive manager exit and only actual child exit completes shutdown | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | final admitted child survives manager loss without inheriting its controller lock | `src/installer/__tests__/live-admission.test.ts` |
| pass | the installed detached wrapper outlives its actual manager parent and unarmed exit leaves no shutdown receipt | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | missing readiness reports uncertainty while the wrapper retains its child through actual exit | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**integration: Wrapper survives manager self-exit; natural/failed migration child exit persists exact receipt without shutdown IPC.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | natural and failed migration exit receipts survive manager self-exit without a shutdown request | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | the installed detached wrapper outlives its actual manager parent and unarmed exit leaves no shutdown receipt | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**integration: owner-loss-before-final-grant-denies-start-owner-loss-after-grant-retains-single-owner**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | manager loss after lease but before final grant denies stores and releases only at child exit | `src/installer/__tests__/live-admission.test.ts` |
| pass | a detached wrapper and admitted child survive manager exit and only actual child exit completes shutdown | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**integration: normal-lifetime-optional-receipt-and-missing-evidence-recovery-remain-truthful**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a detached wrapper and admitted child survive manager exit and only actual child exit completes shutdown | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | the installed detached wrapper outlives its actual manager parent and unarmed exit leaves no shutdown receipt | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/lifecycle-evidence.test.ts` | 0 | 5 | 0.3 s |  |
| `src/installer/__tests__/lifetime-wrapper.test.ts` | 0 | 6 | 59.9 s |  |
| `src/installer/__tests__/live-admission.test.ts` | 0 | 7 | 6.2 s |  |

## t5

Run at 2026-12-01T10:45:35.530Z on commit `9eb03bc4a`. Tests check: **passed**. 14 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: forged completion rejected**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | shutdown acknowledgement is distinct from exact operation instance and nonce completion | `src/installer/__tests__/lifecycle-evidence.test.ts` |
| pass | a detached wrapper and admitted child survive manager exit and only actual child exit completes shutdown | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**unit: receipt-decoder-rejects-extra-identity-mismatch-wrong-purpose-path-escape-and-replacement**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | migration receipt recovery requires immutable exact identity and exclusive publication | `src/installer/__tests__/lifetime-receipts.test.ts` |

**integration: wrapper receipt after child self-exit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a detached wrapper and admitted child survive manager exit and only actual child exit completes shutdown | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | natural and failed migration exit receipts survive manager self-exit without a shutdown request | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**integration: Wrapper survives manager self-exit; natural/failed migration child exit persists exact receipt without shutdown IPC.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | natural and failed migration exit receipts survive manager self-exit without a shutdown request | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**integration: Receipt fsync/publication crash points, wrong session/nonce/digest, wrapper death and missing receipt cannot authorize replacement.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | migration receipt recovery requires immutable exact identity and exclusive publication | `src/installer/__tests__/lifetime-receipts.test.ts` |
| pass | interrupted receipt publication fails closed until the exact single-link receipt is durable | `src/installer/__tests__/lifetime-receipts.test.ts` |
| pass | natural and failed migration exit receipts survive manager self-exit without a shutdown request | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | file fsync failure prevents receipt publication | `src/installer/__tests__/lifetime-receipts.test.ts` |
| pass | wrapper loss and missing receipt block a replacement even after the original child exits | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | real manager recovery refuses interrupted, replaced, unprotected, foreign and unsynced receipts | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**integration: normal-lifetime-optional-receipt-and-missing-evidence-recovery-remain-truthful**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a detached wrapper and admitted child survive manager exit and only actual child exit completes shutdown | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | the installed detached wrapper outlives its actual manager parent and unarmed exit leaves no shutdown receipt | `src/installer/__tests__/lifetime-wrapper.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/lifecycle-evidence.test.ts` | 0 | 5 | 0.3 s |  |
| `src/installer/__tests__/lifetime-receipts.test.ts` | 0 | 3 | 0.4 s |  |
| `src/installer/__tests__/lifetime-wrapper.test.ts` | 0 | 6 | 66.3 s |  |

## t6

Run at 2026-12-01T11:08:11.355Z on commit `c45ef90e2`. Tests check: **passed**. 18 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: wrong-instance/stale/duplicate requests**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | lifecycle control binds the current private installation, instance, durable operation and completion endpoint | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | lifecycle decoding rejects wrong and stale identities while allowing exact duplicate and immediate requests | `src/installer/__tests__/lifecycle-evidence.test.ts` |

**unit: legacy-daemon-status-payload-preserved-and-lifecycle-control-registry-parity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | coverage: the method set equals the keys of the constructed rpcHandlers and streamHandlers after all merges, failing on a missing or a stale entry | `src/daemon/threads/__tests__/method-class.test.ts` |
| pass | new IpcServer(directDispatch(rpc, stream)) is wire-identical to today, including unknown method, invalid JSON, stream framing and the stream-to-unary fallback | `src/daemon/__tests__/server-forward.test.ts` |
| pass | the real maintenance lock and stalled worker do not block lifecycle RPC during drain or change legacy daemon.status | `src/daemon/__tests__/installation-lifecycle-maintenance.test.ts` |

**unit: control-auth-validates-installation-instance-operation-and-endpoint**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | lifecycle control binds the current private installation, instance, durable operation and completion endpoint | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | a private lifecycle listener keeps the live Unix endpoint when a second listener fails | `src/daemon/__tests__/installation-lifecycle.test.ts` |

**integration: control remains available while draining**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | graceful drain rejects new work and leaves lifecycle control live until admitted work is disposed | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | the real maintenance lock and stalled worker do not block lifecycle RPC during drain or change legacy daemon.status | `src/daemon/__tests__/installation-lifecycle-maintenance.test.ts` |

**integration: lifecycle-control-bypasses-stalled-worker-maintenance-and-drain-queues**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the lifecycle lane bypasses stalled ordinary work and only a successful exact reply write releases its action | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | graceful drain rejects new work and leaves lifecycle control live until admitted work is disposed | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | the real maintenance lock and stalled worker do not block lifecycle RPC during drain or change legacy daemon.status | `src/daemon/__tests__/installation-lifecycle-maintenance.test.ts` |

**integration: per-request-write-callback-success-authorizes-exit-not-global-flush**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the lifecycle lane bypasses stalled ordinary work and only a successful exact reply write releases its action | `src/daemon/__tests__/installation-lifecycle.test.ts` |

**integration: failed-or-backpressured-ack-never-triggers-new-immediate-action**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the lifecycle lane bypasses stalled ordinary work and only a successful exact reply write releases its action | `src/daemon/__tests__/installation-lifecycle.test.ts` |

**integration: Surrounding regression selector: src/daemon/__tests__/server-forward.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | new IpcServer(directDispatch(rpc, stream)) is wire-identical to today, including unknown method, invalid JSON, stream framing and the stream-to-unary fallback | `src/daemon/__tests__/server-forward.test.ts` |

**integration: Surrounding regression selector: src/daemon/__tests__/server-registry.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a new connection registers an entry labelled unknown until a message identifies it | `src/daemon/__tests__/server-registry.test.ts` |

**integration: Surrounding regression selector: src/daemon/__tests__/server-utf8.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | daemon request reader preserves UTF-8 split inside a multibyte request parameter | `src/daemon/__tests__/server-utf8.test.ts` |

**integration: Surrounding regression selector: src/daemon/threads/__tests__/method-class.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | coverage: the method set equals the keys of the constructed rpcHandlers and streamHandlers after all merges, failing on a missing or a stale entry | `src/daemon/threads/__tests__/method-class.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/installation-lifecycle-maintenance.test.ts` | 0 | 2 | 0.4 s |  |
| `src/daemon/__tests__/installation-lifecycle.test.ts` | 0 | 5 | 0.5 s |  |
| `src/daemon/__tests__/server-forward.test.ts` | 0 | 6 | 0.3 s |  |
| `src/daemon/__tests__/server-registry.test.ts` | 0 | 6 | 0.3 s |  |
| `src/daemon/__tests__/server-utf8.test.ts` | 0 | 1 | 0.3 s |  |
| `src/daemon/threads/__tests__/method-class.test.ts` | 0 | 9 | 1.3 s |  |
| `src/installer/__tests__/lifecycle-evidence.test.ts` | 0 | 5 | 0.3 s |  |

## t7

Run at 2026-12-01T14:58:58.053Z on commit `6a16d8010`. Tests check: **passed**. 20 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: wrong-instance/stale/duplicate requests**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | lifecycle decoding rejects wrong and stale identities while allowing exact duplicate and immediate requests | `src/installer/__tests__/lifecycle-evidence.test.ts` |
| pass | lifecycle control binds the current private installation, instance, durable operation and completion endpoint | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | the flushed graceful action coalesces and an explicit same-operation immediate action need not await the drain | `src/daemon/__tests__/installation-lifecycle.test.ts` |

**integration: pending work graceful drain and immediate supersession**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | graceful drain rejects new work and leaves lifecycle control live until admitted work is disposed | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | the flushed graceful action coalesces and an explicit same-operation immediate action need not await the drain | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | explicit immediate reply exits the calling process past a pending drain and bypasses a real C atexit hook | `src/installer/__tests__/native-immediate.test.ts` |
| pass | an indexing queue graceful stop finishes accepted indexed and summary work including queued follow-ups | `src/daemon/__tests__/installation-lifecycle-maintenance.test.ts` |

**integration: control remains available while draining**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | graceful drain rejects new work and leaves lifecycle control live until admitted work is disposed | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | the real maintenance lock and stalled worker do not block lifecycle RPC during drain or change legacy daemon.status | `src/daemon/__tests__/installation-lifecycle-maintenance.test.ts` |

**integration: Real separate manager/IDE client escalates while original operation lock is held; duplicate/stale/owner-loss cases and unchanged nonce.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | cross window immediate forwards while owner lock remains held | `src/installer/__tests__/operation-control.test.ts` |
| pass | duplicate stale wrong phase and dead owner escalation preserve exact completion nonce | `src/installer/__tests__/operation-control.test.ts` |

**integration: exclusive-data-lease-held-until-all-store-workers-close-or-actual-exit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | daemon data lease waits for every store and worker closure and coalesces disposal | `src/installer/__tests__/daemon-data-lease.test.ts` |
| pass | managed final teardown closes a client that keeps its writable half open | `src/daemon/__tests__/installation-lifecycle.test.ts` |

**integration: lifecycle-control-bypasses-stalled-worker-maintenance-and-drain-queues**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | graceful drain rejects new work and leaves lifecycle control live until admitted work is disposed | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | the lifecycle lane bypasses stalled ordinary work and only a successful exact reply write releases its action | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | the real maintenance lock and stalled worker do not block lifecycle RPC during drain or change legacy daemon.status | `src/daemon/__tests__/installation-lifecycle-maintenance.test.ts` |

**integration: Surrounding regression selector: src/daemon/__tests__/shutdown-store-failure.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | application disposal coalesces, drains before closing resources and skips unsafe native closes after lock loss during drain | `src/daemon/__tests__/shutdown-store-failure.test.ts` |

**integration: Surrounding regression selector: src/daemon/__tests__/store-failure-dispatch.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | dispatcher: a handler throwing code -30775 records locks-lost and the caller gets the named error, at each of the three server sites and the queue runner | `src/daemon/__tests__/store-failure-dispatch.test.ts` |

**integration: Surrounding regression selector: src/installer/__tests__/operation-control.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | cross window immediate forwards while owner lock remains held | `src/installer/__tests__/operation-control.test.ts` |
| pass | duplicate stale wrong phase and dead owner escalation preserve exact completion nonce | `src/installer/__tests__/operation-control.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/installation-lifecycle-maintenance.test.ts` | 0 | 2 | 0.5 s |  |
| `src/daemon/__tests__/installation-lifecycle.test.ts` | 0 | 5 | 1.5 s |  |
| `src/daemon/__tests__/shutdown-store-failure.test.ts` | 0 | 1 | 0.6 s |  |
| `src/daemon/__tests__/store-failure-dispatch.test.ts` | 0 | 1 | 0.3 s |  |
| `src/installer/__tests__/daemon-data-lease.test.ts` | 0 | 1 | 0.7 s |  |
| `src/installer/__tests__/lifecycle-evidence.test.ts` | 0 | 1 | 0.2 s |  |
| `src/installer/__tests__/native-immediate.test.ts` | 0 | 1 | 4.7 s |  |
| `src/installer/__tests__/operation-control.test.ts` | 0 | 2 | 4.6 s |  |

## t8

Run at 2026-12-01T15:00:32.761Z on commit `6a16d8010`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: pending work graceful drain and immediate supersession**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | explicit immediate reply exits the calling process past a pending drain and bypasses a real C atexit hook | `src/installer/__tests__/native-immediate.test.ts` |

**integration: per-request-write-callback-success-authorizes-exit-not-global-flush**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the lifecycle lane bypasses stalled ordinary work and only a successful exact reply write releases its action | `src/daemon/__tests__/installation-lifecycle.test.ts` |
| pass | explicit immediate reply exits the calling process past a pending drain and bypasses a real C atexit hook | `src/installer/__tests__/native-immediate.test.ts` |

**integration: failed-or-backpressured-ack-never-triggers-new-immediate-action**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the lifecycle lane bypasses stalled ordinary work and only a successful exact reply write releases its action | `src/daemon/__tests__/installation-lifecycle.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/installation-lifecycle.test.ts` | 0 | 5 | 1.9 s |  |
| `src/installer/__tests__/native-immediate.test.ts` | 0 | 1 | 1.8 s |  |

## t1

Run at 2026-12-01T11:31:24.524Z on commit `45f5578bd`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: wrong-instance/stale/duplicate requests**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | lifecycle decoding rejects wrong and stale identities while allowing exact duplicate and immediate requests | `src/installer/__tests__/lifecycle-evidence.test.ts` |

**unit: forged completion rejected**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | shutdown acknowledgement is distinct from exact operation instance and nonce completion | `src/installer/__tests__/lifecycle-evidence.test.ts` |
| pass | migration receipt recovery requires immutable exact identity and exclusive publication | `src/installer/__tests__/lifetime-receipts.test.ts` |

**unit: receipt-decoder-rejects-extra-identity-mismatch-wrong-purpose-path-escape-and-replacement**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | admission and migration receipt decoding reject altered identity purpose digest path and exit shape | `src/installer/__tests__/lifecycle-evidence.test.ts` |
| pass | interrupted receipt publication fails closed until the exact single-link receipt is durable | `src/installer/__tests__/lifetime-receipts.test.ts` |

**integration: startup guard and exclusive data lease**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | daemon data lease excludes separate processes survives GC and releases only on owner exit | `src/installer/__tests__/daemon-data-lease.test.ts` |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |

**integration: exclusive-data-lease-held-until-all-store-workers-close-or-actual-exit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | daemon data lease waits for every store and worker closure and coalesces disposal | `src/installer/__tests__/daemon-data-lease.test.ts` |
| pass | unconfirmed store closure retains original lease and rejects competing startup | `src/installer/__tests__/daemon-data-lease.test.ts` |

**integration: Surrounding regression selector: src/installer/__tests__/controller-store.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | OS lock excludes another writer and releases on owned fixture self exit | `src/installer/__tests__/controller-store.test.ts` |

**unit: canonical Unix and Windows lifecycle endpoint and receipt identity validation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | platform endpoint and receipt paths bind Unix and Windows installation identities | `src/installer/__tests__/lifecycle-evidence.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-boot.test.ts` | 0 | 1 | 115.8 s |  |
| `src/installer/__tests__/controller-store.test.ts` | 0 | 7 | 0.8 s |  |
| `src/installer/__tests__/daemon-data-lease.test.ts` | 0 | 4 | 1.4 s |  |
| `src/installer/__tests__/lifecycle-evidence.test.ts` | 0 | 5 | 0.2 s |  |
| `src/installer/__tests__/lifetime-receipts.test.ts` | 0 | 3 | 0.4 s |  |

## t9

Run at 2026-12-01T15:11:39.253Z on commit `4084fdb1d`. Tests check: **passed**. 16 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: ack cannot authorize restart**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the real manager waits past a graceful acknowledgement for wrapper exit, and reconciliation needs the exact retained receipt | `src/installer/__tests__/lifecycle-peer.test.ts` |
| pass | explicit restart recovery resumes the original drain and waits for exact exit before activating | `src/installer/__tests__/lifecycle-peer.test.ts` |

**unit: forged completion rejected**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the real manager waits past a graceful acknowledgement for wrapper exit, and reconciliation needs the exact retained receipt | `src/installer/__tests__/lifecycle-peer.test.ts` |
| pass | migration receipt recovery requires immutable exact identity and exclusive publication | `src/installer/__tests__/lifetime-receipts.test.ts` |

**unit: observe-connection-refusal-and-free-lease-remain-uncertain**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an absent endpoint and an actor-released data lease leave selected daemon observation uncertain | `src/installer/__tests__/lifecycle-peer.test.ts` |

**integration: Real separate manager/IDE client escalates while original operation lock is held; duplicate/stale/owner-loss cases and unchanged nonce.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | cross window immediate forwards while owner lock remains held | `src/installer/__tests__/operation-control.test.ts` |
| pass | duplicate stale wrong phase and dead owner escalation preserve exact completion nonce | `src/installer/__tests__/operation-control.test.ts` |

**integration: Receipt fsync/publication crash points, wrong session/nonce/digest, wrapper death and missing receipt cannot authorize replacement.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the real manager waits past a graceful acknowledgement for wrapper exit, and reconciliation needs the exact retained receipt | `src/installer/__tests__/lifecycle-peer.test.ts` |
| pass | wrapper loss and missing receipt block a replacement even after the original child exits | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | interrupted receipt publication fails closed until the exact single-link receipt is durable | `src/installer/__tests__/lifetime-receipts.test.ts` |
| pass | explicit restart recovery resumes the original drain and waits for exact exit before activating | `src/installer/__tests__/lifecycle-peer.test.ts` |

**integration: normal-lifetime-optional-receipt-and-missing-evidence-recovery-remain-truthful**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the real manager waits past a graceful acknowledgement for wrapper exit, and reconciliation needs the exact retained receipt | `src/installer/__tests__/lifecycle-peer.test.ts` |
| pass | the installed detached wrapper outlives its actual manager parent and unarmed exit leaves no shutdown receipt | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | explicit restart recovery resumes the original drain and waits for exact exit before activating | `src/installer/__tests__/lifecycle-peer.test.ts` |
| pass | stop and interrupted stop recovery bypass dependency health and payload checks | `src/installer/__tests__/manager.test.ts` |

**integration: Surrounding regression selector: src/installer/__tests__/manager.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | free lease or unreachable endpoint alone cannot authorize ordinary startup | `src/installer/__tests__/manager.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/lifecycle-peer.test.ts` | 0 | 3 | 3.7 s |  |
| `src/installer/__tests__/lifetime-receipts.test.ts` | 0 | 2 | 0.5 s |  |
| `src/installer/__tests__/lifetime-wrapper.test.ts` | 0 | 3 | 125.5 s |  |
| `src/installer/__tests__/manager.test.ts` | 0 | 2 | 1.2 s |  |
| `src/installer/__tests__/operation-control.test.ts` | 0 | 2 | 4.6 s |  |

## t2

Run at 2026-12-01T11:35:14.222Z on commit `45f5578bd`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Candidate live after manager death denies competing store ownership; only admitted activating boot proceeds.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | final admitted child survives manager loss without inheriting its controller lock | `src/installer/__tests__/live-admission.test.ts` |
| pass | owned manager self exit leaves candidate running and recovery needs actual wrapper exit receipt | `src/installer/__tests__/manager.test.ts` |

**integration: delayed-child-revalidates-live-admission-before-spawn-lease-and-store-open**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | delayed spawn and pre-lease actors cannot launch from durable admission after manager exit | `src/installer/__tests__/live-admission.test.ts` |
| pass | installed daemon preflights its exact home and runtime, then obtains a live store grant before importing the application | `src/daemon/__tests__/managed-boot.test.ts` |

**integration: owner-loss-before-final-grant-denies-start-owner-loss-after-grant-retains-single-owner**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | manager loss after lease but before final grant denies stores and releases only at child exit | `src/installer/__tests__/live-admission.test.ts` |
| pass | final admitted child survives manager loss without inheriting its controller lock | `src/installer/__tests__/live-admission.test.ts` |

**integration: Surrounding regression selector: src/installer/__tests__/manager.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | owned manager self exit leaves candidate running and recovery needs actual wrapper exit receipt | `src/installer/__tests__/manager.test.ts` |

**integration: Surrounding regression selector: src/installer/__tests__/operation-control.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | cross window immediate forwards while owner lock remains held | `src/installer/__tests__/operation-control.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/managed-boot.test.ts` | 0 | 1 | 161 s |  |
| `src/installer/__tests__/live-admission.test.ts` | 0 | 7 | 6.2 s |  |
| `src/installer/__tests__/manager.test.ts` | 0 | 14 | 4.6 s |  |
| `src/installer/__tests__/operation-control.test.ts` | 0 | 2 | 4.5 s |  |

## t10

Run at 2026-12-01T15:17:44.637Z on commit `4084fdb1d`. Tests check: **passed**. 10 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: missing-runtime-store-resolver-fails-before-launch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | activation with a missing selected runtime refuses before spawning the lifetime wrapper | `src/installer/__tests__/lifecycle-activation.test.ts` |

**integration: Candidate live after manager death denies competing store ownership; only admitted activating boot proceeds.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the admitted manager activates the verified private runtime and reconciles only its exact ready incarnation | `src/installer/__tests__/lifecycle-activation.test.ts` |
| pass | a detached wrapper and admitted child survive manager exit and only actual child exit completes shutdown | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | final admitted child survives manager loss without inheriting its controller lock | `src/installer/__tests__/live-admission.test.ts` |

**integration: Receipt fsync/publication crash points, wrong session/nonce/digest, wrapper death and missing receipt cannot authorize replacement.**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | interrupted receipt publication fails closed until the exact single-link receipt is durable | `src/installer/__tests__/lifetime-receipts.test.ts` |
| pass | wrapper loss and missing receipt block a replacement even after the original child exits | `src/installer/__tests__/lifetime-wrapper.test.ts` |
| pass | the admitted manager activates the verified private runtime and reconciles only its exact ready incarnation | `src/installer/__tests__/lifecycle-activation.test.ts` |

**integration: receipt-selected-private-runtime-and-bound-ready-evidence-no-path-tools-node-or-sync-build**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the admitted manager activates the verified private runtime and reconciles only its exact ready incarnation | `src/installer/__tests__/lifecycle-activation.test.ts` |
| pass | explicit trusted qualification admission preserves bounded runtime and manager deadlines | `src/installer/__tests__/production-deadlines.test.ts` |

**integration: Surrounding regression selector: src/installer/__tests__/dev-manager.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | bundled manager metadata does not start source preparation | `src/installer/__tests__/dev-manager.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/dev-manager.test.ts` | 0 | 1 | 15.7 s |  |
| `src/installer/__tests__/lifecycle-activation.test.ts` | 0 | 5 | 144.1 s |  |
| `src/installer/__tests__/lifetime-receipts.test.ts` | 0 | 2 | 0.5 s |  |
| `src/installer/__tests__/lifetime-wrapper.test.ts` | 0 | 3 | 143 s |  |
| `src/installer/__tests__/live-admission.test.ts` | 0 | 1 | 1.2 s |  |
| `src/installer/__tests__/production-deadlines.test.ts` | 0 | 1 | 0.7 s |  |

## t11

Run at 2026-12-01T12:31:50.692Z on commit `0902e6f6f`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: production-peers-exposes-nine-real-lifecycle-methods-and-no-placeholder-migrations**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | production-peers-exposes-nine-real-lifecycle-methods-and-no-placeholder-migrations | `src/installer/__tests__/production-peers.test.ts` |

**unit: missing-runtime-store-resolver-fails-before-launch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | activation with a missing selected runtime refuses before spawning the lifetime wrapper | `src/installer/__tests__/lifecycle-activation.test.ts` |

**integration: receipt-selected-private-runtime-and-bound-ready-evidence-no-path-tools-node-or-sync-build**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the admitted manager activates the verified private runtime and reconciles only its exact ready incarnation | `src/installer/__tests__/lifecycle-activation.test.ts` |

**integration: S3-install-retry-still-install-only-update-cannot-clean-admission-and-Ollama-is-never-stopped**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | explicit-install-retry-completes-cleanup-before-fresh-install | `src/installer/__tests__/install-retry.test.ts` |
| pass | upgrade-retry-never-enters-install-cleanup-or-changes-selected-release | `src/installer/__tests__/install-retry.test.ts` |
| pass | install-cleanup-rejects-every-other-owner-admission-before-writes | `src/installer/__tests__/install-retry.test.ts` |
| pass | an independent Ollama service survives real daemon start, restart, immediate override and stop | `src/installer/__tests__/lifecycle-activation.test.ts` |

**integration: Surrounding regression selector: src/installer/__tests__/production-peers.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | production-peers-exposes-nine-real-lifecycle-methods-and-no-placeholder-migrations | `src/installer/__tests__/production-peers.test.ts` |
| pass | published-control-payload-includes-real-dependency-adapter-without-application-boot-imports | `src/installer/__tests__/production-peers.test.ts` |

**integration: Surrounding regression selector: src/installer/__tests__/install-retry.test.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | explicit-install-retry-completes-cleanup-before-fresh-install | `src/installer/__tests__/install-retry.test.ts` |
| pass | upgrade-retry-never-enters-install-cleanup-or-changes-selected-release | `src/installer/__tests__/install-retry.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/install-retry.test.ts` | 0 | 3 | 1.6 s |  |
| `src/installer/__tests__/lifecycle-activation.test.ts` | 0 | 4 | 70.8 s |  |
| `src/installer/__tests__/production-peers.test.ts` | 0 | 2 | 102.3 s |  |

## t12

Run at 2026-12-01T12:57:07.190Z on commit `395e9426a`. Tests check: **failed**. 5 pass, 0 fail, 0 skipped, 0 not found; 8 reported by the builder and not run by the gate.

named tests matched no test file: Mac/Linux/Windows graceful and immediate exit; Windows-named-pipe-same-user-capability-protection-real-CRT-DLL-exit-and-lock-release (pass a `tests` mapping at the validate turn: for each named test, the file and title of the test cases that carry it)

**integration: S3-install-retry-still-install-only-update-cannot-clean-admission-and-Ollama-is-never-stopped**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | explicit-install-retry-completes-cleanup-before-fresh-install | `src/installer/__tests__/install-retry.test.ts` |
| pass | upgrade-retry-never-enters-install-cleanup-or-changes-selected-release | `src/installer/__tests__/install-retry.test.ts` |
| pass | install-cleanup-rejects-every-other-owner-admission-before-writes | `src/installer/__tests__/install-retry.test.ts` |
| pass | an independent Ollama service survives real daemon start, restart, immediate override and stop | `src/installer/__tests__/lifecycle-activation.test.ts` |

**live: Mac/Linux/Windows graceful and immediate exit**

Not mapped: no test case was named for this test, and nothing was run for it.

**live: restart exact release ready**

Reported by the builder, not run by the gate: **pass**. Evidence: Host run 7638b7d8-3141-4f58-b95f-1ab8501c8949 and docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md. Mac ARM64 exact selected release restart with three different instance IDs.

**live: no PID/kill command execution**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the live manager, wrapper and daemon perform lifecycle operations without PID or signal commands | `src/installer/__tests__/lifecycle-activation.test.ts` |

**live: native DB reopen after immediate self-exit**

Reported by the builder, not run by the gate: **pass**. Evidence: Host run 7638b7d8-3141-4f58-b95f-1ab8501c8949 lifecycle-activation native restart case. LMDB and Lance both reopened and retained rows after the immediate exit.

**live: qualified-_Exit-with-native-cleanup-hang-and-atexit-fixture-plus-real-LMDB-Lance-reopen**

Reported by the builder, not run by the gate: **pass**. Evidence: Host run 7638b7d8-3141-4f58-b95f-1ab8501c8949 lifecycle-activation and native-immediate TAP files. Real C atexit bypass and real LMDB/Lance reopen were verified on Mac ARM64.

**live: Unix-owner-protection-endpoint-length-stale-socket-safety-and-directory-durability**

Reported by the builder, not run by the gate: **pass**. Evidence: Host run 7638b7d8-3141-4f58-b95f-1ab8501c8949 lifecycle-evidence, lifecycle-peer, installation-lifecycle and lifetime-receipts TAP files. Mac Unix ownership, endpoint length, stale socket and durability evidence.

**live: Windows-named-pipe-same-user-capability-protection-real-CRT-DLL-exit-and-lock-release**

Not mapped: no test case was named for this test, and nothing was run for it.

**live: manager-terminal-loss-retains-wrapper-child-receipt-with-no-inherited-owner-lock**

Reported by the builder, not run by the gate: **pass**. Evidence: Host run 7638b7d8-3141-4f58-b95f-1ab8501c8949 lifetime-wrapper and live-admission TAP files. Actual installed wrapper outlives the manager and exact receipts and lease are checked after exit.

**live: both-delivery-modes-use-verified-separate-runtime-store-and-no-host-fallback**

Reported by the builder, not run by the gate: **pass**. Evidence: Host run 7638b7d8-3141-4f58-b95f-1ab8501c8949 installed-dev and lifecycle-activation TAP files. Dev and bundle share separate verified private runtime selection. Scope is isolated Mac host fixtures, with production capability gating recorded.

**live: leave-installed-host-v2-daemon-and-host-Ollama-untouched-use-only-isolated-test-homes**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md. All native smoke actors used isolated test homes, the separately verified private runtime and private IPC. No VM ran.

**smoke: One final fixed-manifest installer/changed-daemon regression with matching fingerprints, bounded coordinator ownership and cleanup; preserve S2 long-file budgets.**

Reported by the builder, not run by the gate: **pass**. Evidence: Host run 7638b7d8-3141-4f58-b95f-1ab8501c8949 prepared.json, results.json and cleanup.json. 164 pass across 35 files, both fingerprints match and all 44 admitted child handles have close and disposal records. docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S004/evidence/t12.md. Prepared and independently recomputed fingerprints are recorded in t12-fingerprint-verification.json beside t12.md and in the run workspace.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/installer/__tests__/install-retry.test.ts` | 0 | 3 | 1.5 s |  |
| `src/installer/__tests__/lifecycle-activation.test.ts` | 0 | 5 | 74.6 s |  |
