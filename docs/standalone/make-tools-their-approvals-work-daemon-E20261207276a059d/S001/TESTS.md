<!-- insrc:artifact TESTS-276a059d4e2e93fa-s1 -->

# Tests: 276a059d4e2e93fa s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 16 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

## t1

Run at 2026-12-08T05:07:38.296Z on commit `6c487ec8e`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: tools.call of git_status and file_read succeeds on a session worker and on the unattributed worker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | tools.call of git_status and file_read succeeds on a session worker and on the unattributed worker | `src/daemon/threads/__tests__/worker-tools.test.ts` |

**integration: A session worker and the shared-state worker report the same tool ids, rules and driver kinds as the main-thread registration**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A session worker and the shared-state worker report the same tool ids, rules and driver kinds as the main-thread registration | `src/daemon/threads/__tests__/worker-tools.test.ts` |

**integration: A file-based database tool answers on a session worker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A file-based database tool answers on a session worker | `src/daemon/threads/__tests__/worker-tools.test.ts` |

**integration: A successful git_push from a worker runs the tracker refresh rule**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A successful git_push from a worker runs the tracker refresh rule | `src/daemon/threads/__tests__/worker-tools.test.ts` |

**unit: The start-up function is imported only by the main thread entry and the session worker entry**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | The start-up function is imported only by the main thread entry and the session worker entry | `src/daemon/threads/__tests__/worker-tools.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/threads/__tests__/worker-tools.test.ts` | 0 | 5 | 5.8 s |  |

## t2

Run at 2026-12-08T05:11:18.092Z on commit `826f4d0af`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: The proxy resolves the broker's outcome and never rejects**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | The proxy resolves the broker's outcome and never rejects | `src/daemon/threads/__tests__/approval-hub.test.ts` |

**unit: A closed channel resolves 'no-client'**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A closed channel resolves 'no-client' | `src/daemon/threads/__tests__/approval-hub.test.ts` |

**unit: Abort before the reply sends cancel, and a cancel ahead of its ask still cancels**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Abort before the reply sends cancel, and a cancel ahead of its ask still cancels | `src/daemon/threads/__tests__/approval-hub.test.ts` |

**unit: Reclaiming a channel cancels only that channel's requests**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Reclaiming a channel cancels only that channel's requests | `src/daemon/threads/__tests__/approval-hub.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/threads/__tests__/approval-hub.test.ts` | 0 | 5 | 0.5 s |  |

## t3

Run at 2026-12-07T11:59:39.477Z on commit `014344b70`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Client A subscribes, client B deletes a tag: A is asked, approve deletes it, decline leaves it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Client A subscribes, client B deletes a tag: A is asked, approve deletes it, decline leaves it | `src/daemon/threads/__tests__/worker-approvals.test.ts` |

**integration: With no subscriber B is denied as 'no-client' and the tag remains**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | With no subscriber B is denied as 'no-client' and the tag remains | `src/daemon/threads/__tests__/worker-approvals.test.ts` |

**integration: Closing B's call, and terminating B's worker, each send A a cancel frame**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Closing B's call, and terminating B's worker, each send A a cancel frame | `src/daemon/threads/__tests__/worker-approvals.test.ts` |

**integration: A client subscribing while B waits gets the request replayed; a second answer is not accepted**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A client subscribing while B waits gets the request replayed; a second answer is not accepted | `src/daemon/threads/__tests__/worker-approvals.test.ts` |

**integration: Subscribing starts no session worker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Subscribing starts no session worker | `src/daemon/threads/__tests__/worker-approvals.test.ts` |

**unit: approval.subscribe and approval.answer are main-thread methods**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | approval.subscribe and approval.answer are main-thread methods | `src/daemon/threads/__tests__/worker-approvals.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/threads/__tests__/worker-approvals.test.ts` | 0 | 6 | 4.7 s |  |

## t4

Run at 2026-12-08T05:05:35.936Z on commit `b18a87c3a`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: The module-state inventory reports nothing new, with no PROVISIONAL entry under src/daemon/approval.ts or src/daemon/tools**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | The module-state inventory reports nothing new, with no PROVISIONAL entry under src/daemon/approval.ts or src/daemon/tools | `src/daemon/threads/__tests__/module-state-inventory-tools.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/threads/__tests__/module-state-inventory-tools.test.ts` | 0 | 1 | 4 s |  |

## t5

Run at 2026-12-07T14:01:18.071Z on commit `e224c3b9d`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: On a built daemon in a temporary HOME, tools.call of git_status answers success**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-smoke.txt, produced by smoke-daemon.mjs beside it

**smoke: On that daemon, a delete of a throwaway tag from one client prompts a second subscribed client**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-smoke.txt, produced by smoke-daemon.mjs beside it

**smoke: Time to start a session worker, recorded before and after**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-end-to-end.md (after) and worker-start-time.md (before): 444-447 ms before, 835-851 ms after
