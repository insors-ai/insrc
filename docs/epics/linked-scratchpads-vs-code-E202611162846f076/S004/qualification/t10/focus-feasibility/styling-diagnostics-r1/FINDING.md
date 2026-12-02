# Selected-node styling diagnostic

The user approved focused diagnostics at the PLAN4 stop gate. No acceptance assertion was relaxed and no production source was changed. Opt-in diagnostics stop after collecting public model/DOM/callback snapshots, then destroy the editor and dispose the controller. Their passing tests mean diagnostic collection succeeded, not Task10 qualification.

The same small configured browser fixture ran sequentially with the focus guard disabled and enabled. In both modes, the immediate model selection is a node at anchor26; by two animation frames it is text at anchor/head56. Both call selectNode once followed by deselectNode once. The selected class is absent, matching the current text selection. Exact source is unchanged and wrapped creation/destruction counts are1/1. Owned coordinator cleanup is confirmed.

Installed @milkdown/components/src/code-block/view/node-view.ts selectNode focuses CodeMirror; forwardUpdate can dispatch a TextSelection from its current inner selection. The public observations reproduce that transition identically in both modes. Thus the prior assertion that selected styling must remain after two frames is a fixture expectation problem, not evidence of a guard-induced styling regression.

Recommended correction: retain both-mode comparison and assert styling against the actual current selection and delegated callback behavior. Do not suppress CodeMirror updates, replay stale selections or force a class. Extend coverage to selection/styling while a node selection is actually current and complete the outstanding callback, reentry and lifecycle requirements before integrating. The existing native causal pass remains partial evidence. All previous failures remain retained; Task10 stays incomplete and Task11 unadmitted.
