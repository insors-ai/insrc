<!-- insrc:artifact ISSUE-fe955b3b79a7a949 -->

# Let an analyzer text search leave out test files without dropping hits

## Reproduction

1. Start insrc_analyze_step on the insrc repository with a request whose scopeRef is the module src/workflow/security-review and the question 'which package ecosystems and languages does the dependency audit recognise, and where is that defined?'. 2. In the plan, include a search.text exploration with pattern 'pnpm-lock\.yaml|yarn\.lock|package-lock\.json|Cargo\.lock|go\.sum|poetry\.lock|Pipfile\.lock' and glob '*.ts'. 3. Read the answer parts. Observed on 2026-12-02: the answer was divided into 3 parts of about 49,000 characters each, and part 2 alone held 111 hits (from e3.hits[78] on), every one in a __tests__ file. Where the first 78 hits went was not checked. Expected: a way to ask for a text search over source files only, or to have test-file hits reported apart from source hits, so a pattern that is mostly named in tests does not take up the answer. The search is complete by design, so the expected fix is not to cut hits silently.

## Root cause

search.text takes only pattern, glob, caseInsensitive and path (SearchTextParams) and returns every hit with its whole line by design (runCompleteSearch: a search that does not finish is a failed lookup, never a partial result). Nothing in it knows about test files: there is no option to leave them out or to group them apart, whereas concept.resolve halves test paths (TEST_PATH_PENALTY). The glob option is a file-name filter: the Node fallback in the grep tool tests the glob against the file name only, so a planner has no dependable way to exclude a __tests__ folder. A pattern that is written in many tests therefore fills the answer with test lines, and because the answer step keeps every hit, it is divided into more parts of about 49,000 characters each.

## Fix intent

Give an analyzer text search a dependable way to restrict itself to source files, or to report test-file hits separately from source hits, while keeping the existing rule that a search is complete and that nothing is dropped without being said. Existing callers (the executor and config.trace) must keep their present results unless they ask for the new behaviour.

## Citations

- **[[c1]]** `code` `src/analyze/explore/search-text.ts` — "interface SearchTextParams {"
- **[[c2]]** `code` `src/analyze/explore/search-text.ts` — "The analyzer's text search: every hit with its whole line."
- **[[c3]]** `code` `src/daemon/tools/builtins/search/grep.ts` — "if (globRe && !globRe.test(name)) { continue; }"
- **[[c4]]** `code` `src/analyze/explore/concept-resolve.ts` — "const TEST_PATH_PENALTY = 0.50;"
