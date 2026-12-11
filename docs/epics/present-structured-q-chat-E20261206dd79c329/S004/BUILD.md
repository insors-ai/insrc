<!-- insrc:artifact BUILD-dd79c32976299859-s4 -->

# Build (plan-driven) — Story s4

**Standalone:** no  ·  **Created:** 2026-12-11T11:32:48.929Z  ·  **Updated:** 2026-12-11T15:04:27.968Z

**Commit:** a82c21bae

## Summary

Epic impact: s1 immutable request/decision and normal default-v1 admission semantics remain; s2 protocol and widget behavior are unchanged; s3 generic-save, replay-anchor, committed-prefix, physical-routing and retention safeguards now support v2 without losing audit. Wrappers forward host-only version/proof/history and migration capabilities; v2 cleanup defaults to refusal until a trusted quiescence guard excludes execution/control/transfer staging. Stale snapshots preserve canonical state, forged conflicting audit refuses, and explicit v2 admissions preserve legacy history. Current routing/publication/wrapper suites passed in owned run 01a7fbc0-5285-41bf-96d3-88a4014ee452, with existing guards/store/reader suites passing in prior unchanged-source runs. Queue quiescence wiring and actual native delivery remain later tasks; production authoring remains disabled.

## Tasks validated

- ✓ `t1`
- ✓ `t2`
- ✓ `t3`
- ✓ `t4`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `src/shared/__tests__/chat-qa-recovery.test.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `src/shared/chat-qa-recovery.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `src/shared/chat-qa-state.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `src/shared/chat-qa.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/qa-recovery-protocol.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/qa-session-state.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/qa-session-store.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `src/shared/chat-qa-validation.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/__tests__/qa-recovery-protocol.test.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/__tests__/qa-recovery-readers.test.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/qa-widget-protocol.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t1.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t10.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t11.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t12.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t13.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t14.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t15.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t16.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t17.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t18.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t19.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t2.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t20.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t21.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t22.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t23.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t24.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t25.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t26.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t3.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t4.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t5.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t6.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t7.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t8.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASK-dd79c32976299859-s4-t9.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s4.json` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `.insrc/artifacts/TASKS-dd79c32976299859-s4.log.jsonl` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/__tests__/qa-v2-publication.test.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/__tests__/qa-v2-wrappers.test.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/qa-session-guards.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/qa-session-routing.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/session-file-store.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
- `vscode-plugin/src/chat/session-store.ts` — **insrc-build** (2026-12-11T15:04:27.968Z)
