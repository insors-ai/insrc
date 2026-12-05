<!-- insrc:artifact ISSUE-56d12aaaf9957c6e -->

# Remove the duplicate candidate packaging fixture asset

## Reproduction

With Node 22.22.1, run npm test -- scripts/__tests__/package-daemon-candidate.test.ts. The case 'candidate layout survives moving the runtime and rejects external links' fails with ERR_FS_CP_EEXIST for source/scripts/source-selection-env.sh before stageRuntime executes. Expected: fixture construction succeeds and the relocation and external-link rejection assertions execute. Recorded in coordinator run e2115246-d6fd-4922-a3f6-a66b6ae07509; the duplicate fixture entry also exists in baseline 9073664e0dd613c6c15b6dde777567ba469f0a93. [[c1]] [[c2]]

## Root cause

The fixture list creates scripts/source-selection-env.sh with dummy contents, then calls copyNodeRuntimeAssets. That copier includes the same required asset and intentionally refuses an existing destination (errorOnExist:true, force:false). The fixture therefore collides with the real asset-copy setup. Analyzer import.graph confirms the test's dependency on scripts/node-runtime-assets.mjs; direct reads and the recorded stack establish the conflicting literal. [[c1]] [[c2]]

## Fix intent

Have the fixture obtain this required runtime asset once through the existing real asset copier, while preserving strict production non-overwrite behavior. Keep the relocation and external-link rejection assertions and rerun the existing candidate packaging suite. [[c1]] [[c2]]

## Citations

- **[[c1]]** `code` `scripts/__tests__/package-daemon-candidate.test.ts`
- **[[c2]]** `code` `scripts/node-runtime-assets.mjs`
