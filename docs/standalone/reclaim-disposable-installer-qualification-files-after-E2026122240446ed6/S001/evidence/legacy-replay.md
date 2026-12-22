# Replay of the blocked macOS release gate

The previous runner did not record a deletion inventory. A one-time controlled
reclamation verified the native receipts and owner journals before removing
the three completed phase workspaces. Available space inside the UTM guest
rose from 12,573,976 KiB to 20,601,064 KiB, above the 15 GiB phase reserve.

On 2026-12-22, the updated runner read the original sealed plan in the macOS
guest using Node 22.22.1. It verified the original `native-control`,
`manual-dev`, and `manual-bundle` outcomes and owner closure, confirmed all
three disposable workspaces were absent, and successfully preflighted
`vscode-dev`. The prior outcome files were byte-for-byte unchanged. The check
called `preflightRetainedQualificationPhase` only, so it did not start the next
phase or rerun any completed phase.

The local qualification archive `s8-release-gate-20261221.KPukpH` contains the
measurements and audit output in
`closed-phase-evidence/utm-disposable-cleanup-retry.log` and
`post-phase-cleanup-utm-legacy-preflight.log`.

New native phases record a deletion inventory and retire automatically after
closure is verified. A legacy phase with files still present requires a
separately verified reclamation because its original evidence has no file
inventory.
