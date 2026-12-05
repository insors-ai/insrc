<!-- insrc:artifact ISSUE-25dc3b45b51a5bf3 -->

# Align build-start instructions and diagnose unavailable guide sources

## Reproduction

After approving S004 PLAN revision5, follow repository steering and call insrc_guide with workflow='build'. The live response is {error:'guidance source unavailable',validWorkflows:[]}; the agent stops before Task10 despite the approved build plan. Expected: the documented entry procedure accurately identifies registered insrc_build_step phase='implement' and distinguishes a missing guide key from failure to read the whole canonical guidance source. User clarified to use build-start code rather than this unavailable guide. This report logs the blocker only; no defect fix is implemented. [[c1]] [[c2]]

## Root cause

Confirmed contract mismatch: repository steering was treated as making guide availability a mandatory build gate, while handleBuildStep dispatches 'implement'/'validate' and handleImplement independently resolves target/repo, checks merge/settings/team/admission, stamps build start and returns the implementation prompt. It does not check guide availability. guideGetResult returns the observed source-unavailable error only if its readSteering callback throws; an absent key instead returns 'unknown workflow'. The checkout currently contains a build guide marker, so this error is not proof the key is absent. The underlying live source-read exception/packaging cause remains undiagnosed; do not assume one. [[c2]] [[c3]] [[c4]]

## Fix intent

Align generated repo/MCP steering and guide catalog expectations with the actual supported build entry point so an optional/absent build guide is not misrepresented as an admission prerequisite. Diagnose and correct the canonical-source availability failure, preserving clear unknown-key versus source-unavailable semantics. Add relevant guide/steering/entry-contract regressions while retaining human artifact approval, team/admission/freshness and validation gates. Keep this independent of S004 focus repair; implementation requires its own approved issue/build chain. [[c2]] [[c3]] [[c4]]

## Citations

- **[[c1]]** `stakeholder` `Current conversation: observed build guide error after PLAN5 approval and user request to log an issue and inspect build start code`
- **[[c2]]** `code` `src/daemon/steps/build-step/phases/implement.ts:46`
- **[[c3]]** `code` `src/daemon/guide-sections.ts:102`
- **[[c4]]** `code` `src/daemon/steps/build-step/handler.ts:38`
- **[[c5]]** `analyze-bundle` `Read-only build and guide entry-point discovery in this session`
