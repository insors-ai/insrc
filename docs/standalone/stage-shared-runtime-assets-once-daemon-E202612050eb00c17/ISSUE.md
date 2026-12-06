<!-- insrc:artifact ISSUE-0eb00c171c3ce21f -->

# Stage shared runtime assets once in daemon candidates

## Reproduction

Apply the approved Darwin fixture correction from ISSUE-56d12aaaf9957c6e, then use Node 22.22.1 to run npm test -- scripts/__tests__/package-daemon-candidate.test.ts. The relocation case now reaches stageRuntime and fails ERR_FS_CP_EEXIST at relocated/scripts/source-selection-env.sh, with copyNodeRuntimeAssets called by stageRuntime in the stack (coordinator run c203c8e0-8e20-4068-a782-596e2020345d). Expected: Darwin staging finishes and tests reach relocation and escaping-link checks. Both Darwin and Linux target script lists contain the same asset, and the Linux fixture separately precreates a duplicate before its own copier call. [[c1]] [[c2]] [[c3]] [[c4]]

## Root cause

stageRuntime includes source-selection-env.sh in each target's ordinary script list, then invokes copyNodeRuntimeAssets, whose required asset catalog contains the same file and whose strict copy refuses existing destinations. This is a production staging collision exposed by fixing the earlier fixture collision. The Linux candidate fixture has that same pre-copy dummy-file pattern. stageRuntime is shared by Darwin candidate, development and Linux candidate packaging; the analyzer confirms these callers and direct source search additionally identifies fixture call sites. [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] [[c6]]

## Fix intent

Make the shared runtime asset copier the single source of its required assets for Darwin and Linux candidate staging and for the affected Linux fixture. Preserve staged asset bytes, strict non-overwrite behavior, runtime policy checks, missing-entrypoint rejection and escaping-link rejection. Keep existing Darwin, Linux, development and runtime packaging coverage and verify it through the supported test coordinator. No release target or runtime policy enablement changes are included. [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] [[c6]]

## Citations

- **[[c1]]** `code` `scripts/package-daemon-candidate.mjs`
- **[[c2]]** `code` `scripts/node-runtime-assets.mjs`
- **[[c3]]** `code` `scripts/__tests__/package-daemon-candidate.test.ts`
- **[[c4]]** `code` `scripts/__tests__/package-linux-daemon-candidate.test.ts`
- **[[c5]]** `code` `scripts/package-daemon-development.mjs`
- **[[c6]]** `code` `scripts/package-linux-daemon-candidate.mjs`
