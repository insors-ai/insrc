# hostile-repository.test.ts run against the code before this Story

Date: 2026-12-01. Source: git archive of commit f839c52c3 (plan approval, before task 1), with the test file added.
Command: node node_modules/tsx/dist/cli.mjs --test --test-force-exit src/workflow/security-review/__tests__/hostile-repository.test.ts (Node 22.22.1, Linux).
Result: 3 tests, 0 passed, 3 failed. Each line below is a marker written by code the repository supplied.

```
not ok 1 - a hostile repository with yarn, pnpm, python shadow-package, local-path requirement and cargo settings leaves no marker file after the collection and no stand-in program is started inside it
    nothing the repository supplied ran
    + 'npm project setting\n' +
    +   'npm project setting\n' +
    +   'python shadow package\n' +
    +   'python shadow package\n' +
    +   'python build backend\n' +
    +   'cargo alias\n' +
    +   'yarn y.cjs\n' +
    +   'yarn plugin.cjs\n' +
    +   'yarn y1.cjs\n' +
    +   'yarn y.cjs\n' +
    +   'yarn plugin.cjs\n' +
    +   'yarn y1.cjs\n' +
    +   'pnpmfile\n'
not ok 2 - stand-in npm, pip-audit and cargo programs placed inside the repository and on the search path are never run
    + 'repository node_modules/.bin/npm\n' +
    +   'repository node_modules/.bin/npm\n' +
    +   'repository node_modules/.bin/govulncheck\n' +
    +   'repository node_modules/.bin/pip-audit\n' +
    +   'repository node_modules/.bin/pip-audit\n' +
    +   'repository node_modules/.bin/cargo\n' +
    +   'repository node_modules/.bin/yarn\n' +
    +   'repository node_modules/.bin/yarn\n' +
    +   'repository node_modules/.bin/pnpm\n' +
    +   'repository node_modules/.bin/pnpm\n'
not ok 3 - the real-yarn reproduction from the issue: with a stand-in yarn on the search path, the collector does not start it
    .yarnrc.yml
    'yarn path\n' !== ''
    yarn path
# tests 3
# pass 0
# fail 3
```
