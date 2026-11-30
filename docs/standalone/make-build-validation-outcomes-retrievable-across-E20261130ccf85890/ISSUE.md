<!-- insrc:artifact ISSUE-ccf85890d1e5dd27 -->

# Make build validation outcomes retrievable across transport timeouts

## Reproduction

1. Validate an approved task through insrc_build_step phase validate with concrete case mappings and reported live evidence. 2. Let executable checks finish, then allow the read-only judge to approach its configured 300-second budget. 3. Observe the MCP caller fail with 'timed out awaiting tools/call after 300s' for the whole request. In the S003 task10 corrected-source retry on 2026-11-30, checks began at14:05:09 UTC and judge execution at14:05:40 UTC (about30.5seconds later). The task's test record names commit36d87ebbd and testsPassed=true, but the caller received no verdict and the BUILD ledger remained at its previous failed round17. An earlier timed-out call did persist a genuine failed verdict, which was reproduced and fixed; a transport timeout therefore does not reveal whether validation failed, completed late, or ended without a usable verdict. Expected: an authoritative terminal outcome or explicit retrievable in-progress/error state, without rerunning blindly or changing the ledger by hand. [[c1]] [[c2]] [[c3]] [[c4]]

## Root cause

The current validate operation runs its concrete checks before calling the judge with JUDGE_DEADLINE_MS=300000 and BUILD_VALIDATE_SILENCE_MS=300000. The observed MCP transport cap is also300seconds for the entire call. When the judge uses its allowed budget, the total request necessarily exceeds that cap by the check/setup/persistence time. Judge timeout returns a verdict-session-timeout error without recording a new verdict; the documented build surface exposes implement/validate, with no outcome-retrieval operation. This is a diagnosed budgeting/retrieval conflict; the owner/configuration of the external caller cap still needs confirmation during design. The evidence does not establish that the corrected source failed semantically, nor justify copying a pass into its ledger. Analyzer caller coverage is incomplete; direct source and observed request/log/test records corroborate these facts. [[c1]] [[c3]] [[c4]] [[c5]]

## Fix intent

Make authoritative validation completion, timeout and failure reliably observable across transport deadlines. Coordinate the overall operation budget with the caller or provide safe bounded retrieval/resumption as determined by design; retain exact task/plan/source identity, concrete case/typecheck results, judge authority, cancellation/cleanup and existing approval gates. Preserve completed and failed histories, avoid duplicate overlapping judgments or stale verdict publication, and test delayed checks/judgments and reconnect/timeout behavior. Do not reduce accuracy, weaken S003's1500ms/300ms/1MiB/2MiB criteria, manually patch task status or require automated review endpoints. This defect belongs to the validation framework and is separate from S003's explicitly limited renderer scheduling repair; issue approval should lead to a scoped design before implementation. [[c1]] [[c2]] [[c5]] [[c6]]

## Citations

- **[[c1]]** `code` `src/daemon/steps/build-step/phases/validate.ts` — "JUDGE_DEADLINE_MS=300000; concrete checks precede the runReadOnlySession call; timeout returns verdict-session-timeout without a new verdict."
- **[[c2]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-CONTROL-FAILURE-QUALIFICATION.json` — "Corrected-source safety,156regressions and both native/timing matrices pass; formal verdict remains separate."
- **[[c3]]** `prior-artifact` `.insrc/artifacts/TESTS-2846f076fd5f785f-s3.json` — "Latest task10 test record: commit36d87ebbd, testsPassed true, all9namedgroups mapped."
- **[[c4]]** `step-output` `Observed insrc_build_step validate s3/t10 transport errors and daemon log timestamps,2026-11-30` — "Caller timed out after300s. Corrected retry: checks start1796047509912, judge start1796047540461; no new BUILD verdict observed after timeout."
- **[[c5]]** `step-output` `insrc_schema for insrc_build_step validate,2026-11-30` — "Registered build surface supports implement and validate; no job/outcome retrieval phase."
- **[[c6]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Approved HLDrevision6 permits only renderer scheduling compatibility repair under existing S003task10; validation framework changes are outside that exception."
