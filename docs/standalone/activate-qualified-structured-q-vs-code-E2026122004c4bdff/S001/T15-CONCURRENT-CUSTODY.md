# T15 — Concurrent import custody

Two actual owned Node profile processes open one genuinely published disposable generation through separate native profile registrations. They observe their own PID/start identity, maintain native presence, and use the real SQLite queue, migration actions and asynchronous file preparer. Private IPC controls the fixture; no browser-supplied owner or fake provider qualification grants authority.

The first required case verifies imported ordinary/retry/resend/attach refusal, shared capacity six, same-session FIFO and no overlapping claims. Two profile requests enter native claim transactions without awaiting one another and compete for the final capacity slot; exactly one wins. An independent tool approval remains local to its profile. Native head synchronization is held open after acceptance: a competing live profile cannot steal the operation, and an actual rejected observer timeout followed by an explicit retry joins the single accepted preparation without releasing custody. After the owned preparer actually closes, an explicit continuation commits once. Duplicate completion reopens the exact receipt; stale old selection/actions refuse.

The second required case verifies attempted work cannot use the never-started Resume route. Resend requires its exact warning confirmation and produces a fresh manual context without the historical session handle or tool grants. Source-row corruption and destination-head drift during awaited preparation refuse commit and preserve original import receipts and source head bytes. An already-open profile may retain cached preview text; action admission still rejects it, and a reopened profile marks changed source rows unavailable. These are deliberate negative native corruption fixtures, not supported production write paths.

## Recovery correction and relationships

The fixture found that an uncommitted transfer reclaimed by another profile kept its original private destination. The new owner could commit queue rows but could not open that destination through its own store. On positive native proof that the previous owner departed, a different profile now allocates a new native destination and epoch, using the same immutable selected source rows. Same-profile recovery retains its original destination. Committed receipts remain immutable.

| Relationship | Ownership and cardinality |
| --- | --- |
| Recovery operation → committed destination | Zero or one; committed receipt is idempotent and never redirected. |
| Recovery operation → active uncommitted destination | One; the current native profile owns its private session root. A live owner cannot be replaced. |
| Recovery operation → abandoned private staging | Zero or more retained IDs; no execution authority. Native `meta` entries record the old ID/root and operation before changing the active destination in the same SQLite transaction. |
| Retention inventory → staged files/attachments | Retention pins protect abandoned IDs after final commit. Queue rows, active transfer pins and retained staging are observed in one SQLite read transaction; missing/corrupt evidence refuses deletion. |

The closed version-1 retained record uses existing native queue metadata, with no public payload or SQL schema change. The inventory is bounded at 512 abandoned destinations per queue; another cross-profile handoff refuses at the bound without truncating history. There is no automatic retirement or deletion of abandoned staging. A separate explicit evidence disposition remains necessary. Native coverage is refreshed at reservation/commit verification so a profile registered after another connection opened is not incorrectly rejected.

The original profile's provisional head is checked byte-for-byte after takeover, the replacement head is readable from the new profile, native eviction refuses the old ID, and only one transfer/committed receipt exists. No permissions, PIDs, old native context or historical grant becomes current authority.

## Evidence and scope

- Canonical run `a0cbbec8-df16-4c30-85eb-ebdb613376b1`: 12/12 across the new concurrency cases, existing import guards, migration recovery, transfer destination/ledger and native transfer crash/retention suites; complete results and confirmed cleanup.
- After the retention snapshot correction, run `ec875185-d47e-4671-a725-98805643dd4d`: 4/4 concurrency and ledger cases; complete results and confirmed cleanup.
- Root and extension no-emit typechecks passed. The canonical coordinator also builds and checks the selected runtime.
- `T15-CUSTODY-EVIDENCE.json` binds these results and the latest three retained native fixture roots. Actual owner-close records and namespace `waitpidECHILD` assertions prove owned child closure. Fixtures are private disk-backed domains outside the checkout; existing production chat/profile data is untouched.
- Reused import-guard cases cover ordinary, retry, review, Q&A dispatch and restart entrypoints, including zero adapter association/observation/run calls. These adapter counters are functional guard evidence; they do not claim a real vendor invocation. The actual `host.submitExternal` review route queues text, the worker poll leaves it held, and native claims refuse it with zero adapter calls. Actual CLI, browser/performance and installed Code qualification remain T16–T18.

No additional dependency, user setting, permission shortcut or automatic resend was introduced. This task evidence is not a release-catalog qualification or human BUILD approval.

## Acceptance coverage correction

The initial registered verdict rejected coverage despite passing tests: claims were sequential, review submission was not invoked, the timer did not retry, stale generation was missing, and the retained older writer was not exercised. The corrected native cases issue competing claims concurrently for one remaining slot; reject a real observer timeout and retry the accepted action while preparation remains held; reject a different generation target; call the real review entrypoint with an actual worker poll; and attempt both an old prepared UPDATE and a new INSERT through the pre-migration source connection after publication. Both older writes refuse and all original source rows remain identical. Review text is deliberately preserved as queued work while all execution/association/observation/permission counters remain zero.

Corrected canonical run `d0beeca9-5b57-45c9-823d-eccf4f3b2749` passed all six cases across concurrency/import guards/migration recovery, with complete results and confirmed cleanup. The preceding diagnostic run `2488e4a8-51d8-4bee-8644-66b6b7f320fb` failed an incorrect assertion that review text must be rejected; it is retained as a failure and is not qualification evidence. The expected behavior is to queue that text and refuse execution. No sibling Task document belongs to the corrected T15 commit.

## Unknown processing coverage

The second registered verdict accepted concurrent/dispatch and drift/older-writer checks, but rejected the retrying-only uncertainty fixture. The corrected required uncertainty case now imports an actual `processing` source row with no surviving owner receipt; both native profiles refuse claim/retry/ordinary resend/attach and inherit no lease. That row remains `processing`, not a fabricated failed/completed outcome. Only its warning-bound explicit new send creates a fresh manual context, and immutable receipts preserve the original processing state. Source and destination drift cases now both execute this processing history.

A separate processing source retains a historical presence/lease whose PID start identity is missing. Actual snapshot/staging preserves it, but publication refuses `unknown-writer-lifetime`; no active pointer appears, no lease becomes current, and source messages and leases remain unchanged. The historical PID is deliberately unverified fixture data, never native process proof. This refusal is required rather than bypassing the maintenance gate to obtain a published test fixture. Canonical run `d307e271-2c18-4d08-90f2-b2877b42a819` passed both required concurrency cases, including these branches, with complete results and confirmed cleanup.
