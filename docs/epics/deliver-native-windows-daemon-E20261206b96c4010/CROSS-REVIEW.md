# Windows daemon through WSL — design cross-review

Reviewed 2026-12-06 against repository baseline `b255b46b3c18b8c091c609661a90114b84b10172`.

**Recommendation: revise before approval or planning.** The set has four HIGH findings and three MED findings. The intended architecture is consistent at the principle/ownership level, but the current operational contracts do not yet compose into a complete installation, execution, recovery and qualification path.

This is an author cross-review requested in chat, supported by source inspection and fresh analyzer queries. It is not an independent reviewer signoff or an automated review result. The automated design/code review endpoints are unavailable and were not invoked. No lifecycle artifact, approval, implementation or old cleanup task was changed by this review.

## Scope and evidence

The review covers approved DEF r2 and HLD r2, plus all eight pending LLDs: S1–S4 r1, S5–S7 r2 and S8 r1. Exact lifecycle content hashes and file hashes are recorded in [cross-review evidence](evidence/cross-review-2026-12-06.json). Findings apply to those versions; later revisions require reassessment.

I traced producer/consumer boundaries, normal and interrupted state transitions, admission, ownership, error decoding, both IDE clients, source/managed installation lanes and delivery publication. Fresh analyzer results were supplemented with direct source reads and text searches because the indexed graph does not establish complete call-site coverage. Code checks concentrated on source control versus launch, retained actor commit/closure, IPC adapter seams and actual workflow approval/completion ordering.

The earlier [structural self-check](evidence/design-set-self-check-2026-12-06.json) remains evidence for canonical integrity, HLD anchoring, ownership declarations, 31 acceptance mappings, 47 proposed proving-test titles and 11 generated/rendered Story visuals. Those checks did not establish semantic consistency. This review inspected structured design content and referenced the prior visual QA; it did not independently rerender all companions. Proposed proving tests have not been executed.

## Findings

### XR-01 — HIGH: control admission requires the daemon that control must install or start

**Affected:** S1, S3, S5, S6 and S7; shared contracts sc1/sc2/sc4/sc6.

**Evidence:** [S3](S003/LLD.md) lines 144–147 require a committed binding, authenticated selected release/runtime and retained actual Unix peer for `WslTransportSession`. Its §3.3, line 175, requires verification against the retained expected daemon actor before protected writes. These requirements are not restricted to daemon RPC. [S5](S005/LLD.md) line 97 sends every sc6 command through admitted sc4 control mode; line 128 includes setup. [S6](S006/LLD.md) lines 59/96 and [S7](S007/LLD.md) lines 86/105 require a positively verified absent installation before setup.

**Failure path:** a selected, otherwise supported WSL environment has no installation/daemon, or an existing installation is stopped with no daemon socket. A control session cannot satisfy the daemon-peer prerequisite, so it cannot obtain authoritative status, install or start. The same problem affects recovery after an interrupted startup. Merely dropping peer verification would create an authentication hole.

Current code already distinguishes controller access from daemon launch: `src/shared/source-routing.ts:59` resolves a controller using selected/active/legacy authority, while `resolveSourceLaunch` at line 75 separately refuses an active transaction. The WSL design needs an equally explicit distinction.

**Required correction:** S3 must define an admission table by mode and installation state. Specify a trusted pre-install/status/enrollment route and a stopped/recovery controller route, including their authenticated bootstrap/runtime authority, allowed messages and profile-to-installation transition. Keep actual daemon-peer verification mandatory whenever the session sends daemon application requests. S1 and S5 must agree on who authenticates the installer before a selected installation exists; neither an arbitrary executable nor a caller-supplied installation id can supply that authority. S6/S7 consume the resulting status instead of inventing a bypass.

**Proving cases:** fresh environment without installation; enrolled but stopped installation; interrupted startup without a socket; replaced bootstrap/controller; wrong distribution/user; attempted RPC over pre-install control admission. Valid control must work without a daemon while substituted authority and premature application traffic refuse.

### XR-02 — HIGH: candidate execution and immutable qualification/promotion do not have a complete admission path

**Affected:** S1, S3, S5 and S8; sc2 and release-owned deployment policy.

**Evidence:** [S1](S001/LLD.md) line 238 includes qualification policy in `artifactFingerprint`, starts `public-enabled:false`, and says candidate-only probe authority is not accepted by installed entry points. Line 248 requires installed admission before launch/effects/imports; line 268 keeps public policy disabled until S8 qualification. [S3](S003/LLD.md) line 201 excludes qualification-only paths from public client traffic. [S8](S008/LLD.md) line 91 requires actual packaged candidate installation, all four gateway modes, full workload and both IDE clients. S8's structured sequence narrative, `.insrc/artifacts/LLD-b96c401021db48d8-s8.json:595`, requires final policy/candidate bytes before measurement and rejects a post-test policy edit.

**Failure path:** ordinary installed paths refuse the disabled candidate. The described exception authorizes isolated probes, not the complete installed product path needed for delivery proof. Enabling policy afterward changes a fingerprinted input and invalidates that proof. The designs do not specify how the exact measured bytes pass from full isolated qualification into production admission without this cycle. The statements that qualification and production use different trust roles are sound but do not themselves define that transition.

**Required correction:** agree on an explicit end-to-end candidate admission authority covering installation, guarded daemon/client entry points and all gateway modes in an isolated qualification installation. Define its authenticated role, fixture/namespace scope and prohibition on production use. Specify a non-circular evidence subject and promotion mechanism: for example, immutable measured policy/program bytes plus a separately authenticated activation grant referencing complete evidence, rather than editing a measured enablement flag. Define exactly which signed objects and fingerprints change on promotion and why the execution proof still applies. Do not introduce an environment-variable bypass or let evidence assertions act as activation authority.

**Proving cases:** isolated full packaged journey succeeds with production still denied; candidate authority cannot target user stores/production; final promotion accepts the exact measured subject; changed policy/output, wrong role/channel or incomplete evidence refuses. A probe-only success cannot satisfy the full journey.

### XR-03 — HIGH: sc6 cannot express the status and operation inspection its consumers require

**Affected:** S5 producer, S3/S6/S7 consumers; sc6.

**Evidence:** [S5](S005/LLD.md) lines 49 and 67–78 expose a command union and `WslControlOutcomeV1`. The outcome contains command success/refusal/recovery, running **intent**, optional active fingerprint and actor closure. It contains neither authoritative installation presence nor observed daemon state. [S6](S006/LLD.md) lines 59/96 specifically require a verified sc6 status of **absent**; [S7](S007/LLD.md) line 105 requires the same positive distinction. S5 lines 119/173, S3 line 184 and both clients require read-only inspection of an earlier operation after an uncertain write. S5's input description at line 184 supplies no target-operation query or result schema.

**Failure path:** clients cannot distinguish absent from stopped/unavailable/recovery using the declared outcome. Inferring absence from a missing active fingerprint or `runningIntent:'stopped'` would violate their own setup rules. After an update response is lost, an unspecified lookup also cannot distinguish pending, completed, unknown or an outcome for a different operation. Current `src/shared/source-routing.ts:101` reads and compares the current store outcome; that is not an arbitrary historical-operation lookup contract.

**Required correction:** S5 must publish tagged request/result contracts for read-only installation status and operation inspection. Distinguish presence, actual availability/running observation, unresolved state and intended state without fabricating observations. Define target operation id, installation/context, canonical input digest matching, pending/completed/not-found-or-unprovable results, retention rules and idempotency after restart. Preserve source journal V1 semantics; explicitly own any additional retained lookup/index needed. Define queries through authenticated control authority, with no Windows-side journal/store access. Update both IDE projections and S3 decoding against the same schema.

**Proving cases:** positively absent versus unreachable/stopped/recovery; lost reply followed by another operation; query across controller restart; same id/different input; expired or absent receipt; no automatic reinstall or mutation replay for any uncertain result.

### XR-04 — HIGH: post-approval publication has no specified hold in the real completion path

**Affected:** S8 and workflow lifecycle integration.

**Evidence:** [S8](S008/LLD.md) line 99 requires the actual current S8 BUILD approval before final handoff publication, promises a tracked completion/attachment path, and withholds delivery signoff on publication failure. Its error path at line 157 also withholds completion. Current `src/workflow/gates.ts:1214` calls `completeIfRolledUp`, and lines 1275–1278 run that completion immediately after approval. The supplied hold is `signoffHoldsCompletion`; `src/workflow/team/signoff.ts:345` returns false without team policy and otherwise checks configured artifact signoffs, not a WSL handoff receipt. `src/workflow/artifact-core/lifecycle-service.ts:310` reports signoff/BUILD/Task holds but has no delivery-publication condition. The `afterBuildApproval` option is declared/forwarded in gates.ts, but the source search found no invocation; it is not an available finalization callback.

**Failure path:** when the ordinary roll-up conditions pass and no applicable team signoff hold exists, approving S8 BUILD can complete the Story/Epic before final publication runs. A later finalizer failure leaves a completed delivery unit with only preview evidence. Calling a script “tracked completion” does not establish a lifecycle hold or retry path.

**Required correction:** specify a supported, owned completion/signoff integration before BUILD approval: an explicit hold or governed delivery unit whose successful publication is required for delivery completion. Define who invokes the finalizer after approval, durable pending/published state, receipt attachment, restart/retry and idempotent hold release. If existing team signoff is chosen, specify its required policy and how it is bound to publication; do not assume it is universally enabled. Any required workflow change must be explicitly tracked, and human artifact approval must remain separate from publication. Alternatively, explicitly model Story completion and later delivery completion as different units with truthful downstream gates.

**Proving cases:** exercise the real approval/roll-up path with publication failure, process loss, duplicate finalization and stale BUILD revision. The delivery unit must remain incomplete until the exact current handoff is durably published; a successful retry completes once without auto-approval or duplicate release actions.

### XR-05 — MED: persistent daemon ownership is not separated from control-session drain

**Affected:** S2, S3 and S5; sc3/sc4 lifecycle.

**Evidence:** [S2](S002/LLD.md) line 134 closes an operation only after root/children/pipe/request closure. [S3](S003/LLD.md) line 184 ties one session to one S2 operation and drains it on host loss/EOF. [S5](S005/LLD.md) line 108 grants startup, verifies readiness, publishes the durable outcome and then releases/settles, but does not define the transition that retains a deliberately running daemon after its initiating control session ends. The managed WSL controller is new. The reusable source implementation has an explicit boundary: `src/daemon/source-transaction-host.ts:197` calls `actor.commit()` for a live committed/restored actor; `src/shared/source-actor-client.ts:265` implements that native COMMIT.

**Risk:** treating the long-lived daemon as request-owned can stop it on ordinary adapter disposal; detaching it informally to prevent that can lose the retained owner/recovery proof. This is a missing cross-story transition, not evidence that the existing source implementation lacks commit support.

**Required correction:** distinguish request/gateway, transaction/updater and persistent installation-supervisor lifetimes. Specify the retained ownership commit/settlement boundary, durable record ordering, who remains responsible for daemon descendants, and how EOF/cancel behaves before and after commit. Map source reuse and the new managed controller to the same observable rules. This must not transfer connection-bound leases to a new peer on reconnect.

**Proving cases:** normal `start`/running `update` followed by host session close leaves the daemon correctly owned and running; stopped intent stays stopped; kill the launcher/controller at every handoff boundary; cancel before commit drains only the accepted scope; recovery retains a unique owner and connection leases remain non-transferable.

### XR-06 — MED: prescribed gateway failures do not fit the shared closed schema

**Affected:** S1/S3/S5 producers and S6/S7 error projections; sc4.

**Evidence:** [S3](S003/LLD.md) line 106 permits exactly six `WslGatewayFailureV1.code` values. Line 167 nevertheless requires `terminal-required`, which is outside that union. The strict-codec/golden-vector rules reject unknown values. S1/S5 also prescribe detailed refusal/recovery causes, while the transport-to-client mapping of those causes versus sc6 durable outcomes is not defined.

**Failure path:** a redirected terminal either emits a frame a conforming decoder rejects, silently collapses the intended actionable result into another error, or causes Node/JVM adapters to add different private extensions. Recovery versus unavailable distinctions can likewise be lost if each consumer independently maps the producer's diagnostic vocabulary.

**Required correction:** S3 owns one closed, versioned failure registry and explicit mappings from admission/protocol/controller failures. Include a valid representation of terminal-required and retain the cause needed for truthful setup/recovery UI. Specify which failures occur before application delivery and which are durable sc6 command outcomes. Preserve conservative `requestWritten` semantics. Amend the HLD contract if its shared union changes and regenerate all consumer vectors.

**Proving cases:** independent Node and JVM decoders accept every legitimate producer failure and reject undeclared ones; redirected terminal is actionable; unavailable/unqualified/recovery never becomes absent or success; no error path loses possible-write uncertainty.

### XR-07 — MED: the shared gateway has records but not a complete adapter/wire contract

**Affected:** S3 producer, S5/S6/S7 consumers; sc4.

**Evidence:** [S3](S003/LLD.md) lines 131–135 define `WslTransportSession` as binding, hello and lifetime records only. Line 158 fixes the hello framing, but not an exact host admission request schema; line 238 names tagged terminal data/resize/signal/EOF messages without defining the tags, payload encodings, limits or ordering. [S6](S006/LLD.md) line 96 requires a shared **sc4 session factory**; its signature/channel operations are absent. S7 must independently implement the same protocol in JVM assets. Existing `src/shared/ipc-client.ts:66` and `:186` accept a `() => Socket` connect seam and send on its connect event; a child-process pipe is not already that interface.

**Risk:** S3, S6 and S7 can individually satisfy their prose while disagreeing about open/admit, readiness, read/write/drain, cancellation and terminal framing. The same hello schema alone does not prove transport compatibility. S3 may use a private generic stream adapter as intended, but its producer/consumer port must be specified before independent branches implement it.

**Required correction:** publish the exact shared factory/transport port (or a precisely qualified Socket-compatible adapter), admission input and mode-specific wire schemas. Define close/await-closed and uncertainty behavior, stream readiness, queue/size limits, terminal encoding/resize units/signal allowlist, control-message correlation and invalid-transition handling. S5 supplies the concrete sc6 messages from XR-03; S6/S7 consume versioned S3 assets without maintaining client-owned protocol variants. Private implementation classes need not become public APIs.

**Proving cases:** Node/JVM cross-decoding of byte-exact admission/terminal/control vectors, fragmented and malformed inputs, Unicode and resizing, backpressure, EOF/cancel races, immediate child exit and no application write before successful admission. Exercise existing RPC/stream methods over the chosen adapter seam.

## Cross-story disposition

| Boundary | Assessment | Required follow-through |
| --- | --- | --- |
| DEF → HLD → eight LLD scopes | Story dependencies, contract owners and acceptance references are structurally aligned. | Preserve anchors while revising shared contracts; approved HLD changes require governed revision and human approval. |
| S1 → S2 identity/evidence | Both require the same immutable profile/installation/UID/boot context; serialized PID fields do not become capabilities. | Retain these rules while adding pre-install/candidate admission (XR-01/02). |
| S2 → S3 → S5 ownership | Exact native peer/actor authority and guarded unresolved state agree. Persistent lifetime handoff is incomplete. | XR-01/05/07. |
| S3/S5 → S6/S7 clients | Both IDEs agree on explicit context, no default distro, no false absence, fresh reconnect and no mutation replay. Required shared operations/results are incomplete. | XR-03/06/07; both client designs must be refreshed together. |
| S4 repository/storage → clients | Canonical Linux identity, declared locator translation, daemon-only stores and repo.add registration agree; no additional conflict identified. | Preserve sc5 and exercise both real execution-host cases after implementation. |
| S1/S4/S5 → S8 delivery | Exact evidence subject, no skipped required cases, source/managed separation and serial CLI/Ollama provider rules agree. Admission/promotion and completion ordering remain unresolved. | XR-02/04. |
| S8 → managed-temp T7 | All reviewed documents keep destructive cleanup unqualified and require governed reconciliation of native Windows/NTFS wording. | Keep T7 blocked; do not relabel WSL/ext4 as NTFS or change historical rangeBase. |
| Shared paths → Linux/macOS | Regression intent is consistent; Darwin installer is explicitly not treated as a Linux managed adapter. | Execute appropriate regressions against actual changed outputs later; design statements are not regression results. |

## Correction order and review limits

Resolve the shared architecture first: admission by mode/state, full candidate authority and promotion, control read-side schemas, persistent ownership handoff, then the complete gateway port/error/wire contract. Reconcile S8 finalization with actual lifecycle behavior. Amend HLD shared contracts where necessary, revise affected LLDs and their structured visual sources through the governed workflow, regenerate companions and repeat the cross-review before presenting the revised batch for human approval. S4 has no independent finding, but its entry/admission assumptions and acceptance mappings must be checked against the revised shared contracts.

Native feasibility remains **could not verify**. The exact Windows/WSL/kernel/distribution/user/filesystem/toolchain baseline has not been inventoried or qualified. No Windows/WSL suite, packaged IDE journey, PTY experiment, destructive cleanup, source build or code test was run for this review. Neither another Linux VM nor structural schema checks can establish that native evidence. This limitation is separate from the concrete design conflicts above.

Review actions changed only this supporting report, its evidence record and the supporting design index. All ten reviewed artifact files, their Markdown documents and generated companions were checked for unchanged hashes; the eight LLDs remain drafts and DEF/HLD approval records remain unchanged. No commits or pushes were made.
