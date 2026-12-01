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
