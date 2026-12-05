# Open issues audit — 2026-11-29

**Scope:** every open issue, local and GitHub, on `insors-ai/insrc`, analyzed before
classification (an issue may have been built but never closed).
**Method:** `gh issue list --state all` (414 issues: 354 open, 60 closed) cross-referenced by
unit hash against `.insrc/artifacts/*.json` lifecycle statuses, `git log --all --grep=<hash>`,
and `docs/standalone`/`docs/epics` dirs. Tables below are generated from that cross-reference.

## Summary

| Population | Count | Verdict |
|---|---|---|
| GH open issues total | 354 | 339 tracked under 16 units, 15 manual (no unit id) |
| — units genuinely in progress | 6 units / 166 issues | keep open; active (DEF approved → EPIC draft) |
| — units built but not closed on GH | 3 units / 32 issues (+ likely #321) | close with evidence |
| — stale pre-artifact-era E-epics (built elsewhere or superseded by redesign) | 3 units / 137 issues | verify, then close |
| — singles needing verification / genuinely open | #315, #318, #321, #325 | #318 confirmed still open at HEAD; #321 likely built; #315/#325 need installer-branch verification |
| GH open, manual, no unit id | 15 | section D — mix of addressed, superseded, and open |
| Local-only open ISSUE/DEF artifacts (no GH issue) | 96 | triage backlog — E.1 |
| Local-only orphaned story chains (no ISSUE/DEF/EPIC head, children not completed) | 145 | built but never closed locally — E.2 |
| GH-closed units checked against local artifacts | 16 units | 2 with draft artifacts, 8 with completed builds, 6 with no local artifacts listed — E.3 |

## A. GitHub open issues grouped by tracked unit (339 issues, 16 units)

| Unit | Epic | Epic title | Open issues | Local head artifacts | Classification | Commits referencing unit |
|---|---|---|---|---|---|---|
| `639cd2159a87aedb` | #274 | EPIC-639cd2159a87aedb — Mistral Vibe is wired into the system through three | 56 (#274–#414) | DEF=approved, EPIC=draft | IN-PROGRESS | 3 |
| `c3d71313f34bce71` | #242 | EPIC-c3d71313f34bce71 — The installer branch no longer supplies installatio | 56 (#242–#307) | — | OPEN-NOT-STARTED | 0 |
| `2846f076fd5f785f` | #185 | EPIC-2846f076fd5f785f — A scratchpad today is a flat, unlinked Markdown fil | 42 (#185–#406) | DEF=approved, EPIC=draft | IN-PROGRESS | 20 |
| `202607196d6cfaf9` | #41 | E202607196d6cfaf9 — During long-running daemon IPC operations — a workflow  | 41 (#41–#81) | — | OPEN-NOT-STARTED | 0 |
| `20260717185807ba` | #1 | E20260717185807ba — Once a Story's plan is approved, the chain stops. | 40 (#1–#40) | — | OPEN-NOT-STARTED | 0 |
| `0765b3a578e43eec` | #155 | EPIC-0765b3a578e43eec — Insrc's general review flow does not give developer | 23 (#155–#264) | DEF=approved, EPIC=draft | IN-PROGRESS | 20 |
| `206db3426ffd4428` | #146 | EPIC-206db3426ffd4428 — Users following long-running daemon workflows, anal | 21 (#146–#184) | DEF=approved, EPIC=draft | IN-PROGRESS | 0 |
| `03f4fd3b9102aab8` | #196 | EPIC-03f4fd3b9102aab8 — The review framework has no process for running a r | 16 (#196–#225) | DEF=completed, EPIC=completed | BUILT-NOT-CLOSED | 6 |
| `b9d5c5c40df5a574` | #161 | EPIC-b9d5c5c40df5a574 — The analyzer's findings are incomplete in a way nei | 16 (#161–#176) | DEF=draft, EPIC=draft | IN-PROGRESS | 8 |
| `50cde239426d6e2a` | #195 | EPIC-50cde239426d6e2a — insrc's review framework -- design review (DEF/HLD/ | 15 (#195–#210) | DEF=completed, EPIC=completed | BUILT-NOT-CLOSED | 4 |
| `56343cf2a9c3b509` | #186 | EPIC-56343cf2a9c3b509 — Linux x86-64 daemon users currently install and upd | 8 (#186–#193) | DEF=approved, EPIC=draft | IN-PROGRESS | 0 |
| `446ae69566d352dd` | #315 | EPIC-446ae69566d352dd — Complete the shared external Node runtime foundatio | 1 (#315) | — | OPEN-NOT-STARTED | 0 |
| `9c95950064e4b916` | #321 | EPIC-9c95950064e4b916 — insrc_present cannot show a tracked-epic BUILD reco | 1 (#321) | — | OPEN-NOT-STARTED | 0 |
| `a5d5b2bb021655d0` | #325 | EPIC-a5d5b2bb021655d0 — Propagate longer time budgets through installer qua | 1 (#325) | — | OPEN-NOT-STARTED | 0 |
| `a697282df76a3c1d` | #318 | EPIC-a697282df76a3c1d — chain.ts's next-step advisor and docs/workflow.md b | 1 (#318) | — | OPEN-NOT-STARTED | 0 |
| `a9ae072ce3b7b794` | #275 | EPIC-a9ae072ce3b7b794 — CliProvider.runReadOnlySession's read-only tool res | 1 (#275) | EPIC=completed, ISSUE=approved | BUILT-NOT-CLOSED | 0 |

### A.1 Built but not closed on GitHub (recommend close with evidence)

- **`03f4fd3b9102aab8`** (GH #196 + #211–225, 16 open): review rounds/reconciliation/recovery. Local
  `DEF`/`EPIC`/`HLD`/`PLAN`/`LLD-s1..s5`/`STORY-s1..s5`/`BUILD-s1..s5`/`TESTS-s1..s5` all **completed**;
  6 commits reference the unit (e.g. `ad2f6dee1`, `fe7b99bd4`). Nothing left to build → close GH.
- **`50cde239426d6e2a`** (GH #195 + #197–210, 15 open): review framework design/code review.
  Local `DEF`/`EPIC` **completed**, 4 commits (e.g. `df1291438`). Note: the automated review
  endpoints were later removed ("being rewritten" per AGENTS.md), so the GH epic describes
  superseded behavior — close as built-then-superseded.
- **`a9ae072ce3b7b794`** (GH #275): `CliProvider.runReadOnlySession` read-only tool restriction.
  Local `EPIC`=completed, `ISSUE`=approved; commits `71de28e05`, `16bbb6800`, `96ed7c3f8`,
  `abfb4c761` implement exactly this (read-only discovery + project-config refusal). → close GH.
- **Likely also `#321` (`9c95950064e4b916`, insrc_present cannot show a tracked-epic BUILD)**: commits
  `1adb788bb`, `4a11f2a43`, `2cfda587e` reworked insrc_present's not-pending handling, and
  `BUILD-ccaff8742f67c4ff-s1` was presented successfully by artifact id on 2026-11-29 → verify and close.

### A.2 Genuinely in progress (keep open)

`639cd2159a87aedb` (#274, Vibe adapter unification, 56 open), `2846f076fd5f785f` (#185, linked
scratchpads, 42), `0765b3a578e43eec` (#155, dedicated security reviews, 23 — s1/s2/s3 BUILDs
completed, EPIC still draft), `206db3426ffd4428` (#146, long-running workflow progress, 21),
`b9d5c5c40df5a574` (#161, analyzer completeness, 16), `56343cf2a9c3b509` (#186, Linux daemon
install/update, 8). All have `DEF` approved and `EPIC` draft — active work, do not close.

### A.3 Stale pre-artifact-era E-epics — built elsewhere or superseded (verify, then close)

- **`20260717185807ba`** (GH #1–40): "add build workflow 5th stage". The build stage exists and is
  in active use (`insrc_build_step` in `src/mcp/forward-step.ts`; commit `070e392ca` "pivot to
  controller-driven build"). No local artifacts (pre-artifact era). → verify tasks against the current
  build stage, close.
- **`202607196d6cfaf9`** (GH #41–81): long-running daemon IPC operations. The current design avoids
  long blocking runs by driving workflows turn-by-turn (`insrc_workflow_step`; park/resume code in
  `src/mcp`) — the resolution this epic asked for. → verify, close as addressed-by-redesign.
- **`c3d71313f34bce71`** (GH #242–307, 56 open): installer branch supply. Installer work landed on
  v2: commits `aec8df4e4` (#296), `6288fec05` (#297), `37b832d46` (#298), plus
  `vscode-plugin/assets/insrc-daemon-install.sh` and `src/daemon/node-runtime-policy.json`.
  → verify remaining tasks, close.

### A.4 Singles

- **#315 (`446ae69566d352dd`) shared external Node runtime foundation** — AGENTS.md already documents
  the release-owned Node 22.22.1 distribution + `tools/node`; `src/daemon/node-runtime-policy.json`
  exists. Likely built → verify on the installer branch, close.
- **#318 (`a697282df76a3c1d`) chain.ts next-step advisor dead `insrc workflow` commands** — **still
  open at HEAD**: `src/workflow/chain.ts` (lines 341/356/372/393) still emits `insrc workflow
  approve|sync` and `docs/workflow.md` documents them, while the CLI is TUI-only now. Genuinely open.
- **#325 (`a5d5b2bb021655d0`) propagate longer time budgets through installer qualification** — no
  local tracking; needs installer-branch verification. Open.
- **#321** — see A.1 (likely built).

## D. GitHub open issues with no tracked unit id (15 manual issues)

| GH # | Created | Title |
|---|---|---|
| #145 | 2026-11-09 | Dependabot: verify alert closure after the v2 merge into main |
| #143 | 2026-11-09 | Backend and project-memory sweep: investigate failures reproduced before Dependabot remediation |
| #102 | 2026-11-06 | Show background agent progress incrementally in the chat panel |
| #101 | 2026-11-05 | Review tooling: crashed/unverified reviewer attempts, design-review 'Expected union value', and placeholder fi |
| #99 | 2026-11-03 | Review the 34 provisionally classified module-state values added during the origin/main merge |
| #98 | 2026-11-03 | Backend full sweep: resolve 21 deferred failures across fixtures, boundaries and shutdown |
| #97 | 2026-11-03 | Convert FileFilter's git calls to the typed git tools and drop its spawn-scan exemption |
| #96 | 2026-11-03 | Retrospective correction of upstream artifacts when a workflow stage modifies the design |
| #95 | 2026-10-22 | Unify the daemon update sync sequence (daemon-ctl.sh and maintenance.ts) |
| #94 | 2026-10-19 | CDM-4: the brainstorm workflow fails with draft-failed |
| #93 | 2026-10-19 | CDM-3: a daemon review can return hollow grounding as a block of unverifiable findings |
| #92 | 2026-10-19 | CDM-2: design reviews do not challenge a missing required artifact |
| #91 | 2026-10-19 | CDM-1: the approved HLD for the core data model has no ER diagram |
| #90 | 2026-10-16 | A sized bugfix's LLD and PLAN go in a different docs folder from its ISSUE |
| #88 | 2026-09-25 | Persist MCP step state to disk so in-progress workflow/analyze stages survive daemon restarts and idle pauses |

Per-issue analysis (evidence from `git log --all` and the current tree):

| GH # | Analysis | Verdict |
|---|---|---|
| #145 | No commits reference it; Dependabot alert closure is repo settings, not code. | verify alerts, close |
| #143 | Sweep failures predate Dependabot remediation; failing-tests work is tracked in `docs/plans/vscode-plugin-failing-tests-fix-plan.md`. | re-run sweep; close or fold into the fix plan |
| #102 | Background progress in the chat panel now exists: `#insrc-progress` phase widget (2385b826b93bfd27) + current-prompt slot (ccaff8742f67c4ff, commit `12090f97d`). | addressed — verify, close |
| #101 | Commits `624acbe6f`/`8f28acbe7` approved the #101 part-3 BUILD; automated review endpoints since removed ("being rewritten"). | built, then superseded — close with note |
| #99 | Commit `0995f7250` linked the provisional module-state classifications to #99. | verify classifications final, close |
| #98 | Commit `d4daf1d11` accepted the handoff "with deferred backend failures"; current known failures live in the fix plan above. | fold into fix plan; close |
| #97 | Commit `e08a00b5f` only *exempted* `src/indexer/file-filter.ts` from the spawn scan "until it uses the typed git tools" — exemption still in place at HEAD. | **genuinely open** |
| #96 | No commits reference it. | open — needs triage |
| #95 | No commits; `maintenance.ts` no longer exists under `src/daemon` (update path is now `installed-commit.ts` + the `daemon-ctl.sh` hook in `src/daemon/index.ts:406`). | likely obsolete — verify, close |
| #94 | Covered by `docs/plans/workflow-state-fix-batch-2026-11-24.md` (commit `188671fba`). | addressed — verify, close |
| #93 | Daemon review hollow grounding — automated reviews removed/being rewritten. | superseded — close with note |
| #92 | Design reviews missing required artifact — same. | superseded — close with note |
| #91 | `docs/plans/core-data-model.md` exists; linked by commit `b0283f39e`. | verify ERD present, close |
| #90 | Covered by the same workflow-state fix batch (`188671fba`). | addressed — verify, close |
| #88 | No commits reference it; park/resume exists in `src/mcp` (`park-resume-phases.test.ts`) but disk persistence of MCP step state is not evident at HEAD. | **genuinely open** — needs triage |

## E. Local-only open artifacts (no GitHub issue)

### E.1 Open ISSUE/DEF heads (96) — triage backlog

Statuses: 53 `draft`, 39 without lifecycle status, 2 `withdrawn`, 1 `superseded`, 1 `rejected`.
Most have zero commits and predate the strict repo registry — untriaged candidates, not started
work.

| Unit | Artifact | Status | Slug | Commits |
|---|---|---|---|---|
| `07dfdf71974a7c45` | ISSUE | None | make-vs-code-tier-picker-show | 0 |
| `0a1c11d02d5095b0` | ISSUE | draft | daemon-s-review-artifact-reviewartifactfile-must | 0 |
| `0b3114f87754959b` | ISSUE | None | read-vibe-configs-real-toml-parser | 0 |
| `0d9966fd326855c5` | ISSUE | draft | run-daemon-update-build-under-node | 0 |
| `0e2215b02b392752` | ISSUE | draft | make-repository-indexing-fixtures-honor-current | 0 |
| `0f3376a086e3601c` | ISSUE | None | sql-references-miss-across-2-3 | 0 |
| `12f70133491114c9` | ISSUE | draft | bug-code-graph-missing-most-cross | 0 |
| `163e7bc3d6f0ccba` | ISSUE | superseded | isolate-code-reviews-commit-parent-baseline | 0 |
| `16b8d3d50f14fc1d` | ISSUE | None | insrc-present-cannot-resolve-standalone-story | 1 |
| `17123b6d304af2a2` | DEF | None | share-project-memory-across-agents-applications | 0 |
| `1973e125995f971e` | ISSUE | None | large-story-s-code-review-cancelled | 0 |
| `1ad687e69c9218de` | ISSUE | None | typescript-reader-drops-calls-user-functions | 0 |
| `1b6efc825063871b` | ISSUE | draft | daemon-update-does-not-reach-mcp | 0 |
| `1ce76815d8037530` | ISSUE | None | design-story-llds-can-propose-rebuilding | 0 |
| `1f1e16c61c017931` | ISSUE | draft | src-shared-classify-ts-carries-second | 0 |
| `20d1b6dbd79a09bb` | ISSUE | draft | bug-src-workflow-delivery-graph-ts | 0 |
| `2199f0a64ccf33ad` | ISSUE | draft | defer-vibe-logger-initialization-safe-extension | 0 |
| `27d569c508f1232c` | ISSUE | None | agent-bypassed-insrc-tracked-workflow-three | 4 |
| `2ec4d97980969dd5` | ISSUE | None | make-router-session-test-ts-type | 0 |
| `2f4cb54c0df2e9e0` | ISSUE | None | build-each-review-adapter-s-material | 0 |
| `2fa83c3a877bde0f` | ISSUE | draft | diff-grounded-degraded-code-review-reviews | 0 |
| `358d7c83530cde0b` | ISSUE | draft | refresh-project-memory-platform-performance-qualification | 0 |
| `37ca9cf46748fb43` | ISSUE | draft | bug-vs-code-plugin-s-settings | 0 |
| `392eecdfdbf26269` | ISSUE | draft | deduplicate-fallback-events-newly-discovered-directories | 0 |
| `3a62b82f1c99b4c5` | ISSUE | draft | prevent-scratchpad-draft-loss-repair-renderer | 0 |
| `3e6982f04ac2815d` | ISSUE | draft | refresh-tool-schema-build-contract-assertions | 0 |
| `3fdb2b75703e6f09` | ISSUE | None | preserve-provider-model-effort-when-reopening | 0 |
| `4510613183357b66` | ISSUE | draft | five-acceptance-checks-approved-plan-issue | 0 |
| `45a293ca27e48cb3` | ISSUE | draft | chat-queue-stays-blocked-behind-reclaimed | 0 |
| `45c7e29c8294ce1b` | ISSUE | draft | sqlite-temporaltrend-fails-integer-overflow-real | 0 |
| `467db7a3ef5e87a1` | ISSUE | draft | support-issue-anchored-bugfix-roots-automatic | 0 |
| `47cc3068c78cac34` | ISSUE | None | review-decision-build-record-test-expects | 0 |
| `484fcef7efaf229e` | DEF | None | manage-saved-temporary-data-connections | 0 |
| `4abafc9dec4c3a5c` | DEF | draft | di2-project-guideline-identity-versioned-lifecycle | 0 |
| `525d36b5d84c68bb` | ISSUE | draft | approve-does-nothing-review-blocked-document | 0 |
| `5384820ac9eb0fd3` | ISSUE | None | split-oversized-diff-evidence-into-lossless | 0 |
| `562b1bb52f476d81` | ISSUE | None | stop-codex-review-calls-stalling-keep | 0 |
| `6d73bf1602816c8f` | ISSUE | None | refuse-path-shaped-session-ids-before | 0 |
| `73fd1846a6238e1c` | ISSUE | draft | vscode-plugin-package-lock-json-states | 0 |
| `748edb69bd23f767` | ISSUE | draft | honor-configurable-timeouts-def-reviews | 0 |
| `7bb98c29f578875d` | ISSUE | draft | bug-build-validation-cannot-resolve-plan | 0 |
| `7c39e5cd2c076e86` | ISSUE | None | move-session-s-queue-forward-only | 0 |
| `7d346e0dcbafc70e` | ISSUE | None | let-codex-leave-optional-schema-fields | 2 |
| `7d42b5dceb62afec` | ISSUE | None | subsystem-pass-regroups-whole-repository-after | 0 |
| `7fa297efd4bd1c59` | ISSUE | draft | show-every-document-chat-turn-presents | 1 |
| `83e1350e567d86d4` | ISSUE | draft | extend-route-hardcodes-operationalizes-every-acceptance | 0 |
| `86197ac660732ceb` | DEF | None | multi-threaded-daemon-sessions-admin-indexing | 4 |
| `869155c5c2c15e67` | ISSUE | draft | diagnose-macos-native-lifecycle-capability-failures | 0 |
| `8c7d75b08e02a7a8` | ISSUE | None | keep-one-vector-row-per-entity | 2 |
| `8d39ef09031e75d3` | ISSUE | None | let-codex-accept-analyzer-decomposer-s | 0 |
| `8dc75bc5ee1aa020` | ISSUE | None | stop-settings-saves-from-wiping-tearing | 0 |
| `901b72588ec8fcd4` | ISSUE | draft | show-every-chat-reply-cli-produces | 0 |
| `910fce32967bc4ea` | ISSUE | None | pass-vibe-chat-prompts-correctly-programmatic | 1 |
| `96f66552d63b2c6e` | ISSUE | draft | bug-test-vs-code-chat-cli | 0 |
| `99b5807b8d089ff0` | ISSUE | draft | cap-capability-reuse-check-s-judging | 0 |
| `9bf89afcc1bf58b1` | ISSUE | draft | approving-build-record-while-working-tree | 0 |
| `9fedbf0c2d222653` | ISSUE | draft | build-never-clears-its-output-folder | 0 |
| `9ff1c86fdd7adcbc` | ISSUE | withdrawn | verify-installed-native-review-qualification-source | 0 |
| `9fffe3e22fc548f9` | ISSUE | draft | two-low-findings-story-s2-code | 0 |
| `a395798d1ad21992` | ISSUE | draft | reconcile-github-cli-coverage-noninteractive-flags | 0 |
| `a6940f8a25c4521f` | ISSUE | draft | request-whose-scope-cannot-counted-announced | 0 |
| `aecdd0ff26e7b233` | ISSUE | draft | defect-vscode-plugin-package-json-out | 0 |
| `b090500bbace86b1` | ISSUE | draft | applymigration-stages-link-rewrite-git-add | 0 |
| `b220bb6174a2f5ed` | DEF | None | run-claude-codex-ollama-models | 1 |
| `b2e05b043846451c` | ISSUE | rejected | standalone-feature-has-no-definition-artifact | 0 |
| `b452bdbfc94c0a8f` | DEF | draft | di3-guideline-creation-revision-agent-reuse | 1 |
| `b544025db4efed18` | ISSUE | draft | test-processes-intermittently-fail-exit-after | 0 |
| `b7d778dc430e0c03` | ISSUE | draft | fix-vibe-enabled-tools-flag-values | 0 |
| `b894340a97f828f3` | ISSUE | draft | vibe-mcp-registration-never-repairs-stale | 0 |
| `b955fa759c3c4309` | ISSUE | draft | six-low-severity-defects-found-independent | 1 |
| `bcadcb78b94f3630` | ISSUE | draft | show-running-index-job-beside-queue | 0 |
| `ca9883ca42f4d73f` | ISSUE | None | daemon-update-never-retries-failed-npm | 0 |
| `ce99b72065d03b1b` | DEF | None | per-family-model-definitions-served-daemon | 6 |
| `cf81a4e98ccf7881` | ISSUE | None | temporaltrend-fails-integer-overflow-sqlite-mysql | 0 |
| `d3a6b651962959a9` | ISSUE | None | read-codex-s-last-agent-message | 0 |
| `d9826c0d098a0a09` | ISSUE | draft | enforce-session-scoped-review-selection-safe | 0 |
| `da8b451af697818a` | ISSUE | draft | use-verified-ipc-shutdown-when-macos | 0 |
| `db9c6369d10fdfda` | ISSUE | draft | make-backend-failure-assertions-match-public | 0 |
| `dc0bd8089ce15fcd` | ISSUE | None | keep-idle-sweep-release-from-abandoning | 0 |
| `e2bcadd9b0f63f99` | ISSUE | draft | bug-four-defects-left-code-review | 0 |
| `e340794b16e4d4b3` | ISSUE | None | clarify-design-visual-authoring-independent-reviewer | 0 |
| `e42ada445ffc9b72` | ISSUE | draft | bug-story-s-code-review-change | 0 |
| `e587866ef17ae15a` | ISSUE | None | answer-abort-finished-run-status-board | 0 |
| `e940023a6962ede9` | ISSUE | None | stop-code-review-s-material-building | 0 |
| `e95eb34da3769143` | ISSUE | None | keep-indexing-running-when-registered-repo | 0 |
| `ea23519d65a6b366` | ISSUE | None | render-story-ids-hld-lld-plan | 0 |
| `ea90a8d530a0b69d` | ISSUE | draft | handle-rejected-queue-drains-without-losing | 0 |
| `ed920ce9247c9d92` | ISSUE | draft | daemon-test-suite-can-hang-when | 0 |
| `eda948eef958a33d` | ISSUE | None | default-connections-repository-dropdown-opened-repository | 0 |
| `ee9a582d9f5a6c00` | ISSUE | None | route-vs-code-claude-chat-requests | 0 |
| `f20bd1548038128c` | ISSUE | draft | shell-helper-behind-builtin-tools-drops | 0 |
| `f29a3e27b3282f6e` | ISSUE | withdrawn | verify-installed-native-review-qualification-indexed | 0 |
| `f2c92404fe4d50a6` | ISSUE | draft | expose-safe-artifact-revision-integrity-recovery | 1 |
| `f585657934058a38` | ISSUE | draft | restore-jetbrains-plugin-test-build | 0 |
| `fb3c5232029e3b33` | ISSUE | draft | requalify-connection-management-ownership-release-evidence | 0 |
| `fe2f9cf6027d2f7d` | ISSUE | None | let-design-review-s-evidence-probes | 0 |

### E.2 Orphaned story chains (145) — no ISSUE/DEF/EPIC head, children not all completed

Mostly standalone runs whose parent artifact is missing and whose `TESTS`/`TASKS`/`CR` remain
`draft` while `LLD`/`BUILD` are approved — i.e. built but never closed locally. Recommend a local
sweep marking them completed/superseded. Units:

`00d80121c593053c` `0184df38314415ae` `067b05b6892cb212` `06f196a7ff528143` `0a116120820e903f` `0cc303c7dd5a9089` `0d565a953288f511` `0e1265ed8581e188` `0f0e4f45f698aeb6` `0f9a9d06f5da3a5c` `1030f5889f8ec287` `1485159578d9c257` `1a0f5c8261c17e42` `1bd72813bfa795f4` `1bef3f286e7821cd` `1d3bd81c5560de0d` `1d4a8c4be234cc15` `1edbd158094bdd7b` `1f74c81f507dbe78` `272b9bb0b5aaacbe` `2ab0484d51a0556c` `34798d209cf97413` `3789fd85d0bbeb22` `38436e90625a83a2` `386a3d4a69d333df` `38c04322b8e4acdd` `3974a64998f883e8` `3c6a109dffcde0c1` `3e701ba812813029` `3f6b4644e03d45d5` `402fecfe37bc6ad9` `43e0b651654e0757` `45e743550d9596c3` `486751c3411ceef9` `487e855b4dffe17f` `4c7992cc0f79ef2a` `4d6b9af722585010` `50751aa8ffccd5b2` `50e44a40ef3329f9` `5297113fc7930e59` `53789c6d3acea7df` `55229bde990589c9` `57a2ba4d5f18c356` `581e07f5fb79532c` `59c45b1e6e3adb18` `59da3204a44afd1b` `5d393a4b122cf64a` `5f34b37c850e4ffb` `5ff61e5fdca3875d` `60695d938905dd77` `669ae7a31701e106` `697b9f8ff46b9deb` `6d0a66b136a135dd` `6d3f8bc1f6c78a2a` `6efc97c8dc73e0aa` `6fb63e5090d2e35f` `71133869f31324f7` `72b1bee074ba2dab` `733042d2e435fabd` `74bc0120660d539a` `765de3f648ba09ee` `771867fad5f73762` `7b6a5fa936278e5d` `7c219c7471d79496` `7c5a1921cb45a8d8` `7d951871d9566b3c` `7fefc3fc5c51793e` `866873cab2dedcc7` `8b5693528b025a55` `8d4b90c9ab301e66` `8ecb7abacb70be55` `9225688d966a8588` `93b2b1d6e5628b51` `972bf31d13c81a2f` `97e289e28841db07` `9874475f902756f6` `98a6ba6d74975153` `99a7f5dc933a8456` `9a3432dcf930ade8` `9a6f10a9b5858c05` `9a7bbe63297457c2` `9ac84abac177b399` `9b4a74dcdf47852a` `9d8b55429378a3be` `a0dbacf5424edc17` `a131994ea1f99207` `a27df0280289e6c6` `a48d81d66e4c55ee` `a5ef8ac073911ace` `a71086405dc6eeb4` `a792aa72bddc0a6a` `a832f5b2560d917f` `a8c4399a90185f7f` `a9101bff4b445e83` `aa737b47e8712a83` `aaa974bdcf49af18` `ab934d0926ef5dc7` `ae7fd9ee4875830c` `afcfa02717f5bf7d` `afedc2cca55879c5` `b135647ed951c0c1` `b268706068c7a342` `b29f5fb26f3bd9fe` `b2e8109f42afc0dd` `b6bf7c5369deabe8` `b6c93f278bba7b99` `b94cf2c9058fd82a` `babd84c6e2fb480a` `bc5038651b7d473c` `bd3fc04540624ba3` `be438ed37a36f5fc` `be8708a9cd20e286` `c4c420c22b71651e` `c5c764585f6714f7` `c71f7106fc41807c` `c90f3fe60b90dd44` `cb09a32ccdc4ed2b` `cd8f78588425e049` `d01caa994c304bcb` `d27fe8996fc3a2db` `d3e4e4727d31985a` `d3e71f3a6001e773` `d5a433047dc3439f` `d5d33994ea4dee69` `d6eb2fb5ac627b66` `d88062a6e63aa312` `d9f85b3cc8cc966b` `dabf8d30dfdb988d` `dcbb529e465417af` `dd277f9cddd6d879` `ddc4ede1dbf84626` `dfc0371b7200f5b5` `e476d952c16b5abd` `e4b8b9dc9aa7978a` `e561a3d01ab520f6` `e62a9269a7cb9550` `ea1b11621c933a2c` `efd378ce6009d6b2` `f2f08ccf89f8ab25` `f32c3abf4a55494b` `f4e2ae0fdc016e87` `f52996c2709dba81` `f5a6e60ccefd9be4` `f64ed70e71d2d5b7` `f8718ac641ef0942`

### E.3 Closed on GitHub and checked for local cleanup (16)

Two units had draft local EPIC and STORY artifacts. Eight had completed builds,
and six had no local artifacts listed in the snapshot.

| Unit | Closed GH # | Local artifacts |
|---|---|---|
| `19b0c5da9957ac92` | #392 | EPIC=draft, ISSUE=approved, STORY-s1=draft |
| `1e2052060dec3efb` | #333 | BUILD-s1=completed, EPIC=completed, ISSUE=approved, LLD-s1=completed, STORY-s1=completed, TESTS-s1=completed |
| `2026072404390108` | #87 | — |
| `2026072440b244d1` | #86 | — |
| `2026072445e8af6c` | #82 | — |
| `202607247d06bbea` | #83 | — |
| `20260724b8341a2b` | #84 | — |
| `20260724ba2176e8` | #85 | — |
| `475c05cb4d0b796a` | #415 | BUILD-s1=completed, EPIC=completed, LLD-s1=completed, STORY-s1=completed, TESTS-s1=completed |
| `4b33600426ce4112` | #369 | BUILD-s1=completed, EPIC=completed, ISSUE=approved, LLD-s1=completed, PLAN=completed, STORY-s1=completed, TASK=completed |
| `4e3945fea220a452` | #382 | EPIC=draft, ISSUE=approved, STORY-s1=draft |
| `5f9d4ab4c90c0b4c` | #295 | BUILD-s1=completed, EPIC=completed, ISSUE=approved, LLD-s1=completed, PLAN=completed, STORY-s1=completed, TASK=completed |
| `70276d53b0e62378` | #361 | BUILD-s1=completed, EPIC=completed, ISSUE=approved, STORY-s1=completed, TESTS-s1=completed |
| `ba80a780f4408613` | #323 | BUILD-s1=completed, EPIC=completed, ISSUE=approved, LLD-s1=completed, STORY-s1=completed, TESTS-s1=completed |
| `c03a454b11fd5933` | #362 | BUILD-s1=completed, EPIC=completed, ISSUE=approved, STORY-s1=completed, TESTS-s1=completed |
| `d3ca1368b1f4cccd` | #320 | BUILD-s1=completed, EPIC=completed, ISSUE=approved, LLD-s1=completed, STORY-s1=completed, TESTS-s1=completed |

Example: `19b0c5da9957ac92` — GH #392 (session-local prompt history) is CLOSED and the feature
shipped under `37ba4df2d254b5ee`, but the local `EPIC`/`STORY-s1` artifacts are still `draft`.

## F. Recommended actions

1. Close the three BUILT-NOT-CLOSED GH units with evidence comments: `03f4fd3b9102aab8`
   (#196, #211–225), `50cde239426d6e2a` (#195, #197–210 — note the later review-endpoint removal),
   `a9ae072ce3b7b794` (#275). Verify, then close #321.
2. Verify-then-close the stale E-epics #1–40, #41–81, #242–307 against the current build stage,
   the turn-by-turn `insrc_workflow_step` design, and the installer assets respectively.
3. Keep open and actively worked: the 6 IN-PROGRESS units (#274, #185, #155, #146, #161, #186).
4. Genuinely open singles: #318 (chain.ts dead commands still at HEAD), #325 (verify on installer
   branch), #97 (FileFilter spawn-scan exemption still in place), #88 (MCP step-state disk
   persistence), #96 (needs triage).
5. Close/verify the addressed manual issues: #102, #101, #99, #98, #94, #91, #90, #95, #145, #143.
6. Local hygiene: review the 145 orphaned chains (E.2) and the two GH-closed units with draft
   local artifacts (E.3). Triage or withdraw the 96 open ISSUE/DEF heads (E.1).

## G. Reconciliation log (executed 2026-11-29, after this audit)

Both directions were reconciled on GitHub:

**Closed as done (179 issues, each with an evidence comment):**
- Built-but-not-closed units: `03f4fd3b9102aab8` (#196, #211–225), `50cde239426d6e2a`
  (#195, #197–210), `a9ae072ce3b7b794` (#275), plus #321 (`9c95950064e4b916`, insrc_present BUILD fix).
- Stale pre-artifact E-epics: #1–40 (build stage exists as `insrc_build_step`), #41–81
  (superseded by turn-by-turn `insrc_workflow_step`), #242–307 (installer landed via #296–298).
- Addressed manual issues: #90, #91, #92, #93, #94, #95, #99, #101, #102.

**Checked the other way (closed-but-broken scan over all 60 closed issues):** no reopens
needed — the only closed units without local evidence (#82–87) are foreign-repo imports
(a "mind simulation" concept series) unrelated to this codebase; every other closed unit has
completed local artifacts or closing commits.

**Kept open with an audit-link comment:** #88, #96, #97, #98, #143, #145 (manual) and #315,
#318, #325 (singles). #145 verified still open — 136 Dependabot alerts remain on the repo.

**Result:** open GH issues went 354 → 175, and the remaining 175 are exactly the audited
genuinely-open set: 6 in-progress units (166 issues: #274, #185, #155, #146, #161, #186),
3 singles (#315, #318, #325), 6 manual (#88, #96, #97, #98, #143, #145).

## H. Vibe-issue review (2026-11-29)

All vibe-related open items were mapped against the rewrite epic `639cd2159a87aedb`
(GH #274: s1 shared plain-CLI launch, s2 read-only sessions, s3 VS Code chat via the
adapter, s4 real-TOML config access, s5 model family, s6 issue ledger — s1–s5 BUILDs
completed locally, s6 in progress). **No vibe-named GH issues remain open outside #274's
tree**; the old local ISSUEs have no standalone GH issues — s6 tasks #408–414 formally
close/defer them. Full mapping posted as a comment on #324. Summary:

| Old vibe item | Disposition | Covered by |
|---|---|---|
| ISSUE-767aef145a1b22ef register MCP server in vibe config | built (BUILD completed) | s4/t6–t7 |
| ISSUE-861232660a458098 read-only denial wording | built | s2 |
| ISSUE-9583f52fe5a2248f `--enabled-tools` flag values | built (live-verified `insrc_<tool>` names) | s2/s3 |
| ISSUE-de3ab23659bc21fd cli-vibe catalog retired/unverifiable | built | s5 |
| EPIC-3ec4189b758be646 claude/ollama/mistral/vibe streaming | built | s1/s3 |
| ISSUE-0b3114f87754959b real TOML parser | **fixed at HEAD** (smol-toml in vibe-config-access.ts; 49/49 + 72/72 tests cover the 3 repro cases) | s4, close via #413 |
| ISSUE-b902426092868097 keep vibe configs valid | fixed, BUILD approved | s4 |
| ISSUE-910fce32967bc4ea programmatic vibe chat prompts | covered | s3, #411 |
| ISSUE-d3e72fe73ee775a2 vibe read-only session | covered | s2/s3, #412 |
| SPEC-74e8a0cf59d3f57d unify vibe one plain CLI execution | superseded by the epic itself | #274 |
| ISSUE-b7d778dc430e0c03 `--enabled-tools` (draft) | duplicate of 9583f52fe5a2248f — supersede | s2 |
| ISSUE-b894340a97f828f3 stale MCP registration repair (draft) | covered by real-parse pre-check + lock | s4 |
| EPIC-97adabf6bd47b036 catalog model/effort + vibe session settings | orphaned chain — supersede | s5/s3 |
| ISSUE-30962d0f44df1e76, ISSUE-738d62b848fd173f sub-points | already tasked | #408/#409/#410 |

## I. Chat-storage follow-up (2026-12-02)

Both chat-storage work items were created after the November 29 snapshot.

- The original build `BUILD-b16c94b48deb035a-s1` remains draft. Its tests and typecheck
  passed, but the scope gate rejected the private fallback and replay persistence changes
  under the original issue. [Original build](../standalone/chat-history-dropdown-shows-sessions-from-E20261130b16c94b4/S001/BUILD.md)
- The follow-up story `ba209680a7e3a826/s1` completed locally on December 2 under the
  revised scope. All three build tasks passed against candidate `925b58370`, including
  the packaged two-workspace smoke test for history isolation, private fallback, and
  retention of aged chat output and attachments. [Completed build](../standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/S001/BUILD.md) · [Verification evidence](../standalone/correct-approved-scope-vs-code-chat-E20261201ba209680/S001/VERIFICATION.md)
- The workflow reported that the GitHub build attachment failed because the follow-up
  story had no linked issue.
