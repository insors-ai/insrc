# Task t3: the approval and tool tests that run without workers

Run on 2026-12-07 on the tree of commit `74894db5e` (task t3), Node 22.22.1, Linux. Each file in its own process:

    node --import tsx --test --test-force-exit <file>

Files: every `*.test.ts` under `src/daemon/tools/` and every approval test elsewhere (`src/cli/services`,
`src/config`). The two new test files of this bugfix under `src/daemon/threads/` use workers and are not counted.

None of these files was changed by this bugfix (`git diff b7871dbed 74894db5e -- <files>` is empty).

## Result: 147 of 151 files pass; 4 fail the same way before and after

The four were run again on this tree and on a copy of commit `b7871dbed`, before any task of this bugfix. The
failing test names and counts are identical, so this bugfix neither causes nor fixes them:

| File | Passing / failing tests, before and after |
|------|-------------------------------------------|
| `src/daemon/tools/__tests__/approval-class-mapping.test.ts` | 5 / 2 (schema snapshot, git tool count) |
| `src/daemon/tools/builtins/git/__tests__/git-approval.test.ts` | 5 / 2 (input schema snapshots) |
| `src/daemon/tools/builtins/file/__tests__/live-store-file-refusal.test.ts` | 1 / 1 |
| `src/daemon/tools/builtins/search/__tests__/grep-live-store.test.ts` | 2 / 1 |

## Every file and its result

    ok src/cli/services/__tests__/approval-subscribe.test.ts
    ok src/config/__tests__/tools-common-approval.test.ts
    ok src/daemon/tools/__tests__/agent-loop-unchanged.test.ts
    ok src/daemon/tools/__tests__/approval-broker.test.ts
    FAIL src/daemon/tools/__tests__/approval-class-mapping.test.ts
    ok src/daemon/tools/__tests__/approval-ipc.test.ts
    ok src/daemon/tools/__tests__/approval-matrix.test.ts
    ok src/daemon/tools/__tests__/approval-policy.test.ts
    ok src/daemon/tools/__tests__/approval-types.test.ts
    ok src/daemon/tools/__tests__/call-handler.test.ts
    ok src/daemon/tools/__tests__/call-tool-identity.test.ts
    ok src/daemon/tools/__tests__/call-tool-workflow.test.ts
    ok src/daemon/tools/__tests__/call-tool.integration.test.ts
    ok src/daemon/tools/__tests__/call-tool.test.ts
    ok src/daemon/tools/__tests__/child-process-inventory.test.ts
    ok src/daemon/tools/__tests__/conversion-roles.test.ts
    ok src/daemon/tools/__tests__/convert-text.live.test.ts
    ok src/daemon/tools/__tests__/convert-text.test.ts
    ok src/daemon/tools/__tests__/cross-check.test.ts
    ok src/daemon/tools/__tests__/direct-spawn-tools-cancellation.test.ts
    ok src/daemon/tools/__tests__/executor-abort.test.ts
    ok src/daemon/tools/__tests__/executor-approval.test.ts
    ok src/daemon/tools/__tests__/executor.test.ts
    ok src/daemon/tools/__tests__/failure-mapping.test.ts
    ok src/daemon/tools/__tests__/failure-types.test.ts
    ok src/daemon/tools/__tests__/fixture-lifetime.test.ts
    ok src/daemon/tools/__tests__/hooks-context.test.ts
    ok src/daemon/tools/__tests__/output-schema.test.ts
    ok src/daemon/tools/__tests__/provenance.test.ts
    ok src/daemon/tools/__tests__/shell-helper-abort.test.ts
    ok src/daemon/tools/__tests__/shell-helper-bytes.test.ts
    ok src/daemon/tools/__tests__/shell-helper-tree-kill.test.ts
    ok src/daemon/tools/__tests__/shell-helper.test.ts
    ok src/daemon/tools/__tests__/spawn-managed.test.ts
    ok src/daemon/tools/__tests__/tool-hooks.test.ts
    ok src/daemon/tools/__tests__/tool-signal.test.ts
    ok src/daemon/tools/__tests__/tools-call-cancellation.test.ts
    ok src/daemon/tools/__tests__/typecheck-config.test.ts
    ok src/daemon/tools/__tests__/typed-git-tools.test.ts
    ok src/daemon/tools/builtins/cloud/aws/__tests__/logs-parity.test.ts
    ok src/daemon/tools/builtins/code/__tests__/class-fields.test.ts
    ok src/daemon/tools/builtins/code/__tests__/class-locate.test.ts
    ok src/daemon/tools/builtins/code/__tests__/class-references.test.ts
    ok src/daemon/tools/builtins/code/__tests__/migration-walk.test.ts
    ok src/daemon/tools/builtins/code/__tests__/orm-scan.test.ts
    ok src/daemon/tools/builtins/data/__tests__/lineage.test.ts
    ok src/daemon/tools/builtins/db/__tests__/leased-tools.test.ts
    ok src/daemon/tools/builtins/docs/__tests__/docs-tools.test.ts
    FAIL src/daemon/tools/builtins/file/__tests__/live-store-file-refusal.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-approval.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-auth-hosts.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-capture.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-compat.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-convert-text.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-coverage.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-dash-safe.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-exec.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-failure-net.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-failures.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-family-tools.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-field-pattern.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-inputs.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-live.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-op-schema.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-op-table-args.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-op-table-qs.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-output-schemas.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-parser.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-parsers.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-search-inputs.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-timeouts.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-tracker-diagnostic.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-tracker-family.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-tracker-mapped-ops.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-tracker-registration.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/gh-typed-call.test.ts
    ok src/daemon/tools/builtins/gh/__tests__/pr-view-fields.test.ts
    ok src/daemon/tools/builtins/git/__tests__/diff.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-abort.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-added-inputs.test.ts
    FAIL src/daemon/tools/builtins/git/__tests__/git-approval.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-cat-file-timeout.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-cat-file-tree-kill.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-config.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-coverage.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-diff-against-worktree.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-diff-paths.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-diff-tree.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-failures.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-inspect.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-log-first-parent.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-ls-files-budget.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-ls-remote.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-ls-tree-full-tree.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-maintenance.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-merge-tree.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-objects.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-parsers.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-patch.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-path-history-full.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-path-history.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-push-configured.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-read-cut.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-registration.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-rev-list-parents.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-rm.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-safe-ref-equivalence.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-setup.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-shared-deadline.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-stage-force.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-status-paths.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-text.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-tools-integration.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-tree.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-unsafe-before-approval.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-update-ref.test.ts
    ok src/daemon/tools/builtins/git/__tests__/git-worktree-start-point.test.ts
    ok src/daemon/tools/builtins/git/__tests__/op-table.test.ts
    ok src/daemon/tools/builtins/graph/__tests__/graph-guard.test.ts
    ok src/daemon/tools/builtins/graph/__tests__/graph-query.test.ts
    ok src/daemon/tools/builtins/http/__tests__/transport.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-answers.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-approval.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-argv.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-comment-link.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-coverage.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-docs.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-failures.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-family.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-inputs.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-live.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-output-schemas.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-output-validation.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-parser.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-parsers.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-project-auth.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-registration.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-spawn-only.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-workitem-changes.test.ts
    ok src/daemon/tools/builtins/jira/__tests__/jira-workitem-reads.test.ts
    ok src/daemon/tools/builtins/k8s/__tests__/k8s-spawn-parity.test.ts
    ok src/daemon/tools/builtins/notify/__tests__/recipient-results.test.ts
    ok src/daemon/tools/builtins/notify/__tests__/smtp-dependencies.test.ts
    ok src/daemon/tools/builtins/pkg/__tests__/pkg-audit.test.ts
    ok src/daemon/tools/builtins/search/__tests__/grep-compatibility.test.ts
    ok src/daemon/tools/builtins/search/__tests__/grep-core.test.ts
    FAIL src/daemon/tools/builtins/search/__tests__/grep-live-store.test.ts
    ok src/daemon/tools/builtins/search/__tests__/grep-omitted.test.ts
    ok src/daemon/tools/builtins/shell/__tests__/exec-detached-parity.test.ts
    ok src/daemon/tools/builtins/ssh/__tests__/ssh-spawn-parity.test.ts
    ok src/daemon/tools/builtins/test/__tests__/test-runner-parity.test.ts
