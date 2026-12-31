<!-- insrc:artifact ISSUE-54faf7734c753938 -->

# The full test suite fails on Linux: about 100 test files, from several separate causes

## Reproduction

Run all test files on Linux with Node 22.22.1. On 2026-12-07 the sweep through `npm test` ran 1,527 files: 1,405 passed, 113 failed and 9 timed out. Expected: every file passes, or says clearly that it was skipped and why.

Of the files that did not pass, 101 failed the same cases with and without bugfix 276a059d, so they are older than it. On 2026-12-08 those 101 files were run one by one, directly, on a clean copy of commit 826f4d0af. 88 still failed and 13 passed. None of the failures that were re-run with an empty home folder passed, so this user's settings do not explain them (the files whose names start with `connection-manager` were left out of that run).

The 101 files by cause:

**15: test worker threads cannot load the source.** executor-qualification, executor-relay, channel, main-services, maintenance-lock, purge-shared, registry-board, router, worker-stores, cross-thread-stores, store-guard, store-health-threads, lance-cross-thread, lock-manager, lock-manager-threads.

**17: the Java build tool does not run.** source-release-promotion, connection-manager-compatibility, -corpus, -isolation, -kotlin-draft, -kotlin-entry, -kotlin-model, -kotlin-mutation, -kotlin-owner, -kotlin-render, -kotlin-removal, -kotlin-test, -kotlin-transport, -kotlin-wire, -packaging, -parity, -privacy.

**7: the test needs another platform, host or tool.** composed-probe-logs, removal-production-affinity, session-service-isolation, source-actor-boot, source-transaction-host, project-memory-isolation, grep-live-store.

**49: not yet diagnosed.** provider-failure-kinds, role-router, role-router-global-tiers, cli-services-sites, s5-tests-typecheck, daemon-ctl-install-marker, daemon-stop-forced, installer-defs, retired-roles, tier-defaults, build-commands-doc, daemon-ctl-node-path, daemon-ctl-source, daemon-doc-repo-table, handler-runtime, linux-installed-lifecycle, managed-release-bootstrap, managed-release-inventory, managed-release-staging, model-literal-scan, on-demand-open, repo-call-audit, repo-call-table, repo-completeness, driver-field-audit, duckdb-file-driver, session-cleanup, session-release-gate, session-source-inventory, module-state-inventory, worker-model-registry, approval-class-mapping, live-store-file-refusal, git-approval, doc-relations-provider, summary-sweep-progress, workflow-run-dispatch, connection-manager-release, project-memory-platform-evidence, project-memory-resource-evidence, source-actor-native, source-installation, storage, artifact-write-inventory, docs-ids, id-removal, lld-authoring-gates, convert-preview, range-base.

**13: pass when run directly,** although they failed in the sweep: invariants, pipeline-outcome, ollama-readonly-session, client-family, session-resources, git-registration, todos-lmdb, traversal, define-extend-gate, gate-approve, plan-gate, completion-record, test-record.

The sweep also had 21 files whose results differed between the two versions. 13 of them passed when run again one at a time. Of the other 8: git-hooks-methods, git-update-ref, feedback-carry-finalize, tracker-issue-persistence and build-record pass every case but the process does not always end; search-guard fails one case; oracle-live-probe needs a live service; other-kv-probes takes about two minutes.

## Root cause

There is no single cause.

1. Several tests start a worker thread straight from a `.ts` helper file. Node can read the TypeScript, but the source imports its neighbours by `.js` names, and without the development loader those files are not found (`ERR_MODULE_NOT_FOUND`). The daemon's own worker starter registers the loader for exactly this reason; these tests do not.

2. The Java build tool pinned by the repository is Gradle 8.10.2 and this machine's Java is 25.0.5.1. The build stops with only that version number as its error, so the tests that build the JetBrains code fail.

3. Seven tests assume macOS paths or tools (`/private/tmp`, a Homebrew PostgreSQL), a dedicated test host, a qualified file system, a downloaded archive or an installed `rg`, and fail instead of skipping.

4. The remaining 49 have not been diagnosed. Some report that a checked list in the test no longer matches the code, and some that an expected value differs, but whether the test or the code is wrong has not been established for any of them.

## Fix intent

Every test file passes on a supported Linux machine, or is skipped with a stated reason when its platform, host or tool is absent. Tests that start worker threads load the source the same way the daemon does. The Java tests run with a Java version the build tool supports, and say so plainly when none is present. Each of the undiagnosed files is diagnosed, and for each one the wrong side, test or code, is corrected; a test is not weakened just to make it pass, and a real fault in the code found this way is tracked as its own bug if it is large. Test processes end when their tests have finished. A full sweep then gives a result that can be trusted to show new failures.

## Citations

- **[[c1]]** `doc` `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-end-to-end.md`
- **[[c2]]** `doc` `docs/standalone/make-tools-their-approvals-work-daemon-E20261207276a059d/S001/evidence/t5-sweep-before.txt`
- **[[c3]]** `code` `src/daemon/threads/__tests__/main-services.test.ts:46`
- **[[c4]]** `code` `src/db/__tests__/store-guard.test.ts:121`
- **[[c5]]** `code` `src/shared/locks/__tests__/lock-manager-threads.test.ts:51`
- **[[c6]]** `code` `src/daemon/threads/workers.ts` — "Node's native TS stripping cannot resolve NodeNext .js imports to .ts."
- **[[c7]]** `code` `jetbrains-plugin/gradle/wrapper/gradle-wrapper.properties:3` — "gradle-8.10.2-bin.zip"
