<!-- insrc:artifact BUILD-e1bfe4a4e63b6e95-s4 -->

# Build (plan-driven) — Story s4

**Standalone:** no  ·  **Created:** 2026-12-28T14:43:50.285Z  ·  **Updated:** 2026-12-29T07:22:11.927Z

**Commit:** f00de68e4

## Summary

Epic impact: covers s1, s2 and s3. None of s1-s3 touched the converter, the schema gate's refusal text, repo.add or the IDE registration flow. t10 adds to files s2/t7 changed (jetbrains-plugin DaemonGateway.kt: a previewConversion method with a default implementation and a ConversionPreview type; the approve members are untouched) and keeps s1-s3's daemon method rows unchanged (no new daemon method; repo.convert's preview reply gains an optional `needed` field).

t10 (round 5): VS Code 'insrc: Convert workflow records' and JetBrains Tools > Convert insrc Workflow Records check the project is registered, run repo.convert preview, then say nothing to convert, list problems with repository-relative paths and apply nothing, pass a refusal through, or ask Convert and on yes convert under a progress indicator; the registration-time Convert uses the same progress. The preview reports `needed`, so a version-1 marker with no record is offered and its apply upgrades the marker. Every apply keeps its clean-tree check (a marker-only apply with an uncommitted document is refused without touching it). The preview answers an empty plan early only when the gate already admits the repository AND reading the heads finds no problem; round 5 (this fix) adds that second condition, so an unreadable entry (a broken .json link, tested) still reaches the planner and is listed as a problem. The early answer also covers an admitted non-git or dirty directory, by design: the commands only run for a registered repository, and for a repository the gate already admits there is genuinely nothing to convert; an apply on a non-git directory is still refused. The entry-point refusal names the VS Code command, the JetBrains action and the TUI Repos add with no raw repo.convert instruction. Pre-existing failures outside t10: packaging.test.ts's qa-maintenance.js bundle check, the convert-preview 'git not found' leak (its subtests pass), repo-completeness.test.ts, 5 JetBrains suite failures. Live: the user converted an already-registered older-format throwaway from the VS Code command (t10-smoke.md).

## Tasks validated

- ✗ `t1`
- ✗ `t2`
- ✗ `t3`
- ✗ `t4`
- ✗ `t5`
- ✓ `t6`
- ✓ `t7`
- ✗ `t8`
- ✗ `t9`
- ✗ `t10`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/workflow/convert/__tests__/convert-amendments.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/amendments.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/backfill.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/legacy-view.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s4.log.jsonl` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/__tests__/convert-apply.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/sweep.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/types.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/verify.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/__tests__/legacy-view.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/apply.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/plan.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/daemon/__tests__/repo-convert.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/daemon/repo-convert.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/__tests__/convert-repeat.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/rollback.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/run.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/git-calls.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/daemon/__tests__/repo-schema-entry-points.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/artifact-core/__tests__/repo-schema.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/artifact-core/__tests__/store-write.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/artifact-core/repo-schema.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/artifact-core/store.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/workflow/convert/marker.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S004/evidence/t4-sweep.md` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `docs/daemon.md` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/daemon/__tests__/repo-add-conversion.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/daemon/__tests__/repo-call-audit.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/daemon/handler-runtime.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/daemon/repo-add-conversion.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/daemon/__tests__/helpers/repo-add.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/extension.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/onboarding/__tests__/activation.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/onboarding/__tests__/onboarding.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/onboarding/onboarding.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/vscode.d.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/workspace/__tests__/activation.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/workspace/__tests__/commands.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/workspace/__tests__/registrar.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/workspace/commands.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/workspace/registrar.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/workspace/types.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/cli/__tests__/command.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/cli/__tests__/helpers/fake-services.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/cli/__tests__/repos-add-conversion.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/cli/panes/ReposPane.tsx` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/cli/services/index.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/cli/services/repo.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/cli/app.tsx` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/cli/ui/context.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/cli/ui/widgets.tsx` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/__tests__/onboarding-conversion-gradle.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGateway.kt` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/daemon/DaemonGatewayService.kt` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/onboarding/OnboardingLifecycle.kt` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/onboarding/OnboardingOffer.kt` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/onboarding/OnboardingLifecycleTest.kt` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S004/evidence/t9-smoke.md` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/actions/RegisterRepoDialog.kt` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/onboarding/ConversionReporter.kt` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/actions/ShowOrRegisterRepoActionTest.kt` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `.insrc/artifacts/PLAN-e1bfe4a4e63b6e95-s4.json` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `.insrc/artifacts/PLAN-e1bfe4a4e63b6e95-s4.log.jsonl` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `.insrc/artifacts/TASKS-e1bfe4a4e63b6e95-s4.json` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S004/PLAN.md` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/__tests__/convert-records-gradle.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/actions/ConvertRecordsAction.kt` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/main/resources/META-INF/plugin.xml` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/actions/ConvertRecordsActionTest.kt` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/package.json` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/__tests__/packaging.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `vscode-plugin/src/surfaces/command-registry.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `docs/epics/close-workflow-lifecycle-approval-gaps-E20261222e1bfe4a4/S004/evidence/t10-smoke.md` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/daemon/repo-schema-guard.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
- `src/mcp/__tests__/repo-schema-guard.test.ts` — **insrc-build** (2026-12-29T07:22:11.927Z)
