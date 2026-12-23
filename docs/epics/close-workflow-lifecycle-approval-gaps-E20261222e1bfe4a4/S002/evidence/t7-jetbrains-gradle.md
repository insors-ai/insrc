# s2/t7 — JetBrains Gradle evidence (2026-12-23)

JDK: OpenJDK 21.0.13.1 (`/usr/lib/jvm/java-21-openjdk-amd64`). Gradle 8.10.2, IntelliJ IC 2024.2.

## ApproveTest (t7's tests)

`./gradlew test --tests ai.insors.insrc.jetbrains.review.ApproveTest`: 13 tests, 0 failures, 0 skipped,
including "DaemonGateway maps overridable and blockReason and sends overrideReason" and
"Approve anyway is offered only for an overridable withhold". The bridge test
`jetbrains-plugin/__tests__/approve-override-gradle.test.ts` runs it offline and passes.

## Full plugin suite

`./gradlew test`: 513 tests, 5 failed, 1 skipped. None involve t7's files
(DaemonGateway approve/parseView, ApproveDecision, ArtifactContentPane, ApproveTest):

| Test | Cause |
|---|---|
| ArtifactContentTest › shared design review wire fixture … | Reads `src/workflow/review/design-review/__tests__/fixtures/artifact-review-wire.json`, deleted by `8d52490bc` (review engines retired) |
| ProjectOpenWiringTest › testBothHostsPresent…, testOneHostPresent… | Expects command `node`, host resolves `/bin/bash` (machine setup) |
| DefaultDaemonScriptLocatorTest › update_resolvesDaemonCtl… | Expected `daemon-ctl.sh` under a temp home resolves null (machine setup) |
| SourceBootstrapIntegrationTest › provisionerReconstructs… | NullPointerException building a path from an unset environment value (machine setup) |

## Wire field

The pane passes `overrideReason` to `DaemonGateway.approve`, which sends it to
`workflow.approve` as `overrideReview`, the field that call accepts
(`src/daemon/workflow-approve.ts:32`). `overrideReason` is the field of
`workflow.reviewDecision` (t1), which the VS Code pane uses.
