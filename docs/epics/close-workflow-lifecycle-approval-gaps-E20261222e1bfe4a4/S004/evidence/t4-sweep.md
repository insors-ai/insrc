# s4/t4: existing workflow and daemon tests with and without t4

Run on 2026-12-28 at commit f03b4213d (t4 and its fix). Baseline: t4's source files checked out from 7fabfa8af~1 (after t3, before t4), every failing file rerun.

## Workflow: all 429 test files under src/workflow, each run alone (npx tsx --test --test-force-exit, 180 s cap)

422 files pass. The 7 that fail fail identically before t4:

| File | With t4 | Before t4 |
| --- | --- | --- |
| `src/workflow/convert/__tests__/convert-preview.test.ts` | # pass 3 # fail 1  | # pass 3 # fail 1  |
| `src/workflow/runners/build/__tests__/range-base.test.ts` | # pass 46 # fail 1  | # pass 46 # fail 1  |
| `src/workflow/team/__tests__/signoff-registration.test.ts` | # pass 1 # fail 1  | # pass 1 # fail 1  |
| `src/workflow/__tests__/artifact-write-inventory.test.ts` | # pass 9 # fail 1  | # pass 9 # fail 1  |
| `src/workflow/__tests__/docs-ids.test.ts` | # pass 0 # fail 1  | # pass 0 # fail 1  |
| `src/workflow/__tests__/id-removal.test.ts` | # pass 0 # fail 1  | # pass 0 # fail 1  |
| `src/workflow/__tests__/lld-authoring-gates.test.ts` | # pass 26 # fail 1  | # pass 26 # fail 1  |

## Daemon: npm test harness over src/workflow/**/*.test.ts and src/daemon/**/*.test.ts (run 907e4520-cda1-4894-a29e-de796fcc1ae4)

The harness ran 112 daemon files before the 55-minute limit stopped it (94 passed, 18 failed). The failures already known on this branch (handler-runtime, repo-call-audit, repo-call-table, daemon-doc-repo-table, boot-steering-refresh) are unrelated to the schema gate. Each other failing file, run alone with and without t4:

| File | With t4 | Before t4 |
| --- | --- | --- |
| `src/daemon/__tests__/build-commands-doc.test.ts` | # pass 3 # fail 1  | # pass 3 # fail 1  |
| `src/daemon/__tests__/config-boot-reconcile.test.ts` | # pass 3 # fail 2  | # pass 3 # fail 2  |
| `src/daemon/__tests__/daemon-ctl-node-path.test.ts` | # pass 9 # fail 1  | # pass 9 # fail 1  |
| `src/daemon/__tests__/daemon-ctl-source.test.ts` | # pass 0 # fail 1  | # pass 0 # fail 1  |
| `src/daemon/__tests__/linux-installed-lifecycle.test.ts` | # pass 0 # fail 1  | # pass 0 # fail 1  |
| `src/daemon/__tests__/managed-release-bootstrap.test.ts` | # pass 1 # fail 1  | # pass 1 # fail 1  |
| `src/daemon/__tests__/managed-release-inventory.test.ts` | # pass 0 # fail 1  | # pass 0 # fail 1  |
| `src/daemon/__tests__/managed-release-staging.test.ts` | # pass 2 # fail 2  | # pass 2 # fail 2  |
| `src/daemon/__tests__/managed-temp-sweep.test.ts` | # pass 4 # fail 4  | # pass 4 # fail 4  |
| `src/daemon/__tests__/model-literal-scan.test.ts` | # pass 2 # fail 1  | # pass 2 # fail 1  |
| `src/daemon/__tests__/repo-completeness.test.ts` | # pass 0 # fail 1  | # pass 0 # fail 1  |
| `src/daemon/__tests__/client-family.test.ts` | # pass 2 # fail 0  | # pass 2 # fail 0  |
| `src/daemon/__tests__/search-filter.test.ts` | no result | no result |

No test that lists .insrc contents needed a fixture change.
