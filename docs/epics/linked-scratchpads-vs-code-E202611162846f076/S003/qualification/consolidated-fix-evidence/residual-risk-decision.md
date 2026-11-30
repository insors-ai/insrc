# S003 consolidated diagnostic decision

PLAN4 and LLD6 are approved. Task10 remains incomplete; task11 has not been admitted.

The four reproduced interaction defects are corrected in the isolated build branch: live reveal authority, coalesced caption anchors, composition-aware pointer navigation and exact Ctrl/Cmd+F modifiers. Product counterexamples and source-preservation controls pass. All60affected offline files passed (284tests, no skips). Separate floor/current native composition and workbench shortcut cases passed. Expanded native floor/current cases also passed trusted wheel delivery, source PageUp cancellation and preservation of the settled position through lock/unlock repaint. Both extension TypeScript configurations pass.

The bounded diagnostic budget is exhausted: one instrumented sweep on floor and current, plus one paired original-read comparison on the floor. All three runs retained the original full1MiB inputs,133Find rows and40typing samples, limits and trusted-input clocks. Every run passed its measured budgets. These are diagnostic results, not final qualification. They precede the final IME gesture guard and observer-completeness refinements; no result is relabeled as final-source qualification.

| Diagnostic | Cold query p95 | Warm query p95 | Median typing render | Typing acknowledgement p95 |
| --- | ---: | ---: | ---: | ---: |
| Floor, non-focus-mutating reads | 200.8ms | 208.4ms | 108.45ms | 1196.8ms |
| Current, non-focus-mutating reads | 196.0ms | 201.9ms | 103.35ms | 1168.8ms |
| Floor, original focus-mutating reads | 198.4ms | 199.8ms | 103.10ms | 1127.0ms |

Floor timer lateness max was9.9ms with observer reads and8.7ms with original reads. One current sample had117.4ms timer lateness, while query cohorts still passed. Slow mounted-navigation outliers remain in the raw records. None of this captures or explains the historical floor952.2/989.3ms query-p95 failure; that process had no causal phase trace. The comparison does not establish focus mutation as its cause. No scheduling fix or causal claim is justified.

Required decision: permit final strict requalification with the historical cause explicitly recorded as unknown, or retain the block and specify a new concrete investigative hypothesis and required observation. Permission to proceed does not waive any limit, erase prior failures, approve BUILD, or admit task11. Final frozen-source safety, regression, original native and timing gates on both hosts remain mandatory.

This decision is explicitly required by the approved LLD6 migration step4 when bounded diagnosis leaves the cause unverified.
