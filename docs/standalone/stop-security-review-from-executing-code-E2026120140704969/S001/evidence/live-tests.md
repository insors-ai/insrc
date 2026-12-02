# Live tests: the real programs against a hostile repository

Date: 2026-12-01, Linux. Node v22.22.1, npm 10.9.4, pip-audit 2.10.1, pnpm 12.25.1 and Yarn 4.19.0 (installed in a temporary folder with install scripts disabled), 2.1.333 (Claude Code).
Command: INSRC_LIVE_TESTS=1 node node_modules/tsx/dist/cli.mjs --test --test-force-exit hostile-repository.live.test.ts collect-dependency-advisories.live.test.ts

```
ok 1 - collectDependencyAdvisories against a real poetry project: pip-audit is given the exact PyPI pin alone, never invokes pip, and the excluded private dependency is only ever recorded as not audited
ok 2 - real npm audit from an audit folder against a local registry stand-in returns mapped results for a workspace lockfile and runs nothing from a hostile repository
ok 3 - real pip-audit with a repository pip package and a local-path requirement runs nothing
ok 4 - real pnpm and real current Yarn, when installed, are not started by the collector
# pnpm 12.25.1
# yarn 4.19.0
ok 5 - real claude with the review's session arguments, a dummy key and an unreachable address runs no repository hook or apiKeyHelper, from settings.json and settings.local.json
# tests 5
# pass 5
# fail 0
# skipped 0
```

cargo and govulncheck are not installed on this machine, so no live test covers them; the integration test uses stand-ins for both.

## Re-run after code review round 1

Date: 2026-12-01, Linux, on the code at commit e5312211d. The one later commit (b997b55bd) only moves one note in the Python export and was not re-run live.
Same versions and command as above: 5 tests, 5 passed, 0 skipped.
The npm test was then run on its own with npm 11.21.3 in place of 10.9.4 (installed in a temporary folder with install scripts disabled): 1 passed.

The npm test now gives npm user settings (`offline=true`, `omit=dev`, `workspaces=false`) and environment values (`NODE_ENV=production`, `npm_config_offline=true`) under which the earlier command asked about fewer packages or none and still succeeded. It requires the development dependency and the workspace member's dependency at the registry stand-in.

cargo and govulncheck are still not installed, so no live test covers them.

After the project `.npmrc` stopped being a required review target (its registry lines are bound into the content identity instead), the npm test was run again without `.npmrc` among its targets, with npm 10.9.4: 1 passed.

## Re-run after the gate rounds of the revised plan

Date: 2026-12-02, Linux, on the code at commit c1902f001 (the last t3 fix). Same versions as above: Node v22.22.1, npm 10.9.4, pip-audit 2.10.1, pnpm 12.25.1, Yarn 4.19.0, Claude Code 2.1.333. 5 tests, 5 passed, 0 skipped. The npm test was also run on its own with npm 11 (installed in a temporary folder with install scripts disabled): 1 passed. cargo and govulncheck are not installed, so no live test covers them.


## Re-run after the second code review's fixes

Date: 2026-12-02, Linux, on the code at commit a7d4c42c5. Node v24.21.0 (the shell's own; the gate runs under v22.22.1), npm 11.19.0, pip-audit 2.10.1, Claude Code 2.1.333. Command as above.
Result: 5 tests, 4 passed, 0 failed, **1 skipped**. The skipped test is the one for real pnpm and Yarn: neither is installed on this machine this time, so unlike the earlier runs it did not run. cargo, cargo-audit and govulncheck are not installed either, so no live test covers them (the integration test uses stand-ins, now named `cargo-audit`).

The npm test's lockfile now takes its packages from the registry stand-in the audit asks, not from `registry.npmjs.org`: since the second review's fix the public registries count as covered by an audit only when the audit asks one of them, and the stand-in is not.

## Re-run after the third code review's fixes

Date: 2026-12-02, Linux, on the code at commit 65d5ec675. Node v24.21.0 (the shell's own; the gate runs under v22.22.1), npm 11.19.0, pip-audit 2.10.1, Claude Code 2.1.333. Command as above.
Result: 5 tests, 4 passed, 0 failed, **1 skipped** (real pnpm and Yarn are not installed on this machine, so that test did not run). cargo, cargo-audit and govulncheck are not installed either; no live test covers them.
