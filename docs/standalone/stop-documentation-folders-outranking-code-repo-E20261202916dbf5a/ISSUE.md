<!-- insrc:artifact ISSUE-916dbf5adb088a27 -->

# Stop documentation folders outranking code in repo-scoped concept.resolve

## Reproduction

1. In the insrc repository, start insrc_analyze_step with a request whose scopeRef is the whole repository (kind 'repo') and a question about code, for example how the review flows handle languages. 2. Plan an opening concept.resolve with a query made of common words from that question, such as 'review evidence providers language support code review security review design review'. 3. Read the hits. Observed on 2026-12-02: 1,170 keyword hits, mostly folders under docs/standalone (that folder holds 510 subfolders, about 100 with 'review' in the name), and nothing about how languages are handled, so the answer had to be rebuilt from direct file reads. 4. Repeat with scopeRef set to the module src/workflow/security-review. Observed: 22 hits, all inside that module, led by dependency-advisories.ts, collect-dependency-advisories.ts and the managersInDir entity. Expected for step 3: directories that hold no indexed code should not rank above code on shared name words alone. The top-ranked hits of step 3 were not re-read when this was filed; the 'mostly docs/standalone' description comes from the original run's output.

## Root cause

concept.resolve in src/analyze/explore/concept-resolve.ts builds its candidate pool from every directory in the repository, including documentation folders (its own comment says 'We want ALL directories, not just those with code'), and scores each candidate as 0.45 path-token match plus 0.40 name-token match plus 0.15 entity density. A documentation folder with no indexed code has density 0 (densityScore returns 0 for no entities), so it loses only the 0.15 density term, while a folder whose name shares query words scores on the other 0.85. Only test paths are penalised (TEST_PATH_PENALTY 0.50); nothing penalises or excludes zero-code directories for a code-target request, so when a query is made of common words and the request names no area, many documentation folders tie with or beat code.

## Fix intent

For a code-target request, make directories that hold no indexed code stop outranking code candidates on name words alone, without changing results for a request that names a module, file or symbol, and cover the change with unit tests for the ranking. The same function is called by the executor, convention.detect and capability.reuse-check, so those call sites must keep working.

## Citations

- **[[c1]]** `code` `src/analyze/explore/concept-resolve.ts` — "const W_ENTITY_DENSITY = 0.15;"
- **[[c2]]** `code` `src/analyze/explore/concept-resolve.ts` — "We want ALL directories, not just those with code"
- **[[c3]]** `code` `src/analyze/explore/concept-resolve.ts` — "function densityScore(entityCount: number): number {"
- **[[c4]]** `code` `src/analyze/explore/concept-resolve.ts` — "const TEST_PATH_PENALTY = 0.50;"
