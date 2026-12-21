# T14 — Native preservation and crash qualification

Canonical run `730dd5ba-0f3c-4977-b486-b9cc7bcd0f73` passed all 24 cases across seven suites, with no fail/skip/cancel, complete result coverage and confirmed child closure. Root and extension no-emit typechecks passed. `T14-PRESERVATION-EVIDENCE.json` binds the final private fault manifests by bytes/hash; each manifest points to its retained private source, archive, stage, reached-operation receipt and independent cold-reader result.

## Reused boundaries and added observations

The graph inventory located existing snapshot/stage/publication/reconciliation, durable-manifest and owned-namespace helpers. Direct source/test inspection confirmed existing retirement/publication/abort atomic-file coverage and identified missing early backup/copy/staging observation points. This task extends those native implementations rather than adding a second migration path. No new dependency or UX is introduced.

Optional native function callbacks observe actual completed mkdir/write/copy/fsync and SQLite transition calls. They are not serialized, accepted as maintenance CLI arguments, or supplied through settings/webview messages. Snapshot, generation creation, stage, aliases and publication forward the same observation port. The established atomic metadata observer remains separate. Stalled zero-byte writes now refuse explicitly. The publication ordering regression independently checks both uncommitted and committed retirement visibility.

| Reached boundary family | SIGKILL/EIO points |
| --- | ---: |
| Snapshot directory, SQLite backup, streaming copies, manifest and snapshot metadata | 19 |
| Generation directory creation, staging directories/copies and native queue registration/import/sync | 18 |
| Imported guards and attachment aliases | 6 |
| Retained/stage/source synchronization | 6 |
| Staged/retired/published journals and active pointer, six actual atomic-file phases each | 24 |
| Stage/retirement and destination transaction/publication observations | 10 |
| **Total** | **83 points × 2 faults = 166 cases** |

A further seven ENOSPC cases exercise mid-copy, atomic-link, uncommitted/committed retirement, destination transaction and final publication boundaries. These are controlled native fault injections after the recorded operation, not claims that a real disk filled. SIGKILL is delivered only through the retained handle of the disposable actor after observing its actual PID/start identity and durable reached marker. The supervisor reports `waitpidECHILD`; each reader starts after verified actor close. The outer coordinator's 1,800,000 ms file budget preserves the native harness budget. No real provider is invoked or globally reconfigured.

## Cold invariants and recovery

Every source fixture contains genuine schema3 provenance without retroactive birth, exact queued/retrying rows, a draft, immutable Q&A decision bytes, an unsupported future head, output and independent attachments including a real multi-buffer blob. Historical decision data is explicitly fixture data; it does not claim current native execution/census proof. Every destination uses actual exclusive generation creation, registration and schema4 cutover.

Each independently launched cold reader verifies original source file bytes and typed SQL rows, truthful schema/birth provenance, SQLite snapshot integrity, every manifest-to-retained-item mapping, immutable active head/transcript bytes, unsupported read-only custody, native attachment alias content and initial execution holds. Old presence/leases/producer/continuation/control/permission authority is absent. The controller independently hashes retained snapshot/stage partial files before and after recovery; they cannot be silently repaired, normalized or deleted. Atomic partial/linked assertions inspect actual lengths, incomplete JSON and link counts, rather than accepting a named marker alone.

Before an authoritative staged journal, incomplete evidence cannot retire the source or publish a pointer. Resume refuses and retains all partial data. Two explicit fixture-operator retries prove the safe next step: a separately recorded fresh migration/generation revalidates and recopies the unchanged source, retains the abandoned import, and never adopts its directory or combines snapshots. This is a new explicit import, not a claim that an incomplete journal resumed. After a complete staged journal exists, recovery validates that same identity and resumes forward idempotently, including the uncommitted retirement and already-published-pointer/destination-commit windows. Retired schema3 source writers remain fenced. Abort and conflicting/used destination regressions remain covered by the existing offline suite.

Test cleanup closes owned actors but deliberately does not recursively remove the new matrix's raw recovery evidence, including failures. All roots are newly created private disk-backed fixture domains, with separate Git workspace identity, never real user queues or an existing profile. The evidence has no automatic retirement policy; later explicit disposition must retain anything still needed for recovery.

## Verification and limits

- Final native manifests: `preservation-matrix-KOD0j4` (166 cases), `preservation-cold-BQ8fbi` (7 cases).
- Existing snapshot, stage, publication, import-guard, offline-maintenance and installed policy regressions all passed with the new seams.
- Offline-maintenance coverage includes actual bundled plain-Node helper preparation, refusal of active/unknown writers without signals, and a genuine registered-source helper migration with actual helper-byte binding.
- Initial full run `1ec223a6-bd0c-45e0-ae74-e9539ee302a6` completed the matrix successfully but failed the publication regression's obsolete six-point expectation. That assertion was updated to the ten observed points, preserving independent transactional visibility checks; the final complete run above passed.
- Targeted cold-reader diagnostics `568b2991-31ef-45e5-9338-b86b222c62c7` and `162debab-8408-4c6c-a3e5-6ab5587cbcfb` also passed; the final full run is the qualification basis.

This proves reached process-crash and injected I/O behavior at the declared transitions, not physical hardware power-loss behavior or an unobserved instant inside SQLite C. It does not qualify live CLI continuation, browser/performance, installed Code or actual user migration. Those remain later tasks and operational gates. No new user-input or approval flow, or unrelated production behavior, was added.
