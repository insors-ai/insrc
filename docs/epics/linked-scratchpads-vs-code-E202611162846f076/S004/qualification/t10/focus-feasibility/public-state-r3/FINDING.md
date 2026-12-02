# Task10 public current-selection handoff — r3

Overall gate: **FAILED**. This is fixture-only feasibility evidence, not production qualification. Task10 remains incomplete; Task11 is unadmitted.

The fixed baseline negative control reproduces the original focus/model theft. Both modes use the same compiled editor body with a bootstrap boolean; candidate-only pointer/Tab compatibility stages mean the complete workloads are not identical.

The candidate passes 32 of 35 aggregate observations. Its public NodeView.setSelection handoff sets the inner caret (1/1) and reversed range (4/1) correctly, but after animation frames the outer ProseMirror model becomes text selection 56/56. Failures: explicit-return-model, foreground-node-model-candidate, reverse-selection-current. Foreground whole-node selection also collapses to text 56/56 while inner CodeMirror remains 1/1.

Passing partial checks include sibling focus/model preservation during background node updates, selected styling while NodeSelection is current, real pointer and Tab reentry without handoff, original public update delegation, denied/throw/disposed scope handling, offscreen retention/teardown/remount, byte-exact source and unchanged document identity, and balanced lifecycle counts (NodeView 1/1, CodeMirror 2/2). These do not compensate for the three failed model checks. See candidate-browser-result.json for every observation.

Static source inspection finds that ProseMirror reads selection mutations inside opaque NodeViews unless ignoreMutation declines them; this configured CodeMirrorBlock provides no ignoreMutation. Separately, its forwardUpdate can dispatch a TextSelection while CodeMirror is focused. These are plausible interacting mechanisms, not causally traced runtime attribution. No private APIs or vendor patches were used.

A further candidate needs an explicit design decision on narrow public selection ownership and foreground whole-node focus retargeting. Current HLD10/LLD4 preserve other optional callback availability and require selectNode display-only behavior; silently adding ignoreMutation or changing foreground focus would exceed those contracts. Do not retry this unchanged cohort or integrate production code.

Coordinator 240eaca3-de0a-464f-8e9f-ed54b9ceea03 exited 1 and confirmed all owned children closed. No fresh native cohort, source-update/control compatibility qualification, both-host final gate or performance run is claimed. Browser evidence and coordinator logs are retained alongside this report.
