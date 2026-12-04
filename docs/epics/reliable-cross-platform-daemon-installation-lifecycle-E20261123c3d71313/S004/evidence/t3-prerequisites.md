# S4/T3 prerequisite check

Task `TASK-c3d71313f34bce71-s4-t3` / insors-ai/insrc#298 received registered
implementation admission under approved PLAN2. No T3 source change has been
made while resolving the owner prerequisite below.

## Existing behavior

- `src/daemon/index.ts` eagerly imports shared paths, graph/storage and application
  modules before `main`/`declareLiveStoreOwner`. T3 must move application startup
  behind a dependency-minimal guard and dynamic import.
- `src/installer/runtime-policy.ts` constructs private runtime paths and pinned
  archive metadata; it does not resolve and verify an installed external runtime.
- `src/installer/manager-entry.ts` requires its release-local `tools/node`.
- `src/installer/installed-launcher.ts` selects that release-local Node for both
  launch and retry commands.
- `src/installer/bundle.ts` and `src/installer/safe-zip.ts` verify/require embedded
  `tools/node` inventory. `src/installer/dev-worker.ts` and
  `src/installer/dev-payload.ts` also require it.
- S002 LLD still expressly requires `tools/node` in the dev payload.

These are S1/S2 foundation responsibilities. HLD7 and S004 LLD6 instead require
one live-acquired verified external Node runtime shared by both delivery modes.
S4 must consume that real foundation, reject missing resolution and avoid a
second runtime installer, PATH fallback or fictitious production runtime peer.
The owner back-flow therefore precedes T3 production integration.

## Workflow status

T1 passed registered validation following PLAN2 approval. T2 is committed in
`6288fec05`; canonical Node22 targeted run
`0e62d2cf-1cad-4c0e-a189-1cb043e88f51` passed32/32 across five files with
confirmed actor cleanup. T2 registered checks/typecheck passed, but its verdict
withheld completion because it expects production consumers/import wiring
assigned to T3/T9. That failed verdict is retained; T2 has not been declared
complete or approved. Registered admission allowed moving to T3.

A T3 analyzer request containing a broad import-graph lookup did not return;
its local wait was terminated. Backend cancellation is unconfirmed. The source
findings above are direct reads/searches, supplemented by earlier completed S4
analyzer runs; no completed bundle is claimed for that stalled request.

A registered `design.story` start for S1 owner back-flow was initially delayed,
then returned. The complete authoring workflow reached synthesis, which refused
publication: `the content of a completed artifact cannot change; reopen it first`.
Canonical S1 JSON body/citations remain identical to the committed revision5;
no new pending S1 LLD was produced or presented. The failed publication had
already regenerated S001 Markdown and companions. Those three generated files
were archived at `/tmp/.insrc/s1-rejected-backflow-generated-files-20261126/`
and restored to their committed canonical content, leaving lifecycle metadata
and unrelated changes untouched. An unpublished recovery draft also remains at
`/tmp/.insrc/c3d71313f34bce71-s4-foundation-backflow-20261126.json`.

A later bounded analyzer pass completed, grounding the runtime foundation gap
in runtime-policy, installed consumers, bundle/dev validation and publishing.
Its graph coverage is incomplete (31 ignored relationships); direct source
reads supplement the named findings. It does not establish full call coverage.

The external-runtime correction is captured as one sized bugfix batch:
`ISSUE-446ae69566d352dd`, at
`docs/standalone/complete-shared-external-node-runtime-foundation-E20261126446ae695/ISSUE.md`.
It was approved via registered MCP at2026-11-26T06:49:25.522Z, with successful
bugfix advance. The complete design workflow produced pending
`LLD-446ae69566d352dd-s1` revision3 at
`docs/standalone/complete-shared-external-node-runtime-foundation-E20261126446ae695/S001/LLD.md`.
That design awaits its own human approval before plan/build; issue approval
does not authorize LLD approval. The separate manager action-specific
peer-gating prerequisite is excluded from this runtime batch.

Design self-check: six local acceptance groups map to planned tests; public
contracts remain unchanged and standalone/external-epic references are
distinguished. Generated ER source now represents one runtime referenced by
zero or many releases. ER, bootstrap exact-helper-exit-before-manager ordering
and component diagram sources were inspected. Browser rendering was unavailable
because the browser access host was unavailable; no visual verification or
native qualification is claimed. No code changed and no new tests were run.
GitHub tracker linking still failed because the ISSUE route incorrectly looked
for a Define artifact; local ISSUE and LLD publication succeeded. This does not
establish a GitHub issue or waive any later tracker/approval gate.

Recent daemon logs showed thousands of `git_config` calls; causation was not
established. A proposed IPC-only recovery question was withdrawn once the
workflow returned. The installed v2 daemon was observed on Node26.5.1 and has
not been stopped, restarted or modified by this work. No restart is needed for
the now-responsive bounded workflow calls.

No full test sweep, host daemon/Ollama change, workflow bypass, raw approval IPC
or untracked foundation implementation has been performed.

## Runtime correction planning update

The user approved `LLD-446ae69566d352dd-s1` revision3 via registered MCP at
2026-11-26T07:06:58.612Z. Its artifact commit and push succeeded. Tracker push
and document attachment failed on the existing ISSUE-based missing-Define
error; no successful GitHub issue binding or waiver of later gates is claimed.

The complete plan workflow produced pending `PLAN-446ae69566d352dd-s1`
revision1 at
`docs/standalone/complete-shared-external-node-runtime-foundation-E20261126446ae695/S001/PLAN.md`.
Saved-artifact checks verified10 dependency-ordered tasks,38 named task tests,
all25 exact LLD subjects, and resolved used citations. Native subjects are
assigned only to final t10, so earlier task validation cannot require future
platform evidence. The plan awaits its own human approval before build.
No implementation, test execution, platform qualification or host daemon
operation was performed during planning.
