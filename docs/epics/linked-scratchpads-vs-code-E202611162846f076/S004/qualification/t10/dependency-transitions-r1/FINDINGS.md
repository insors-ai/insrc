# S004 Task10: extended compatibility gate failed

Epic impact: S001 source/native history/lock/IME authority, S002 saved-only index/list behavior and S003 live Find and unchanged timing limits remain required. No product integration or native source/IPC/schema change has been made. Task10 remains failed/incomplete; Task11 is unadmitted.

## Confirmed observations

The pinned artifact and three-way causal cores are separate passing evidence in `../dependency-artifact-r1/`: downstream50/50 browser observations, original-adapted direction negative control and freshVSCode1.148.0nativeSearchcomparison. They do not satisfy full compatibility.

Coordinator1a9913cf completed the additional configured two-editor probe with14of17observations passing and three failing:

1. `source-undo-focus-and-source`: the combined predicate (external field still focused AND serializer equals original) is false after public PM Undo. The Undo command returned true and Redo restored the changed source while preserving field focus. This first probe did not record the two Undo predicate operands independently; neither focus theft nor source corruption is individually established. Split passive observations are required before locating or fixing the cause.
2. `trusted-code-composition-commits`: after real Chromium composition/commit input following lock/unlock, actual inner and outer code both remain `α😀 Changed Beta\n第二行 café`; expected committed code was `漢字α😀 Changed Beta\n第二行 café`. The text did not commit in this probe. It does not yet prove whether focus, readonly propagation, control routing or another setup/runtime condition prevented input.
3. `composition-preserves-current-directional-mapping`: the inner/outer selection predicate also fails. Recorded outer selection is anchor25/head20. This probe did not retain individual inner selection/focus/readonly operands, so exact causal attribution remains unverified.

Unicode/multiline explicit command direction, background whole-node ownership, peer-editor/cross-node range preservation, source replacement, Redo, language control ownership, lock/background control ownership and peer source invariance passed. Audited NodeViews2created/2destroyed and controllers2disposed. This is not a full CodeMirror lifecycle certificate.

No failed predicate was waived, no semantic candidate was altered, and no passing retry was selected after these genuine failures. All owned children/browser resources closed; journals and cleanup are retained. Remaining full compatibility/native/package/finalboth-host gates are unqualified.

## Setup attempt retained

Coordinator77ce6c90 stopped before behavioral assertions because it required the peer's temporary placeholder even though visibility observation had mounted the real editor. The corrected driver accepts placeholder OR actualCMcontent and then requires both actual instances before behavioral checks. Its result is not counted as a feature pass. Both emitted fixtures are retained losslessly; `retained-bytes.json` binds decompressed originals and stored gzip bytes. The later stricter composition oracle asserts an exact single committed insertion, not mere substring presence.

## Required decision

The approved LLD at166states: “Any failed/inconclusive check stops unchanged retries/integration.” At188it also requires complete configured browser/current-native feasibility before product wiring. This failure therefore stops integration and further qualification retries.

Recommended next step is a bounded diagnostic pass under Task10: separate Undo focus/source operands; add passive public PM/CM/history/readonly/focus observations around canonical replacement, Undo, lock/unlock and trusted composition; confirm the actual input target and editability before input. Retain this failed cohort, keep exact oracles, and identify whether each failure belongs to fixture setup, existing integration or the candidate before proposing any correction. Do not widen the immutable vendor patch or replace the NodeView automatically. A wider repair, if needed, returns through governed design approval. No new issue is needed while this build task remains open.
