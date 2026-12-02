<!-- insrc:artifact ISSUE-4070496962fd438d -->

# Stop the security review from executing code in the reviewed repository

## Reproduction

Verified on Linux with Yarn 1.22.22 installed in a temporary folder.

1. Create a git repository with a package manifest, a yarn lock file, one source file, and a script inside the repository that appends a line to a marker file and prints a fake registry address.
2. Point Yarn at that script with `yarnPath` in `.yarnrc.yml` (first case) or `yarn-path` in `.yarnrc` (second case).
3. Run the dependency advisory collection with only the source file as the review target.

Observed in both cases: the repository's script ran with the arguments `config get registry` and wrote the marker file. The collection then recorded the yarn manager as unsupported, so no audit was requested, but the code had already run. The address printed by the script was recorded as the configured destination.

Expected: reviewing a repository never executes any file from it.

The reproduction called the collector directly, with the registered-repository check replaced by a test stub; the review step calls the same collector. pnpm and Yarn 2 or later were not tested. npm was not tested for this.

## Root cause

The collector resolves each npm, pnpm or yarn registry address by running the manager itself, `config get registry`, with the manifest directory of the reviewed repository as the working directory. This happens for every detected manifest directory before the check that decides whether the review targets cover that manager, so the targets do not limit it. The command inherits the daemon's user and environment. Yarn lets a repository's own configuration name the program that Yarn runs for any command, so running Yarn inside an untrusted repository executes that program.

A second path exists by reading the code, not by test: when a manager is covered, the shared package audit tool runs `yarn audit --json` or `pnpm audit --json` in the same directory, which goes through the same binary selection.

## Fix intent

A security review must not execute any file or program chosen by the reviewed repository, both when resolving the configured destination and when auditing a covered manager. This includes manifest directories outside the review targets.

Where a manager cannot be run without letting the repository choose what executes, the review must not run it and must report that source as unverified coverage, not as clean.

Behaviour has to be established for pnpm and for newer Yarn releases and covered by tests that fail if a repository-supplied program runs. Whether the Python audit path can execute repository code through dependency builds has not been investigated and should be checked during design.

## Citations

- **[[c1]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:113` — "const result = await runConfigGet([manager, 'config', 'get', 'registry'], manifestDir);"
- **[[c2]]** `code` `src/workflow/security-review/collect-dependency-advisories.ts:532` — "const configuredDestination = await resolveConfiguredDestination(manager, manifestDir);"
- **[[c3]]** `code` `src/daemon/tools/builtins/pkg/index.ts:182-183` — "case 'yarn':   return { argv: ['yarn', 'audit', '--json'],   expectsJson: false, nonZeroOk: true };"
- **[[c4]]** `code` `src/workflow/security-review/handle-security-review-step.ts:347` — "const collectAdvisories = testDeps.collectDependencyAdvisories ?? collectDependencyAdvisories;"
- **[[c5]]** `analyze-bundle` `Callers of collectDependencyAdvisories and the registry lookup in the dependency advisory collector`
