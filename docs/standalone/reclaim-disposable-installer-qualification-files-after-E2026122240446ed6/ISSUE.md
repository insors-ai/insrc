<!-- insrc:artifact ISSUE-40446ed6c53a56e3 -->

# Reclaim disposable installer qualification files after verified closure

## Reproduction

Run the serial S8 native installer qualification on macOS UTM with the frozen candidate. Native control, manual dev, and manual bundle all finish with positive closure. The two manual phases alone retain about 7.2 GiB of generated installation data. The following VS Code dev phase stops at roughly 12 GiB free against its 15 GiB reserve. Test the same phase boundary on Linux OrbStack because both use the retained cycle runner and share the external drive.

## Root cause

The native phase places installation, scratch, and runtime files in a dedicated phase directory separate from its evidence. The retained cycle verifies the phase report and ownership closure, writes the outcome, and advances or replays the result while keeping the disposable directory. The original runtime can also contain owner-read-only directories, so simple recursive removal can fail after partial progress.

## Fix intent

Reclaim generated build, installation, and test files owned by each completed native qualification phase after positive process, daemon, and transport closure and independently verified audit evidence. Keep the candidate, shared fixtures, and retained outcomes usable for replay. Fail closed when ownership, scope, or evidence cannot be proven. Resume interrupted retirement without rerunning a completed phase or moving the free-space threshold.

## Citations

- **[[c1]]** `code` `scripts/run-installer-qualification-cycle.mjs:22-105`
- **[[c2]]** `code` `scripts/run-exact-installer-qualification.mjs:427-474`
- **[[c3]]** `code` `scripts/run-exact-installer-qualification.mjs:300-365`
- **[[c4]]** `code` `scripts/__tests__/installer-qualification-cycle.test.ts`
- **[[c5]]** `stakeholder` `The cleanup should remove build and test files once work is done`
