# Public selectNode feasibility failure

The user approved correcting the styling expectation and completing compatibility checks. This run corrects the expectation to follow the current public model selection. It also asserts the selected class while NodeSelection remains current at the microtask checkpoint. Those checks pass: node styling is present at that point, then disappears after CodeMirror changes the model to TextSelection and deselectNode runs.

A distinct external-focus check fails. With the sibling input focused, the fixture dispatches only a public selection transaction selecting the existing code node. It does not change source or repair focus afterward. The wrapped original selectNode callback runs, activeElement becomes cm-content immediately, and by two frames the model has changed from NodeSelection at26 to TextSelection at56. The candidate guards setSelection only, so it cannot block this callback's focus side effect. Source bytes remain exact; destruction is once; owned process cleanup is confirmed.

This is a configured-browser public API reproduction, not a claim that this exact selection transaction has been reproduced through an ordinary native user path. It nevertheless fails the approved representative public-seam requirement that another delegated callback must not steal external focus. Existing partial native Search success does not cover or waive it.

Production integration is stopped per PLAN4. No wrapper change, callback suppression, focus restoration, vendor-private access or production source edit was made. Remaining compatibility/reentry checks are unproved; Task10 remains failed and Task11 unadmitted. Prior failures and the separate diagnostic baseline are preserved.

The design must choose a focus-neutral way to preserve the original selectNode visual behavior, such as a supported upstream option/API, or an owned public NodeView implementation with explicit selection rendering and lifecycle. Skipping selectNode alone drops its behavior; calling it then refocusing externally violates the no-after-theft-refocus rule. A broader callback adapter is not yet proven safe and must not be integrated on the partial Search pass.
