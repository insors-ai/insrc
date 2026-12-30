<!-- insrc:artifact ISSUE-e6fe1bd40fa2d434 -->

# End records whose content was written outside the store, and empty Epic records

## Reproduction

Observed on 2026-12-30 in this repository.

1. LLD-a9c381c41406d482-s1 is a draft whose head file holds revision 2, written by commit dfc439a5d with no change-log entry; its log's last entry is the approval of revision 1. `insrc_present({documents:['LLD-a9c381c41406d482-s1']})` lists it presented with a headDigests entry. `insrc_workflow_end({artifactPath:'LLD-a9c381c41406d482-s1', op:'supersede', supersededBy:'STORY-e1bfe4a4e63b6e95-s6', reason, expectedHeadHash})` is refused: `workflow.end: LifecycleConflictError: LLD-a9c381c41406d482-s1 is in conflict (head-ahead-of-log); a person has to resolve it before this can proceed`. Approving the same record would succeed, because approval adopts the outside write; `insrc_workflow_correct` refuses it too (it only repairs a hash mismatch). So the record can be approved but never withdrawn or superseded.

2. EPIC-a9c381c41406d482 is a draft Epic record the tracker created (workflow 'define', empty body, no document page). `insrc_present({documents:['EPIC-a9c381c41406d482']})` answers it notPending with no headDigests entry, so `insrc_workflow_end`, which needs that fingerprint, cannot be called for it.

Expected: both records can be ended, with the user's yes, after insrc_present has shown them.

## Root cause

(1) The lifecycle service adopts a head that is one content change past its change log (logs it as an 'adopted' update, then applies the operation) only for the operations in INTEGRITY_CHECKED, which lists approve, review and complete (src/workflow/artifact-core/lifecycle-service.ts:69; adoption at src/workflow/artifact-core/lifecycle-service.ts:110-116 and adoptionOf at src/workflow/artifact-core/lifecycle-service.ts:360). withdraw and supersede are head-bound (HEAD_BOUND, src/workflow/artifact-core/lifecycle-service.ts:71) but not integrity-checked there, so the store's own integrity check refuses them with LifecycleConflictError (src/workflow/artifact-core/store.ts:318). Story e1bfe4a4 s1's LLD told the caller to repair such a conflict with insrc_workflow_correct first, but correct deliberately refuses head-ahead-of-log (src/workflow/artifact-core/lifecycle-service.ts:119-150). (2) insrc_present resolves names against the pending list and its fallbacks (src/mcp/server.ts:1849). The pending list holds only approvable kinds (PENDING_KINDS, src/workflow/pending.ts:54), which correctly excludes Epic and Story unit records, and no fallback lists an open unit record, so it gets no fingerprint and the end call (ENDABLE statuses, src/daemon/workflow-end.ts:51) is never reachable for it.

## Fix intent

Ending a record whose content was written outside the store works the way approving it already does: withdraw and supersede adopt a head that is exactly one content change past its log (the adoption is logged, then the record is ended), still bound to the fingerprint insrc_present returned and still refused for any other integrity conflict (a hash mismatch, a log ahead of its head, a revision number raised by hand). insrc_present lists an open Epic or Story unit record that is named explicitly in a separate endable listing with its fingerprint, never as presented or approvable, so insrc_workflow_end can end it with the user's yes. Nothing else about approval, correction or the pending list changes.

## Citations

- **[[c1]]** `code` `src/workflow/artifact-core/lifecycle-service.ts:69` — "const INTEGRITY_CHECKED: readonly Operation[] = ['approve', 'review', 'complete'];"
- **[[c2]]** `code` `src/workflow/artifact-core/lifecycle-service.ts:360` — "private adoptionOf(head: { readonly lifecycle: Lifecycle }, changeLog: readonly ChangeLogEntry[]): ChangeLogEntry | undefined {"
- **[[c3]]** `code` `src/workflow/artifact-core/store.ts:318` — "if (!integrity.ok && integrity.reason !== 'head-ahead-of-log') throw new LifecycleConflictError(a.id, integrity.reason);"
- **[[c4]]** `code` `src/workflow/pending.ts:54` — "export const PENDING_KINDS = ['SPEC', 'DEF', 'HLD', 'LLD', 'PLAN', 'ISSUE', 'BUILD', 'CR', 'EXT', 'AMD'] as const;"
- **[[c5]]** `code` `src/daemon/workflow-end.ts:51` — "export const ENDABLE: readonly Status[] = ['draft', 'pending-review', 'rejected'];"
- **[[c6]]** `code` `src/mcp/server.ts:1849` — "const notPending = leftover.filter((n) => !Object.hasOwn(revisionDigests, n) && !Object.hasOwn(driftDigests, n));"
- **[[c7]]** `prior-artifact` `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S001/LLD.md` — "Return { error: '<method>: <reason>' } without writing; the record must first be repaired with insrc_workflow_correct."
- **[[c8]]** `stakeholder` `user, 2026-12-30: "yes, triage it as a bugfix now"`
