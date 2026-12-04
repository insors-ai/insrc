<!-- insrc:artifact ISSUE-a4fd2ab613f53dc7 -->

# Expose immediate shutdown eligibility for the exact live drain

## Reproduction

Start a graceful stop on a managed installation and inspect it while its active operation is quiescing. Read-only discovery identifies the operation phase. It cannot tell the caller whether the live owner has acknowledged the graceful drain or whether the selected daemon supports the immediate override. VS Code needs both facts before it can offer that action.

## Root cause

Installer discovery reduces the operation owner observation to a busy or blocked status. The manager checks the exact live operation and graceful acknowledgement when an override is requested. The running daemon checks native immediate-exit support while preparing that request. These proofs are not projected by read-only discovery.

## Fix intent

Expose read-only immediate override eligibility tied to the exact installation, daemon instance and live graceful operation. Preserve graceful shutdown and existing installed releases. Report older, unsupported, stale, unacknowledged and uncertain operations as ineligible. Keep credentials and lock ownership private. Leave final admission with the existing owner when the user explicitly requests override.

## Citations

- **[[c1]]** `code` `src/installer/manager-observation.ts:98-164`
- **[[c2]]** `code` `src/installer/operation-control.ts:105-159`
- **[[c3]]** `code` `src/installer/manager.ts:566-582`
- **[[c4]]** `code` `src/daemon/application-shutdown.ts:34-70`
- **[[c5]]** `prior-artifact` `docs/epics/reliable-cross-platform-daemon-installation-lifecycle-E20261123c3d71313/S006/LLD.md`
