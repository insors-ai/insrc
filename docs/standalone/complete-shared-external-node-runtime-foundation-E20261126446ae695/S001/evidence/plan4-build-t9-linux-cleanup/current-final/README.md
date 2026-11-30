# Current T9 regression after the node-gyp fixture correction

Execution source: `c7fbec58ee2abbaff6ae19d92d3ba72462587d1f`.
Canonical host runtime: Node 22.22.1, darwin-arm64. No implementation or HEAD
changes occurred during either scoped run or the controller checks.

The exact 67-file scoped regression passed all **345 tests**, with no failures,
skips, cancellations or TODOs. It comprises two disjoint current executions:

- `8b238138-98ab-401b-90b9-913ada706704`: five surrounding files, 36 passing tests.
- `f5b8e3f4-c6ee-41ac-943b-4d0969bc1922`: the remaining 62 files, 309 passing tests.

Both executions have identical input/output fingerprints and positive original
owned-group closure, empty actor registries and released leases. All 85 original
coordinator command admission/close/disposal identities match. The first five
files were not needlessly repeated; no historical 6d8 result was substituted.
`full-scoped-regression.json`, `outer-handle-closures.json` and `runs/` retain the
exact scope, counts, journals, raw TAP and lossless digest manifests. This is
scoped foundation regression, not the entire repository's test suite.

The direct controller regression passed **22/22** with
`node --import tsx --test --test-concurrency=1`, without force-exit. The original
foreground session 78611 closed with exit 0; source/output fingerprints remained
unchanged. `controller/` retains the exact invocation and unmodified output.
The earlier operator invocation omitted the documented file-serialization flag:
19 cases passed and three shared-checkout admissions refused `harness-busy`.
That failed original session 59848 closed with exit 1 and is retained verbatim in
`controller-parallel-invocation/`, including its disposition. No software change
was made for that invocation error, and no busy lease was cleared or adopted.

`ownership-file-dispositions.json` reconciles all 127 audited source routes:
125 files are byte-identical to the prior audit and the two corrected files have
explicit current dispositions. Historical AST discovery is not asserted as new
line or execution coverage. `review-dispositions.json` reconciles all 32 prior
manual-review findings and separately identifies the new Linux cleanup defect.
`subject-reconciliation.json` maps all 32 LLD subjects and all six acceptance
criteria: 29 non-native subjects pass; three native/target-guard subjects remain
owned by T10. Existing design/diagram source is unchanged. Rendering was not
repeated and is not claimed.

This directory records the completed T9 self-checks. `registered-validation/`
retains the later registered T9 pass at evidence commit `26ff0cc73`: BUILD39,
TESTS39, all 13 unique mapped cases, clean typecheck and the exact Task build
round. The single MCP call exceeded its 300-second client limit; completion was
recovered from the original source-bound ledger without submitting a duplicate.
All three temporary settings were restored and verified afterward. The old T10
row retained inside the Story snapshots is historical, not new native evidence.
Current-source T10 qualification remains required.
The parent checkpoint and 6d8 native archives retain their original timestamps
and source pins. The failed Linux home and all uncertain old roots remain
preserved. Host v2/Ollama are untouched; Windows/x64 native qualification, daemon
activation, release enablement and final human Story BUILD approval are not
claimed here.
