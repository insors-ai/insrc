<!-- insrc:artifact ISSUE-8564c5c383af5c83 -->

# Report skipped package managers as unverified coverage in the security review

## Reproduction

Verified on Linux by calling the dependency advisory collector and the report assembly on temporary git repositories, with the registered-repository check replaced by a test stub and one source file as the only review target.

Three repositories were used:
1. A package manifest and lock file pinning lodash 4.17.11, a release with published advisories.
2. A package manifest declaring that dependency, with no lock file.
3. A Python project file pinning jinja2 2.10, with no other dependency files.

Observed in all three: the manager was detected and recorded as unsupported, no audit was run, and the unresolved and unavailable lists were both empty. The report section read "Confirmed affected dependencies: None confirmed." and "Unverified coverage: None."

Expected: the report lists each detected manager that was not audited as unverified coverage, with the reason.

## Root cause

When the collector finds that the review targets do not cover a detected manager's dependency files, it records the manager only as unsupported in the per-manager mode list and moves on. It adds nothing to the unresolved dependencies or the unavailable sources. The security review report is built from the matches and those two lists and does not carry the per-manager mode list, so the skipped audit disappears from the report and its coverage section says there are no gaps.

## Fix intent

Every detected package manager that is not audited appears in the report as unverified coverage, naming the manager, the directory and why it was skipped. A report may say there is no unverified coverage only when every detected manager was audited and returned a usable result.

## Citations

- **[[c1]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:534-537` — "perManagerMode.push({ manager, mode: 'unsupported', configuredDestination });"
- **[[c2]]** `code` `src/workflow/security-review/run-security-review.ts:130` — "const gapsSection = [...advisoryEvidence.unresolvedDependencies, ...advisoryEvidence.unavailableSources].length > 0"
- **[[c3]]** `code` `src/workflow/security-review/run-security-review.ts:156` — "unresolvedDependencies: advisoryEvidence.unresolvedDependencies,"
- **[[c4]]** `analyze-bundle` `Callers of collectDependencyAdvisories and the registry lookup in the dependency advisory collector`
