# Current-source T1 validation — 2026-12-21

Registered `insrc_build_step` validation returned `passed: false`.

- Current-source TypeScript check passed.
- All six mapped integration cases passed across queue setup, extension wiring, durable Q&A host mutations, render registry and session locks.
- Judge accepted merge behavior and explicit two-parent upstream integration evidence, and accepted recorded tracker deferral.
- Judge refused the unrelated-byte preservation criterion: 29 of the original 655 baseline files now differ; original evidence already recorded concurrent changes, and there is no complete before/after preservation comparison around the user's later merge. These differences do not establish which actor changed a file.
- Builder-reported smoke `pass` was unsupported for the original whole-period preservation claim. It is not a valid qualification. No claim of byte loss or responsibility is established by the digest comparison.

Do not restore old snapshots over current work. Need explicit acceptance of the current user-merged checkout as the new preservation baseline, with the historical evidence limitation retained, before rebaselining and retrying this task. Any required PLAN change must use the registered workflow and human approval. T2 not started.
