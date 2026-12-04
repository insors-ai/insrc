<!-- insrc:artifact ISSUE-cab5701fbefab736 -->

# Prove owned Windows command descendants have closed before build publication

## Reproduction

On a genuine native Windows runner, use Node 22.22.1 and enable INSRC_BUILD_CONFIRM_CLOSURE=1. Run an otherwise successful command through processScope, then drain the scope. Expected: the scope can positively establish closure of the complete owned process tree and record matching admission/close/disposal evidence before publication. Actual code path: after the direct child's close event, disposal returns 'unknown' unconditionally on win32, so a successful command cannot yield a confirmed closed strict run. The installer dev-git, dev-delivery and dev-worker paths force strict closure themselves, so unsetting the caller environment cannot repair the route. Native runtime-foundation qualification cannot complete its real dev build or certify Windows this way. This reproduction is established by source-path inspection; no native Windows execution is claimed yet. [[c1]] [[c3]] [[c4]] [[c5]] The approved foundation plan requires genuine native Windows evidence; macOS tests or archive metadata do not satisfy it. [[c7]]

## Root cause

The shared coordinator creates retained POSIX process groups and checks their disposal, but its Windows branch has no equivalent retained descendant-ownership proof: disposal returns unknown even after the command child closes. Its Windows cancellation also addresses only the direct child. [[c1]] The separate application helper observeOwnedProcessDisposal explicitly returns group_state_unknown on Windows for the same limitation, so it is not a reusable proof-producing alternative. [[c2]] The analyzer identifies 29 coordinator importers, including source preparation, publisher/control packaging and the qualification harness; direct import/config searches confirm the strict production callers. Graph completeness is not established, so those counts are not a claim of exhaustive dynamic call coverage. [[c3]] [[c4]] [[c5]] [[c6]] This is a shared command-ownership prerequisite rather than a runtime asset checksum, Node version or Ollama failure.

## Fix intent

Provide one coherent native Windows owned-command mechanism that admits descendants under retained ownership before they can escape, supports bounded cancellation and owner death, and positively records complete closure or explicit uncertainty through the existing coordinator/observer contracts. Preserve POSIX behavior and admission/close/disposal journals; uncertainty must continue to block cleanup/publication. Qualify the change on an actual Windows runner with descendant/parent-exit/cancellation/uncertainty cases and the affected source build, publisher/control and fresh-runtime qualification paths. Do not substitute PID scans, taskkill, direct-child exit alone, a disabled closure flag, elevated commands, or foreign-platform tests. Keep S4 daemon lifecycle, S5 migrations, S7 IDE bridge and current host daemon/Ollama operations outside this correction. This issue supplies the missing prerequisite for 446ae69566d352dd/s1 T10 and does not waive its Windows acceptance. [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] [[c6]] [[c7]]

## Citations

- **[[c1]]** `code` `scripts/test-harness/process.mjs:24-66` — "if (process.platform === 'win32') return 'unknown';"
- **[[c2]]** `code` `src/shared/process-group.ts:31-46` — "if (process.platform === 'win32' || child.pid === undefined) return { state: 'unknown', reason: 'group_state_unknown' };"
- **[[c3]]** `code` `src/installer/dev-worker.ts:211` — "INSRC_BUILD_CONFIRM_CLOSURE: '1'"
- **[[c4]]** `code` `src/installer/dev-delivery.ts:39` — "INSRC_BUILD_CONFIRM_CLOSURE: '1'"
- **[[c5]]** `code` `src/installer/dev-git.ts:58` — "INSRC_BUILD_CONFIRM_CLOSURE: '1'"
- **[[c6]]** `analyze-bundle` `Windows process ownership analysis, completed 2026-11-26: module.profile/import.graph/symbol.locate/config.trace` — "Coordinator import graph reports 29 importers including scripts/build-installer-control.mjs, scripts/package-installer.mjs and scripts/qualify-runtime-foundation.mjs. Import graph completeness is not "
- **[[c7]]** `prior-artifact` `docs/standalone/complete-shared-external-node-runtime-foundation-E20261126446ae695/S001/PLAN.md:127-135` — "An unavailable native subject remains unsatisfied; recording an availability diagnostic is not a passing native test or a waiver of required BUILD acceptance."
