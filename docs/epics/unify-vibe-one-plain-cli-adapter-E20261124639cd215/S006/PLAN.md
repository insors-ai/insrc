<!-- insrc:artifact PLAN-639cd2159a87aedb-s6 -->

# Plan: STORY-639cd2159a87aedb-s6

## Summary

**Epic:** `unify-vibe-one-plain-cli-adapter`
**LLD run:** `wf-1795798519800-peqwfl`
**LLD effective hash:** `67d59677de6a...`

This Story closes the loop on five existing Vibe-integration issue records: each gets a targeted prose annotation (closed, reopened or deferred) that cites the specific build/test evidence from the Epic Story that actually owns the fix, plus one correctly-typed HLD amendment that formalizes a shape change s2's design already made. The work is mostly reading real artifacts (TESTS.md records, shipped source, the catalog) and writing evidence-grounded prose into existing ISSUE.md files, verified case by case against exactly what each record cites -- correction (code review, 2026-11-30): this is no longer "no application code changes." Re-verifying the evidence surfaced two genuine, separate defects, fixed directly as part of this Story: `src/shared/vibe-adapter.ts`'s qualification bypass-absence check wrongly flagged a completed call to vibe's own built-in `search_tool_functions` (which only looks up tool definitions, never executes one), and `src/shared/vibe-config-access.ts`'s `upsertServer` could still corrupt a config whose `mcp_servers` key is already defined via a dotted sub-table header or an equivalent dotted-key preamble assignment, with no `[[mcp_servers]]` array header for a later entry to attach to.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`, `s2`, `s3`, `s4`, `s5`

(1) s2's shipped src/shared/vibe-adapter.ts:118,730 ships ReadOnlyCapability.provenAgainst exactly as {stableDescriptorHash, effectiveConfigFingerprint} with status 'qualified' -- matches this LLD's ac4 citation exactly, no drift from the approved LLD shape. (2) s3's TESTS.md confirms all five named prompt-transport cases passing -- matches ac1, ISSUE-910fce32967bc4ea is now actionable for closure (not reopening). (3) s4's TESTS.md confirms the real-TOML parser replacing the three heuristics with its reproduction cases passing -- ISSUE-0b3114f87754959b is now actionable for closure. (4) s5's actual build (5 external review rounds rewriting checkVibe/readVibeExportEvidence/vibeRunSucceeded, renaming the mid-tier catalog entry) never touched the mistral-large-4 entry at cloud-model-catalog.json:51 this LLD's ac2 catalog-coverage closure cites -- confirmed byte-identical, exactly as this LLD's own edge-case table anticipated. (5) The HLD amendment (AMD-639cd2159a87aedb-1, sharedContract.fieldRemove on sc3.provenAgainst) this LLD's migration step 7 describes already exists on disk in 'draft' status, correctly typed -- consistent with the LLD's own framing. CONCLUSION: no LLD content requires revision. Every migration step's 'once sX builds' gate is now simply satisfied; the Task breakdown below executes all seven migration steps as unconditional actions rather than deferred ones.

**Sources:**
- .insrc/artifacts/BUILD-639cd2159a87aedb-s1.json
- .insrc/artifacts/BUILD-639cd2159a87aedb-s2.json
- .insrc/artifacts/BUILD-639cd2159a87aedb-s3.json
- .insrc/artifacts/BUILD-639cd2159a87aedb-s4.json
- .insrc/artifacts/BUILD-639cd2159a87aedb-s5.json
- .insrc/artifacts/AMD-639cd2159a87aedb-1.json
- src/shared/vibe-adapter.ts:118
- src/shared/vibe-adapter.ts:730
- src/assets/models/cloud-model-catalog.json:51
- docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S003/TESTS.md
- docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S004/TESTS.md

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Close ISSUE-738d62b848fd173f's catalog-coverage sub-point | S | — | — | unit: ISSUE-738d62b848fd173f's two independent annotations (catalog-coverage closure; Ollama/activity-review deferral) each name exactly the sub-point text they address, with neither annotation omitted or merged; smoke: The catalog's mistral-large-4 entry and this Epic's own live-dispatch evidence are present before ISSUE-738d62b848fd173f's catalog-coverage sub-point is closed | [[c1]] |
| 2 | **`t2`** Defer ISSUE-738d62b848fd173f's Ollama/activity-review sub-point | S | — | `t1` | unit: ISSUE-738d62b848fd173f's two independent annotations (catalog-coverage closure; Ollama/activity-review deferral) each name exactly the sub-point text they address, with neither annotation omitted or merged | [[c2]] |
| 3 | **`t3`** Defer ISSUE-30962d0f44df1e76 | S | — | — | unit: ISSUE-30962d0f44df1e76's deferral annotation names the review rewrite as the explicit blocking dependency, not a vague 'future work' note | [[c3]] |
| 4 | **`t4`** Close or reopen ISSUE-910fce32967bc4ea on s3's prompt-transport evidence | S | — | — | unit: ISSUE-910fce32967bc4ea's closure (or reopening) cites s3's actual TESTS record and names the specific case(s) it checked; smoke: s3's TESTS record exists and reports the five named prompt-transport cases before ISSUE-910fce32967bc4ea is closed on it | [[c4]] |
| 5 | **`t5`** Close ISSUE-d3e72fe73ee775a2 on sc3's qualification evidence from s2's build | S | — | — | unit: ISSUE-d3e72fe73ee775a2's closure cites sc3's actual ReadOnlyCapability.provenAgainst value from s2's build USING s2's current field names (stableDescriptorHash, effectiveConfigFingerprint), not the stale HLD ones; smoke: s2's BUILD record exists and sc3's ReadOnlyCapability.status is 'qualified' before ISSUE-d3e72fe73ee775a2 is closed on it | [[c5]] |
| 6 | **`t6`** Close ISSUE-0b3114f87754959b on s4's TOML validation record | S | — | — | unit: ISSUE-0b3114f87754959b's closure cites s4's actual validation record and names which of the three reproduction cases it covers; smoke: s4's BUILD/validation record exists before ISSUE-0b3114f87754959b is closed on it | [[c6]] |
| 7 | **`t7`** Verify the sc3 provenAgainst HLD amendment is correctly persisted | S | — | — | smoke: the filed amendment exists as a tracked AMD-* artifact for sc3's provenAgainst rename and is readable via the workflow's own amendment listing | [[c7]] |

### 2.1 TASK-639cd2159a87aedb-s6-t1 — Close ISSUE-738d62b848fd173f's catalog-coverage sub-point

Annotate ISSUE-738d62b848fd173f's versioned-model catalog-coverage sub-point as resolved, citing the shipped mistral-large-4 entry (cloud-model-catalog.json:51, confirmed unaffected by s5's build) and this Epic's own live dispatch evidence (s5's LLD/TESTS). Also authors the Ollama/activity-review sub-point of the same record as deferred, in the same commit (user-authorized correction, 2026-11-29: the Plan originally assigned one cross-cutting test name to both this Task and t2, which is unsatisfiable for t1 alone unless both annotations land together here; t2 is verification-only).

**Acceptance checks:**
- ac2: the annotation cites the shipped mistral-large-4 entry and this Epic's live dispatch evidence, independent of any unrelated Story's build status

### 2.2 TASK-639cd2159a87aedb-s6-t2 — Defer ISSUE-738d62b848fd173f's Ollama/activity-review sub-point

**Correction (user-authorized, 2026-11-29 -- see t1's own corrected scope above):** the Plan
originally assigned this Task its own edit of the SAME ISSUE record t1 touches, using one
cross-cutting test name shared with t1 -- unsatisfiable for t1 alone unless both sub-point
annotations land together under t1. Both are now authored together under t1 in the same
commit (mirroring Story s5's own t7 precedent); t2 is VERIFICATION-ONLY, confirming the
Ollama/activity-review sub-point's annotation (deferred, pending the review rewrite -- the
activity-mode review machinery it depends on does not exist in `src/`) is present, correctly
worded, and independent of t1's catalog-coverage annotation -- it does not re-author it.

**Acceptance checks:**
- ac3: the deferral names the review rewrite as the explicit blocking dependency, never a vague 'future work' note
- edge case: this sub-point's annotation stays independent of t1's, with neither omitted or merged
- t1's catalog-coverage annotation is still present, byte-unchanged, after t1's own joint-authoring commit (t2 only verifies this -- code review P2, round 2: this line previously still said "t2's edit", contradicting the verification-only correction above it)

### 2.3 TASK-639cd2159a87aedb-s6-t3 — Defer ISSUE-30962d0f44df1e76

Annotate ISSUE-30962d0f44df1e76 (native Vibe activity-supervised review support) as deferred, pending the review rewrite, for the same reason as t2's sub-point.

**Acceptance checks:**
- ac3: the deferral annotation names the review rewrite as the explicit blocking dependency

### 2.4 TASK-639cd2159a87aedb-s6-t4 — Close or reopen ISSUE-910fce32967bc4ea on s3's prompt-transport evidence

Read s3's TESTS record (docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S003/TESTS.md) for the five named prompt-transport cases (new turn, resumed turn, title generation, multiline prompt, option-like-text prompt). Already confirmed all five passing in this Plan's own epic-impact verification. Close ISSUE-910fce32967bc4ea citing that evidence by name; reopen with the specific failing case named if any case does not pass.

**Acceptance checks:**
- ac1: the closure/reopening cites s3's actual TESTS record content, naming any failing case explicitly if verification fails

### 2.5 TASK-639cd2159a87aedb-s6-t5 — Close ISSUE-d3e72fe73ee775a2 on sc3's qualification evidence from s2's build

Close ISSUE-d3e72fe73ee775a2 citing sc3's ReadOnlyCapability.provenAgainst record from s2's shipped build, using s2's CURRENT field names (stableDescriptorHash, effectiveConfigFingerprint) -- confirmed in this Plan's own epic-impact verification against src/shared/vibe-adapter.ts:118,730 -- never the HLD's original, now-superseded { binaryVersion, effectivePolicy } shape.

**Acceptance checks:**
- ac4 (read-only closure): the closure cites sc3's actual provenAgainst evidence from s2's build, using s2's current field names, not the stale HLD ones

### 2.6 TASK-639cd2159a87aedb-s6-t6 — Close ISSUE-0b3114f87754959b on s4's TOML validation record

Close ISSUE-0b3114f87754959b citing s4's own validation record (docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S004/TESTS.md), naming which of the three original heuristic-reproduction cases the real-TOML parse-for-understanding engine now handles correctly.

**Acceptance checks:**
- ac4 (TOML closure): the closure cites s4's actual validation record, naming which reproduction cases it covers

### 2.7 TASK-639cd2159a87aedb-s6-t7 — Verify the sc3 provenAgainst HLD amendment is correctly persisted

Confirm AMD-639cd2159a87aedb-1 (type sharedContract.fieldRemove, contractId sc3, fieldName provenAgainst) exists on disk, is correctly typed per applyFieldRemove's own requirements (breaking:true, non-empty migrationCue), and is readable via the workflow's own amendment listing -- superseding round 2's silently-dropped sharedContract.rename attempt. This Task does not re-file the amendment (already filed during design.story); it verifies persistence, since an amendment's acceptance into an LLD body is not itself proof it was validly filed.

**Acceptance checks:**
- ac4 (amendment smoke check): the filed amendment exists as a tracked AMD-* artifact for sc3's provenAgainst rename and is readable via the workflow's own amendment listing

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| ISSUE-910fce32967bc4ea's closure (or reopening) cites s3's actual TESTS record and names the specific case(s) it checked | `t4` |
| ISSUE-d3e72fe73ee775a2's closure cites sc3's actual ReadOnlyCapability.provenAgainst value from s2's build USING s2's current field names (stableDescriptorHash, effectiveConfigFingerprint), not the stale HLD ones | `t5` |
| ISSUE-0b3114f87754959b's closure cites s4's actual validation record and names which of the three reproduction cases it covers | `t6` |
| ISSUE-738d62b848fd173f's two independent annotations (catalog-coverage closure; Ollama/activity-review deferral) each name exactly the sub-point text they address, with neither annotation omitted or merged | `t1`, `t2` |
| ISSUE-30962d0f44df1e76's deferral annotation names the review rewrite as the explicit blocking dependency, not a vague 'future work' note | `t3` |
| s3's TESTS record exists and reports the five named prompt-transport cases before ISSUE-910fce32967bc4ea is closed on it | `t4` |
| s2's BUILD record exists and sc3's ReadOnlyCapability.status is 'qualified' before ISSUE-d3e72fe73ee775a2 is closed on it | `t5` |
| s4's BUILD/validation record exists before ISSUE-0b3114f87754959b is closed on it | `t6` |
| The catalog's mistral-large-4 entry and this Epic's own live-dispatch evidence are present before ISSUE-738d62b848fd173f's catalog-coverage sub-point is closed | `t1` |
| the filed amendment exists as a tracked AMD-* artifact for sc3's provenAgainst rename and is readable via the workflow's own amendment listing | `t7` |

## 4. References

- **[[c1]]** `prior-artifact` `LLD s6 dataModelChanges[3] -- ISSUE-738d62b848fd173f catalog-coverage sub-point`
- **[[c2]]** `prior-artifact` `LLD s6 dataModelChanges[4] -- ISSUE-738d62b848fd173f Ollama/activity-review sub-point`
- **[[c3]]** `prior-artifact` `LLD s6 dataModelChanges[5] -- ISSUE-30962d0f44df1e76`
- **[[c4]]** `prior-artifact` `LLD s6 dataModelChanges[0] -- ISSUE-910fce32967bc4ea`
- **[[c5]]** `prior-artifact` `LLD s6 dataModelChanges[1] -- ISSUE-d3e72fe73ee775a2`
- **[[c6]]** `prior-artifact` `LLD s6 dataModelChanges[2] -- ISSUE-0b3114f87754959b`
- **[[c7]]** `prior-artifact` `LLD s6 migration.migrationSteps[6] / interactionWithShared[0] -- sc3 provenAgainst HLD amendment`
