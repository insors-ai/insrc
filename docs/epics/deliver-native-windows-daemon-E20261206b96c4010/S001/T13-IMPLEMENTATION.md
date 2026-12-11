# T13 — daemon admission before application imports

The public `out/daemon/index.js` is a thin entry that composes S1 admission before
dynamically importing `main.js`. The original daemon body is byte-for-byte
preserved except one import and two shutdown/startup-failure calls that fence
queued WSL worker starts. IPC methods/payloads, registry membership, store-owner
declarations and native lifecycle/lock-loss shutdown logic are unchanged.
Native Linux/macOS retain the original body path. Native Windows and other
unsupported backend platforms refuse before the body; Windows uses WSL.

Cold installed admission authenticates the code inventory and the exact owned
Node path/bytes before importing the fixed factory. Application Node must match
the official authenticated bootstrap distribution. The genuine returned lease
must also match the requested operation. Caller flags, alternate Node paths and
serialized owner claims cannot provide these checks.

## In-process context and workers

| Relationship | Implementation and scope |
| --- | --- |
| Public daemon entry → application body | Dynamic import only after enrolled qualification/production admission; public entry filename retained. |
| One application entry → one retained lease per thread | Genuine lease remains available for application callbacks; narrow AsyncLocalStorage scopes still take precedence. |
| Lease → path accessor | Accessor checks private genuine-lease membership; pre-existing Node MessagePorts can use its bound state even though their callbacks do not inherit a later AsyncLocalStorage.run. |
| Natural application completion → owner closure | beforeExit closes the in-process pins once. Existing fatal/SIGKILL paths gain no native exit hook or external persistent process owner. |
| Central launcher → fixed worker bootstrap → worker body | Each WSL worker independently admits before importing a fixed allowlisted compiled body. Worker data supplies neither root/runtime nor admission. Missing compiled WSL entries refuse before source-loader fallback; native source development behavior stays unchanged. |
| Queued WSL starts → existing supervisor ownership | Starts serialize through readiness to avoid racing the same authority floor. Central shutdown/failure fences queued starts before existing worker drain; actual created workers keep existing tracking/reclaim. |

This implements the approved S1 entry boundaries. No S2 persistent owner, S3
transport, S5 lane controller, new writable product format or public IPC schema
is introduced. The internal relationships follow the existing S1 admission to
application/component boundary; no lifecycle companion was manually patched.

## Evidence and limits

[Development evidence](../evidence/s1-t13-daemon-entry-development-2026-12-08.json)
retains hashes, logs, baseline reproduction and all coordinator closure receipts.
The final run `c50ed591-ed6f-46f3-86cd-1ac23760495d` passes 17 cases with no skips:
six direct daemon cases, six T12 entry regressions and five existing central
worker/session/shared-state/artifact-authority checks. Coordinator build and
typecheck pass. All owned test children are confirmed closed.

Execution probes use actual compiled entry/main module loading, genuine signed
fixture grants and S1 floors, owned official Node, a real native fs-ext load,
private file-open sentinels and actual worker/MessagePort callbacks. The six
cases cover unprepared refusal, unsupported-platform refusal, post-admission
native/store/callback execution, actual production dependency-graph ordering,
worker admission/serialization/source-fallback/shutdown refusal and a genuine
lease returned for the wrong operation. Host/artifact observation ports remain
modeled, with fixture-main/runtime measurement; none of this is live Windows or
complete product native qualification. The win32 policy probe models the
platform property, not Windows APIs.

Six additional native regression files completed 34 passing cases in the earlier
batch: schema migration, settings/cache, repo settings, park-offer registration,
worker supervision and store-health shutdown. That overall batch is explicitly
incomplete: the standalone worker-store fixture failed its unchanged TypeScript
worker import and remained open. Normal coordinator SIGINT closed its actors.
An isolated owned worker reproduces the same missing config/store.js import
with fixture bytes identical to baseline `4e9f9fda9`. This is retained as
unavailable/incomplete coverage, not a pass. The later central-launcher worker
suites pass. A search hit for ISSUE-f442f10bd21284a5 was a different startup issue;
no claim is made that the fixture failure was already tracked or fixed.

[Analysis evidence](../evidence/s1-t13-analysis-development-2026-12-08.json)
retains narrow file/import/caller probes and their incomplete graph limits.
Direct source reads cross-check all central launcher call sites and the single
application new-Worker constructor. Broad capability and a queued probe timed
out; no result was invented. The daemon was restored through its existing
installed detached CLI start helper, without rebuilding it or changing VMs.
The prior shell-started process exit cause was not established or patched.

Actual Windows/WSL enrollment/native qualification and affected macOS evidence
remain T15-T17. No production activation, delivery receipt or human BUILD
approval is claimed. S1 BUILD remains pending all 17 tasks.

The [registered T13 gate](../evidence/s1-t13-registered-gate-2026-12-08.json)
passes all acceptance checks, typecheck and all six required cases without skips.
No partial BUILD was presented or approved.
