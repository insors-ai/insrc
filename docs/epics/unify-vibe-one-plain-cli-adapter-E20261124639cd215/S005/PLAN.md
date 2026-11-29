<!-- insrc:artifact PLAN-639cd2159a87aedb-s5 -->

# Plan: STORY-639cd2159a87aedb-s5

## Summary

**Epic:** `unify-vibe-one-plain-cli-adapter`
**LLD run:** `wf-1795782054396-yhkp3s`
**LLD effective hash:** `67d59677de6a...`

This Story closes two real review-confirmed gaps in the Vibe model family's own self-description and admission control: the shipped catalog's mid-tier model id is renamed to match what the installed binary itself reports as canonical (so the active-model matcher finally has a real passing case), and checkVibe's effort check is rebuilt around actual export.json evidence per claimed effort rather than one blanket probe, so an effort that was never genuinely run can no longer slip past approval as merely unconfirmed. The bulk of the build is new, from-scratch machinery (an export-evidence reader, a downgrade-warning detector, an active-model matcher, and a rewritten per-effort classification loop) rather than a small correction, since none of that machinery exists in the current source yet.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`

No drift found from this Epic's own Stories: git log --since=<s5 LLD approval> on every file s5's LLD targets (cloud-model-catalog.json, model-check.ts, model-registry.ts) returns zero commits from any source, and s2/s3/s4's own BUILD change-lists (vibe-adapter.ts ReadOnlyCapability/exports, cli-adapter.ts/session-output.ts/chat-panel.ts, mcp-register.ts/vibe-config-access.ts/toml-mcp-writer.ts respectively) never touch s5's target files or the --model argv-construction line s5's epic-impact section relies on (vibe-adapter.ts's buildSelectionArgs still does a plain `args.push('--model', session.model)` passthrough, unaffected by s2/s3's additions). s5's own epic-impact text (covering only s1) remains accurate and complete; s2-s4 introduce no new impact. Separately (not an epic-impact finding, but material to Task sizing, recorded in the grounding bundle above): the LLD's own cited functions readVibeExportEvidence/vibeThinkingDowngradeWarning/vibeActiveModelMatches do not exist in the repo at all -- they are proposed-but-never-built across this LLD's own design-revision rounds, not regressions or omissions caused by s1-s4.

**Sources:**
- .insrc/artifacts/BUILD-639cd2159a87aedb-s1.json
- .insrc/artifacts/BUILD-639cd2159a87aedb-s2.json
- .insrc/artifacts/BUILD-639cd2159a87aedb-s3.json
- .insrc/artifacts/BUILD-639cd2159a87aedb-s4.json
- src/daemon/model-check.ts
- src/assets/models/cloud-model-catalog.json
- src/shared/vibe-adapter.ts

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Rename the cli-vibe mid-tier model's canonical id and retain both old forms as aliases | S | — | — | unit: validateModelCatalog loads the renamed catalog without throwing; tierDefaults.mid resolves to the model now canonically named 'mistral-medium-latest'; unit: resolveName matches BOTH 'mistral-vibe-cli-latest' and 'mistral-medium-3.5' as aliases of the renamed model; unit: A deliberately-broken tierDefaults.mid (pointing at a non-resolving id) throws ModelCatalogValidationError (regression guard for an inconsistent rename edit) | [[c1]] |
| 2 | **`t2`** Add readVibeExportEvidence | M | — | — | unit: readVibeExportEvidence returns activeModel/outcome/errorMessage from a well-formed export.json; unit: readVibeExportEvidence returns all three fields undefined for a missing, unreadable or unparseable export.json, never throwing | [[c3]] |
| 3 | **`t3`** Add vibeThinkingDowngradeWarning | S | — | — | unit: vibeThinkingDowngradeWarning returns true for stderr containing the live-confirmed downgrade wording naming the exact claimed effort; unit: vibeThinkingDowngradeWarning returns false for unrelated stderr or a different effort's downgrade wording | [[c3]] |
| 4 | **`t4`** Add vibeActiveModelMatches | M | — | `t1` | unit: vibeActiveModelMatches returns true when requestedId is 'mistral-vibe-cli-latest' and observedActiveModel is 'mistral-medium-latest' -- the exact shipped case the review's finding 2 demonstrated as failing; unit: vibeActiveModelMatches returns false for a genuine model substitution the catalog does not declare as an alias | [[c1]] [[c5]] |
| 5 | **`t5`** Rewrite checkVibe's probe loop, model-liveness gate and per-claimed-effort classification | L | — | `t2`, `t3`, `t4` | unit: An effort never probed (deadline exhausted before its turn) is classified 'rejected' with evidence naming the exhausted budget; unit: An effort probe that is unreachable, times out, or returns a malformed export with no completion evidence is classified 'rejected'; unit: A claimed effort whose probe completes with the model confirmed and neither refusal signal present is classified 'recognised-unconfirmed' -- and ONLY this case produces that verdict; unit: A claimed effort whose stderr matches vibeThinkingDowngradeWarning, or whose export outcome/errorMessage names the effort, is classified 'rejected' via the deterministic-refusal path (case 1); unit: The model-liveness gate reports runs:false with an error naming the mismatch, and every claimed effort 'rejected' via the notChecked-style wording, when vibeActiveModelMatches is false or readVibeExportEvidence reports no success-class outcome | [[c2]] [[c3]] [[c4]] |
| 6 | **`t6`** Prove approveCheck structurally refuses a never-attempted or probe-failed effort | M | — | `t1`, `t5` | integration: checkModel for a never-probed effort (budget exhaustion) returns verdict 'rejected'; approveCheck REFUSES to approve it (invalid-efforts) -- the integration test the review explicitly asked for, proving the fix structurally, not just by documentation; integration: checkModel for a probe-failure effort (unreachable/malformed export) likewise returns 'rejected' and is likewise refused by approveCheck; integration: approveCheck still accepts an effort whose verdict is 'recognised-unconfirmed' from a genuinely completed, model-confirmed run -- confirming the narrowed case is still approvable exactly as claude/codex's existing informed-consent pattern already allows; integration: checkModel's existing invalid-params guard for an already-listed modelId is unaffected by the rename or the classification change | [[c4]] |
| 7 | **`t7`** Live-verify the whole shipped cli-vibe family against the installed binary | S | — | `t1`, `t5`, `t6` | live: Every shipped cli-vibe model id (including the renamed 'mistral-medium-latest' and its retained aliases 'mistral-vibe-cli-latest'/'mistral-medium-3.5') dispatches successfully with vibeActiveModelMatches confirming the observed active_model; live: Every shipped model's full declared efforts list runs without a stderr downgrade match or an export.json backend rejection; live: The tier defaults (core/mid/cheap) and the summariser model each resolve to a model this sweep confirms via vibeActiveModelMatches, including the renamed mid-tier default | [[c1]] [[c3]] [[c4]] |

### 2.1 TASK-639cd2159a87aedb-s5-t1 — Rename the cli-vibe mid-tier model's canonical id and retain both old forms as aliases

In cloud-model-catalog.json, rename the cli-vibe family's mid-tier model entry's id from 'mistral-vibe-cli-latest' to 'mistral-medium-latest', adding 'mistral-vibe-cli-latest' and the existing 'mistral-medium-3.5' as declared aliases; update tierDefaults.mid.model to the renamed id.

**Acceptance checks:**
- validateModelCatalog loads the renamed catalog without throwing
- tierDefaults.mid resolves to the model now canonically named 'mistral-medium-latest'
- resolveName matches both 'mistral-vibe-cli-latest' and 'mistral-medium-3.5' as aliases of the renamed model
- a deliberately-broken tierDefaults.mid (pointing at a non-resolving id) throws ModelCatalogValidationError

### 2.2 TASK-639cd2159a87aedb-s5-t2 — Add readVibeExportEvidence

New function reading exportDir/export.json's activeModel/outcome/errorMessage fields via an injected readFile seam, returning all-undefined on any missing/unreadable/unparseable file rather than throwing. The actual --output-dir flag addition to the probe call site is t5's own responsibility (the probe loop it rewrites), not this Task's.

**Acceptance checks:**
- readVibeExportEvidence returns the three export.json fields for a well-formed file
- a missing, unreadable or unparseable export.json yields all three fields undefined, never a thrown error

### 2.3 TASK-639cd2159a87aedb-s5-t3 — Add vibeThinkingDowngradeWarning

New function detecting the installed CLI's own live-confirmed silent-downgrade stderr wording naming a specific claimed effort value.

**Acceptance checks:**
- returns true when stderr contains the live-confirmed downgrade wording naming the exact claimed effort
- returns false for unrelated stderr content or a different effort's downgrade wording

### 2.4 TASK-639cd2159a87aedb-s5-t4 — Add vibeActiveModelMatches

New function comparing a requested id/alias against export.json's observed active_model via the daemon's own ModelRegistry.resolveName-based lookup (direct match or resolved-canonical-id match).

**Acceptance checks:**
- returns true on direct id equality
- returns true when the requested id resolves (alias or canonical) to the same model the observed active_model also resolves to
- returns false for a genuine model substitution the catalog does not declare as an alias
- passes for the exact shipped mistral-vibe-cli-latest/mistral-medium-latest pair now that t1's rename makes the canonical ids agree

### 2.5 TASK-639cd2159a87aedb-s5-t5 — Rewrite checkVibe's probe loop, model-liveness gate and per-claimed-effort classification

Extend the probe call to pass --output-dir so export.json is actually produced, then replace the current single env-var-pinned probe with: a model-liveness gate requiring readVibeExportEvidence to report a success-class outcome with no error AND vibeActiveModelMatches true (else every claimed effort reports 'rejected' via the existing notChecked-style wording, no effort probes run); then classify each claimed effort by the revised ordered table -- case (1) deterministic refusal (vibeThinkingDowngradeWarning, or export outcome/error naming the effort) -> 'rejected'; case (2) no usable run for this effort (deadline exhausted before its turn, or unreachable/timeout/malformed export with no completion evidence) -> 'rejected' via one centralized verdict-normalization point, evidence naming which condition applied; case (3) a run that completed with the model confirmed and no refusal signal but no effective-thinking evidence -> 'recognised-unconfirmed', the only case producing that verdict.

**Acceptance checks:**
- a claimed effort whose stderr matches vibeThinkingDowngradeWarning, or whose export outcome/errorMessage names the effort, is classified 'rejected' via the deterministic-refusal path (case 1), independent of the no-usable-run path (case 2)
- an effort never probed because the shared deadline is exhausted before its turn is classified 'rejected' with evidence naming the exhausted budget
- an effort probe that is unreachable, times out, or returns a malformed export with no completion evidence is classified 'rejected'
- a claimed effort whose probe completes with the model confirmed and neither refusal signal present is classified 'recognised-unconfirmed', and only this case produces that verdict
- the model-liveness probe reports runs:false with an error naming the mismatch when export.json's active_model does not match (directly or via alias) the requested id
- every claimed effort is reported via the existing notChecked-style wording with verdict 'rejected' when the model-liveness gate itself fails

### 2.6 TASK-639cd2159a87aedb-s5-t6 — Prove approveCheck structurally refuses a never-attempted or probe-failed effort

Integration test exercising checkModel->approveCheck end to end: a never-probed effort (budget exhaustion) and a probe-failure effort (unreachable/malformed export) both return verdict 'rejected' from checkModel and are both refused by approveCheck's existing, unchanged invalid-efforts rule; confirm approveCheck still accepts a genuinely-completed, model-confirmed 'recognised-unconfirmed' effort and that the existing invalid-params guard for an already-listed modelId is unaffected.

**Acceptance checks:**
- checkModel for a never-probed effort (budget exhaustion) returns verdict 'rejected'; approveCheck refuses to approve it (invalid-efforts)
- checkModel for a probe-failure effort (unreachable/malformed export) likewise returns 'rejected' and is likewise refused
- approveCheck still accepts an effort whose verdict is 'recognised-unconfirmed' from a genuinely completed, model-confirmed run
- checkModel's existing invalid-params guard for an already-listed modelId is unaffected by the rename or the classification change

### 2.7 TASK-639cd2159a87aedb-s5-t7 — Live-verify the whole shipped cli-vibe family against the installed binary

Gated behind INSRC_LIVE_TESTS=1: every shipped cli-vibe model id (including the renamed 'mistral-medium-latest' and its retained aliases) and its full declared efforts list dispatches successfully with vibeActiveModelMatches confirming the observed active_model; the tier defaults (core/mid/cheap) and the summariser model each resolve to a model this sweep confirms, including the renamed mid-tier default.

**Acceptance checks:**
- every shipped cli-vibe model id dispatches successfully with vibeActiveModelMatches confirming the observed active_model
- every shipped model's full declared efforts list runs without a stderr downgrade match or an export.json backend rejection
- the tier defaults and the summariser model each resolve to a model this sweep confirms via vibeActiveModelMatches, including the renamed mid-tier default

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| validateModelCatalog loads the renamed catalog without throwing; tierDefaults.mid resolves to the model now canonically named 'mistral-medium-latest' | `t1` |
| resolveName matches BOTH 'mistral-vibe-cli-latest' and 'mistral-medium-3.5' as aliases of the renamed model | `t1` |
| vibeActiveModelMatches returns true when requestedId is 'mistral-vibe-cli-latest' and observedActiveModel is 'mistral-medium-latest' -- the exact shipped case the review's finding 2 demonstrated as failing | `t4` |
| An effort never probed (deadline exhausted before its turn) is classified 'rejected' with evidence naming the exhausted budget | `t5` |
| An effort probe that is unreachable, times out, or returns a malformed export with no completion evidence is classified 'rejected' | `t5` |
| A claimed effort whose probe completes with the model confirmed and neither refusal signal present is classified 'recognised-unconfirmed' -- and ONLY this case produces that verdict | `t5` |
| A deliberately-broken tierDefaults.mid (pointing at a non-resolving id) throws ModelCatalogValidationError (regression guard for an inconsistent rename edit) | `t1` |
| checkModel for a never-probed effort (budget exhaustion) returns verdict 'rejected'; approveCheck REFUSES to approve it (invalid-efforts) -- the integration test the review explicitly asked for, proving the fix structurally, not just by documentation | `t6` |
| checkModel for a probe-failure effort (unreachable/malformed export) likewise returns 'rejected' and is likewise refused by approveCheck | `t6` |
| approveCheck still accepts an effort whose verdict is 'recognised-unconfirmed' from a genuinely completed, model-confirmed run -- confirming the narrowed case is still approvable exactly as claude/codex's existing informed-consent pattern already allows | `t6` |
| checkModel's existing invalid-params guard for an already-listed modelId is unaffected by the rename or the classification change | `t6` |
| Every shipped cli-vibe model id (including the renamed 'mistral-medium-latest' and its retained aliases 'mistral-vibe-cli-latest'/'mistral-medium-3.5') dispatches successfully with vibeActiveModelMatches confirming the observed active_model | `t7` |
| Every shipped model's full declared efforts list runs without a stderr downgrade match or an export.json backend rejection | `t7` |
| The tier defaults (core/mid/cheap) and the summariser model each resolve to a model this sweep confirms via vibeActiveModelMatches, including the renamed mid-tier default | `t7` |

## 4. References

- **[[c1]]** `code` `src/assets/models/cloud-model-catalog.json:45-62`
- **[[c2]]** `code` `src/daemon/model-check.ts:272-283`
- **[[c3]]** `code` `src/daemon/model-check.ts:308-335`
- **[[c4]]** `code` `src/daemon/model-check.ts:435-457`
- **[[c5]]** `code` `src/daemon/model-registry.ts:49-58`
