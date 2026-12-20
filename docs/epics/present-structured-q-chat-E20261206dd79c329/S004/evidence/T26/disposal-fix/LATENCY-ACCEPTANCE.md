# S004 recorded latency acceptance

On 2026-12-20, Subho Ghosh instructed in chat: “host-to-ack latency measured 503.76 ms p95 - accpt this and continue”. This explicitly accepts the recorded S004 recovery latency result for the current handoff.

The measurement belongs to final run `4442999a-d40d-4257-be56-f27b42696e2b`, qualified source implementation commit `b8732a030`: full host-to-ack p95 **503.7626953125 ms** against the original **500 ms** test limit (3.7626953125 ms / approximately 0.753% over). The full run recorded **1,490 passed / 1,491 tests**, with this sole failure and zero skipped, cancelled or TODO tests. All four disposal regressions and all three actual native provider matrices passed.

The raw `qualification.json`, latency samples, test result and prior registered failed verdict remain unchanged and failed against their original numeric criterion. This document records a human acceptance of the variance, not another test run or a retroactive passing measurement. It does not change test code, general performance budgets or future qualification rules.

Before continuing, all **525** explicit frozen source hashes were rechecked on 2026-12-20 and matched. The submitted BUILD summary and named smoke evidence must disclose both the original failure and this acceptance. The registered validation gate decides whether that acceptance satisfies T26; a failed gate is not manually edited. S004 BUILD approval remains a separate human artifact gate after successful presentation.

Evidence: `../run-4442999a-d40d-4257-be56-f27b42696e2b/qualification.json` from the T26 directory, `audit.json`, `REVIEW.md`, and `registered-validation.json` in this directory.
