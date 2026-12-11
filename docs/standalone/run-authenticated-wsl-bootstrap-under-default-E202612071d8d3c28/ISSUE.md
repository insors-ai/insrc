<!-- insrc:artifact ISSUE-1d8d3c283e67856d -->

# Run the authenticated WSL bootstrap under default Windows policy

## Reproduction

On the logged-in Windows11 VM, leave MachinePolicy, UserPolicy, Process, CurrentUser and LocalMachine execution-policy scopes Undefined. Use the prepared complete signed fixture in scripts/__tests__/fixtures/wsl-preflight-signed.py without its process-policy option. It compiles the actual root/observer/context images, prepares isolated Linux roots and a source-actor prerequisite, signs the complete measured inventory with an ephemeral test issuer, and invokes observe-v1 for explicit Ubuntu-24.04 / subhoghosh / UID1000. The recorded native run authenticates the assets but exits 2 in 3285ms with phase unavailable/reason bootstrap-operation. Diagnostics identify both bootstrap .ps1 files as blocked because scripting is disabled. Both current fixture roots were cleaned up. Expected: the authenticated native observe route completes preflight with the original OS policy, or reports an actual context/capability failure; ordinary script-file policy must not prevent this compiled utility from functioning. Evidence: docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-signed-default-policy-2026-12-07.json.

## Root cause

The current native root in src/native/wsl-environment/bootstrap.cs verifies its signed inventory and retained assets, then BootstrapHost.Worker creates a PowerShell runspace and dot-sources the library and entry .ps1 files. The normal authorization manager correctly enforces the machine's effective Restricted policy, so the implementation's dependency on script-file execution prevents its read-only observe operation. The native module already has BootstrapJob, BootstrapWire, SignedBootstrapAssetsV1, observer.cs and context-probe.cs; the failure is in their script-hosted orchestration rather than missing WSL/native capabilities. Source inspection supplements the analyzer's incomplete import graph; no zero-caller claim is made.

## Fix intent

Make the existing authenticated native bootstrap complete the fixed observe-v1 operation under unchanged supported Windows default/Restricted policy, using compiled orchestration and the existing verified native helpers. Preserve the current argument/result shapes, genuine inventory authentication, explicit distro/non-root account, independent current-context checks, scrubbed environments, bounded UTF-8 I/O/deadlines and owned-probe/resource closure. Do not change execution policy, evaluate PowerShell text as a workaround, accept generic executable/command inputs, grant application authority, enroll profiles or implement daemon lifetimes. Update the complete signed fixture to require actual full-path success under unchanged policy plus tampered-asset/context refusal. This correction belongs to the active S1/T5 work in epic b96c401021db48d8; its standalone defect record must not be mistaken for approval/completion of the cumulative S1 BUILD.

## Citations

- **[[c1]]** `code` `src/native/wsl-environment/bootstrap.cs` — "BootstrapHost.Worker verifies SignedBootstrapAssetsV1 before creating the runspace and dot-sourcing LibraryPath/EntryPath."
- **[[c2]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t5-signed-default-policy-2026-12-07.json` — "All five policy scopes are Undefined; the complete signed fixture returns bootstrap-operation with both .ps1 files blocked and current fixture cleanup confirmed."
- **[[c3]]** `analyze-bundle` `src/native/wsl-environment` — "The scoped module profiles establish existing BootstrapJob, BootstrapWire, SignedBootstrapAssetsV1, observer.cs and context-probe.cs; stored import-edge coverage is incomplete."
- **[[c4]]** `prior-artifact` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/LLD.md#31-verified-selection-binding-and-fixed-bootstrap--new` — "The fixed S1 bootstrap is independent of a selected daemon/payload and owns authenticated explicit-context observation."
- **[[c5]]** `stakeholder` `Current conversation: user instruction to fix the current implementation's policy incompatibility` — "so this needs to be fixed in the current imlementation"
