# T12 — installed shell and runtime admission

T12 gates the existing public shell names before source absence, bootstrap
runtime fallback, runtime selection, package/build commands, protected dispatch
and controller log creation. Unprepared WSL installations refuse; inherited
flags, owner PIDs, file descriptors, alternate homes and MODE=bootstrap never
supply application authority. The independent fixed T9 installer utility remains
available without a daemon or selected application payload.

A private installer build API prepares a separate installation with an inline
Python bootstrap, fixed Node metadata owner and authenticated code inventory.
It reuses official archive extraction/inventory verification for its bootstrap
Node. The bootstrap verifies the entire runtime before executing it. The core
pins both the installer public key and the exact non-core payload digest; the
sealed shell bootstrap independently pins the complete inventory including the
core. No runtime factory path, key, command or signing service is exposed.

The factory composes the existing S1 verifier, live observation, artifact owner,
enrollment and floor stores. Only an enrolled qualification/production decision
creates a genuine in-process entry lease; an installer grant cannot. Each
boundary rechecks actual trust/artifacts/context and retains the initial boot.
Closing invalidates the lease before closing its owner. Missing or uncertain
state is fatal rather than absence/retry.

| Relationship | Ownership and compatibility |
| --- | --- |
| Entry lease → installation scopes | One lease owns 1–16 distinct canonical roots with their exact runtime/toolchain; source candidate/prior roots need separate scopes. |
| Entry lease → enrolled state | One exact binding supplies private state; qualification logs stay inside that state root. |
| Shell → metadata owner | One owned private pipe pair, bounded fixed commands, no caller-supplied admission token; actual child wait and ECHILD precede CLOSED. |
| Source route → existing source owner | Existing resolveSourceLaunch/resolveSourceControl retain selection, recovery and rollback authority; metadata owner checks the returned runtime/root against its admitted scope before shell dispatch. |
| Application → paths context | Genuine lease installs scoped paths; module import alone does not initialize user state or introduce a floor-lock initialization cycle. |

Native Linux/macOS use the original runtime and source-selection branches.
There is no new release selector, Windows gateway, lane controller or IDE work.
Direct daemon/CLI/MCP/recovery body gates remain the immediately dependent
T13/T14 tasks; T12 does not claim those later tasks complete.

## Validation and limitations

[Retained evidence](../evidence/s1-t12-installed-entry-development-2026-12-08.json)
contains source hashes, coordinator results, logs, closure and a baseline
comparison. Final focused run `2b882d40-7116-47b0-bb68-05d97fe861c4` passes
all five required WSL entry cases, three native CLI cases and three typed
owned-runtime cases. One Darwin-only CLI case is skipped on this Linux host.
The coordinator build/typecheck passes and cleanup is confirmed.

The WSL cases exercise real signed qualification and distinct production grant
fixtures, actual S1 verification/floors, pinned runtime/bootstrap and actual
source/bundle shell execution. Host observations are modeled Linux test ports,
not live Windows proof. They reject environment bypasses, missing admission,
changed trust/context/owner code/runtime, cross-role grants, wrong state and a
boot change after opening a lease, before the corresponding fallback/effect.

The broader native shell run has two passes, one Darwin-only skip and an
existing migration-message assertion failure. A separate fresh-fixture baseline
comparison at pre-T12 commit `68bd9e518` reproduces the identical status 4 and
message; this failure is retained and was not edited or relabeled as a pass.
No new macOS qualification, VM production activation or human BUILD approval is
claimed. Full compatibility/matrix coverage and actual Windows/WSL evidence
remain T15-T17.
