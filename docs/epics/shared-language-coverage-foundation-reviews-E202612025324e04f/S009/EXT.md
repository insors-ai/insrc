<!-- insrc:artifact EXT-5324e04f06fc2842-s9 -->

# Extend: shared-language-coverage-foundation-reviews — Run a complete audit in one step

> **Extends Epic `shared-language-coverage-foundation-reviews`** — this builds on existing docs + code; no new Epic was created.

**Scope:** M   ·   **New Story:** `s9`

Extends Epic `shared-language-coverage-foundation-reviews` (DEF-5324e04f06fc2842), building on its approved HLD-5324e04f06fc2842 and the drafted LLDs of s1 and s2: adds one Story, s9, that owns the assembly of dispatch, advisory lookup, coverage entries and the stop rule, and its wiring into the security review. It does not change any existing Story's acceptance criteria.

## Added Story

### s9: Run a complete audit in one step

**User value:** A reviewer who runs the security review gets one audit that finds every language's projects, looks up advisories for the public packages, records every outcome as a coverage entry and stops with a named reason when coverage is missing, without each language epic building that assembly again.

**Acceptance criteria:**
- **ac1:** Given a repository whose projects are all audited by registered language units, when the security review runs, then the review completes, and every dependency of every project has its advisory outcome (matched, clean, not checked or unavailable) present as a coverage entry.
- **ac2:** Given dependencies the review cannot look up (a private package, a git or tarball source, an undeclared proxy, an unknown source), when the security review runs, then each appears as not checked with its reason and never as clean, and those dependencies alone do not stop the review.
- **ac3:** Given an advisory service that is unreachable or answers unreadably, when the security review runs, then the affected packages appear as unavailable and the review stops, naming them and what would resolve it.
- **ac4:** Given a unit that failed or could not run, a graph that could not be established, a refused tooling session or an ecosystem no unit recognises, when the security review runs, then the review stops, returns no findings and no clean verdict, and names what is missing and what would resolve it.
- **ac5:** Given a repository whose only audited projects are npm, pip-family or cargo, which the existing audit handles, when the security review runs, then those audits behave as they do today.

## Building on

- `existing-epic` 5324e04f06fc2842
- `code` src/workflow/security-review/collect-dependency-advisories.ts:64 — readonly unavailableSources: readonly string[];
- `code` src/workflow/security-review/dependency-sbom-evidence-provider.ts — export function createDependencySbomEvidenceProvider(repoPath: string): EvidenceProvider {
- `doc` docs/epics/shared-language-coverage-foundation-reviews-E202612025324e04f/HLD.md

## Next

Proposed HLD amendment `AMD-5324e04f06fc2842-1` (pending approval — it adds the new Story's boundary).

Approve the HLD amendment (`AMD-5324e04f06fc2842-1`) and the updated Epic, then run `design.story` for the new Story `s9` to produce its LLD.

```
insrc_workflow_step phase=start workflow=design.story params={"epicHash":"5324e04f06fc2842","storyId":"s9"}
```
