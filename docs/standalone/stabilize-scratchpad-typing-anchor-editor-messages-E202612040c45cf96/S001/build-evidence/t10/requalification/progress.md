# Requalification in progress — task 10

The human confirmed that changed sources require rerunning qualifications. The prior proposal to exempt historical audits is withdrawn. No hash check or acceptance criterion is relaxed. Active historical manifests are not refreshed until their new evidence is complete.

Actual native runs found and fixed two defects:

1. Journal rollover after native Undo tried to clear an empty current epoch with an acknowledged checkpoint from a previous epoch. Cleanup now requires matching stream identity and exact sequence. The native pending test now applies an edit, rolls into an empty epoch, changes canonical source, opens another epoch, and verifies no conflict, warning or frame loss. Dated creation native Undo/Redo now passes.
2. Friendly metadata protection swallowed complete-entry Backspace before the existing exact whole-entry guard could normalize it. The renderer now permits deletion only when DOM endpoints are outside display labels, correspond to the current PM selection and the existing guard proves a complete-entry/document deletion. The actual dispatched transaction must independently receive its original one-shot whole-block grant; partial label protection remains enforced. Current VSCode native entry/day/document deletion with exact native Undo/Redo passes, as do partial-date and guard browser tests.

Retained native reports include failures before fixes and successful later attempts; they identify actual runtime assets and retained profiles. These are individual fresh runs, not yet a complete requalification verdict. New package/browser rollback and actual native fallback/restore runs are recorded too. Rollback preserves every original recovery filename/byte; only verified clean v2 journal base files are allowed as new editor-opening records.

The Find trace driver now targets the persistent search input, observes the inner scrollport and resolves monochrome icon pointer targets to their actual button. Current native Find composition/pointer/rapid-and-settled shortcut edges pass. Full both-host saved-daemon/lifecycle/performance requalification remains in progress. No installation into the user profile or human BUILD approval has occurred.


Further native findings and driver updates (not yet the final manifest refresh):

- Crepe link preview/edit used fixed URL widths. In the narrow native split, Edit lay outside the clipped inner port. Product CSS now bounds both popovers to their container, permits the URL/input to shrink, and retains fixed controls. Real native link-field clipboard, Undo/Redo, confirmation and source invariants pass.
- The browse document could focus its retained delete button on a delayed cancellation/refresh after a different note opened. Focus capture/restoration and cancellation now require the browse document to own focus. The failing native open-after-cancellation scenario and browser list focus contracts pass.
- Current authoring now passes its entire real saved-daemon/Find matrix. Floor authoring, native actions and all15 lifecycle roles pass individually. A final unchanged-source combined run remains required.
- Native drivers target the actual persistent search input and icon-owning button, use the inner scrollport, and reconstruct uncompiled recovery explicitly rather than expecting eager raw Markdown. The before-idle crash uses a real v2 durable receipt and a measured kill before2000ms; fresh-host recovery opens the exact untitled copy without applying it.
- The original1MiB/20-edit latency corpus and150ms median render bound remain unchanged. The intentional2000ms gap is recorded separately at the actual compiler-dispatch timestamp; the previous1500ms acknowledgement allowance less its300ms gap remains a1200ms processing bound. Raw acknowledgement and every superseded sample remain in the report. No integration clock is altered.
- First floor Find paint attempt failed because expected rectangles included the footer while actual paint was clipped. The audit now compares exact source-owned visible intersections, requiring an actual fully visible line, excludes scrollbar space and retains a one-pixel tolerance per edge. Second attempt passed all Find cohorts and reached32typing samples, then failed because its legacy counter included the permitted retirement of a stale Find worker. Recorded traces show no compilation/validation starts during the burst. The counter now asserts exactly those full-work start events, retaining all lifecycle events in raw evidence. A fresh complete cohort is running.


The complete floor Find and original1MiB typing run b3e7d77d-6ce6-4edb-bbf9-8c33f493edb1 passed with confirmed closure: all40samples retained; ordinary20median render125.45ms<=150ms; p95processing1023.2ms<=1200ms; raw p95ack3057.5ms including the deliberate2000ms gap. Final source-frozen cohorts and active-manifest refresh are next.
