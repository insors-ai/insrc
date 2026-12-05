# Requalification in progress — task 10

The human confirmed that changed sources require rerunning qualifications. The prior proposal to exempt historical audits is withdrawn. No hash check or acceptance criterion is relaxed. Active historical manifests are not refreshed until their new evidence is complete.

Actual native runs found and fixed two defects:

1. Journal rollover after native Undo tried to clear an empty current epoch with an acknowledged checkpoint from a previous epoch. Cleanup now requires matching stream identity and exact sequence. The native pending test now applies an edit, rolls into an empty epoch, changes canonical source, opens another epoch, and verifies no conflict, warning or frame loss. Dated creation native Undo/Redo now passes.
2. Friendly metadata protection swallowed complete-entry Backspace before the existing exact whole-entry guard could normalize it. The renderer now permits deletion only when DOM endpoints are outside display labels, correspond to the current PM selection and the existing guard proves a complete-entry/document deletion. The actual dispatched transaction must independently receive its original one-shot whole-block grant; partial label protection remains enforced. Current VSCode native entry/day/document deletion with exact native Undo/Redo passes, as do partial-date and guard browser tests.

Retained native reports include failures before fixes and successful later attempts; they identify actual runtime assets and retained profiles. These are individual fresh runs, not yet a complete requalification verdict. New package/browser rollback and actual native fallback/restore runs are recorded too. Rollback preserves every original recovery filename/byte; only verified clean v2 journal base files are allowed as new editor-opening records.

The Find trace driver now targets the persistent search input, observes the inner scrollport and resolves monochrome icon pointer targets to their actual button. Current native Find composition/pointer/rapid-and-settled shortcut edges pass. Full both-host saved-daemon/lifecycle/performance requalification remains in progress. No installation into the user profile or human BUILD approval has occurred.
