<!-- insrc:artifact TESTS-639cd2159a87aedb-s5 -->

# Tests: 639cd2159a87aedb s5

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 18 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

## t1

Run at 2026-11-29T08:09:49.359Z on commit `62de6da01`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: validateModelCatalog loads the renamed catalog without throwing; tierDefaults.mid resolves to the model now canonically named 'mistral-medium-latest'**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | model-catalog-asset.test.ts: the shipped cli-vibe family pins the runtime-verified Mistral models and tier defaults (ISSUE-de3ab23659bc21fd) | `src/daemon/__tests__/model-catalog-asset.test.ts` |

**unit: resolveName matches BOTH 'mistral-vibe-cli-latest' and 'mistral-medium-3.5' as aliases of the renamed model**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | model-catalog.test.ts: resolveName (exercised via validateFamily's own internal tierDefaults resolution, not ModelRegistry's separate nameMatches helper) matches BOTH real retained alias strings 'mistral-vibe-cli-latest' and 'mistral-medium-3.5' of the renamed model | `src/daemon/__tests__/model-catalog.test.ts` |

**unit: A deliberately-broken tierDefaults.mid (pointing at a non-resolving id) throws ModelCatalogValidationError (regression guard for an inconsistent rename edit)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | model-catalog.test.ts: an inconsistently-renamed tierDefaults.mid (updated id but a stale reference left behind) refuses with ModelCatalogValidationError (s5/t1 regression guard) | `src/daemon/__tests__/model-catalog.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/model-catalog-asset.test.ts` | 0 | 6 | 0.8 s |  |
| `src/daemon/__tests__/model-catalog.test.ts` | 0 | 14 | 0.7 s |  |

## t2

Run at 2026-11-29T08:13:28.973Z on commit `0836de609`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: readVibeExportEvidence returns activeModel/outcome/errorMessage from a well-formed export.json**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | readVibeExportEvidence returns activeModel/outcome/errorMessage from a well-formed export.json | `src/daemon/__tests__/model-check.test.ts` |

**unit: readVibeExportEvidence returns all three fields undefined for a missing, unreadable or unparseable export.json, never throwing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | readVibeExportEvidence returns all three fields undefined for a missing, unreadable or unparseable export.json, never throwing | `src/daemon/__tests__/model-check.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/model-check.test.ts` | 0 | 17 | 5.4 s |  |

## t3

Run at 2026-11-29T08:18:02.795Z on commit `4652587cd`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: vibeThinkingDowngradeWarning returns true for stderr containing the live-confirmed downgrade wording naming the exact claimed effort**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | vibeThinkingDowngradeWarning returns true for stderr containing the live-confirmed downgrade wording naming the exact claimed effort | `src/daemon/__tests__/model-check.test.ts` |

**unit: vibeThinkingDowngradeWarning returns false for unrelated stderr or a different effort's downgrade wording**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | vibeThinkingDowngradeWarning returns false for unrelated stderr or a different effort's downgrade wording | `src/daemon/__tests__/model-check.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/model-check.test.ts` | 0 | 19 | 5.6 s |  |

## t4

Run at 2026-11-29T08:21:21.486Z on commit `4509aada9`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: vibeActiveModelMatches returns true when requestedId is 'mistral-vibe-cli-latest' and observedActiveModel is 'mistral-medium-latest' -- the exact shipped case the review's finding 2 demonstrated as failing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | vibeActiveModelMatches returns true when requestedId is 'mistral-vibe-cli-latest' and observedActiveModel is 'mistral-medium-latest' -- the exact shipped case the review's finding 2 demonstrated as failing (s5/t4) | `src/daemon/__tests__/model-catalog-asset.test.ts` |

**unit: vibeActiveModelMatches returns false for a genuine model substitution the catalog does not declare as an alias**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | vibeActiveModelMatches returns false for a genuine model substitution the catalog does not declare as an alias | `src/daemon/__tests__/model-check.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/model-catalog-asset.test.ts` | 0 | 7 | 0.9 s |  |
| `src/daemon/__tests__/model-check.test.ts` | 0 | 20 | 5.8 s |  |

## t5

Run at 2026-11-29T11:35:13.081Z on commit `781b813f7`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: An effort never probed (deadline exhausted before its turn) is classified 'rejected' with evidence naming the exhausted budget**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | An effort never probed (deadline exhausted before its turn) is classified 'rejected' with evidence naming the exhausted budget | `src/daemon/__tests__/model-check.test.ts` |

**unit: An effort probe that is unreachable, times out, or returns a malformed export with no completion evidence is classified 'rejected'**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | An effort probe that is unreachable, times out, or returns a malformed export with no completion evidence is classified 'rejected' | `src/daemon/__tests__/model-check.test.ts` |

**unit: A claimed effort whose probe completes with the model confirmed and neither refusal signal present is classified 'recognised-unconfirmed' -- and ONLY this case produces that verdict**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A claimed effort whose probe completes with the model confirmed and neither refusal signal present is classified 'recognised-unconfirmed' -- and ONLY this case produces that verdict | `src/daemon/__tests__/model-check.test.ts` |

**unit: A claimed effort whose stderr matches vibeThinkingDowngradeWarning, or whose export outcome/errorMessage names the effort, is classified 'rejected' via the deterministic-refusal path (case 1)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A claimed effort whose stderr matches vibeThinkingDowngradeWarning, or whose export outcome/errorMessage names the effort, is classified 'rejected' via the deterministic-refusal path (case 1) | `src/daemon/__tests__/model-check.test.ts` |

**unit: The model-liveness gate reports runs:false with an error naming the mismatch, and every claimed effort 'rejected' via the notChecked-style wording, when vibeActiveModelMatches is false or readVibeExportEvidence reports no success-class outcome**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | The model-liveness gate reports runs:false with an error naming the mismatch, and every claimed effort 'rejected' via the notChecked-style wording, when vibeActiveModelMatches is false or readVibeExportEvidence reports no success-class outcome | `src/daemon/__tests__/model-check.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/model-check.test.ts` | 0 | 44 | 5.9 s |  |

## t6

Run at 2026-11-29T08:43:23.433Z on commit `eb39167f8`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: checkModel for a never-probed effort (budget exhaustion) returns verdict 'rejected'; approveCheck REFUSES to approve it (invalid-efforts) -- the integration test the review explicitly asked for, proving the fix structurally, not just by documentation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | checkModel for a never-probed effort (budget exhaustion) returns verdict 'rejected'; approveCheck REFUSES to approve it (invalid-efforts) -- the integration test the review explicitly asked for, proving the fix structurally, not just by documentation | `src/daemon/__tests__/model-check.test.ts` |

**integration: checkModel for a probe-failure effort (unreachable/malformed export) likewise returns 'rejected' and is likewise refused by approveCheck**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | checkModel for a probe-failure effort (unreachable/malformed export) likewise returns 'rejected' and is likewise refused by approveCheck | `src/daemon/__tests__/model-check.test.ts` |

**integration: approveCheck still accepts an effort whose verdict is 'recognised-unconfirmed' from a genuinely completed, model-confirmed run -- confirming the narrowed case is still approvable exactly as claude/codex's existing informed-consent pattern already allows**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | approveCheck still accepts an effort whose verdict is 'recognised-unconfirmed' from a genuinely completed, model-confirmed run -- confirming the narrowed case is still approvable exactly as claude/codex's existing informed-consent pattern already allows | `src/daemon/__tests__/model-check.test.ts` |

**integration: checkModel's existing invalid-params guard for an already-listed modelId is unaffected by the rename or the classification change**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | checkModel's existing invalid-params guard for an already-listed modelId is unaffected by the rename or the classification change | `src/daemon/__tests__/model-check.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/model-check.test.ts` | 0 | 29 | 5.6 s |  |

## t7

Run at 2026-11-29T11:00:22.764Z on commit `8e14acc41`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Every shipped cli-vibe model id (including the renamed 'mistral-medium-latest' and its retained aliases 'mistral-vibe-cli-latest'/'mistral-medium-3.5') dispatches successfully with vibeActiveModelMatches confirming the observed active_model**

Reported by the builder, not run by the gate: **pass**. Evidence: INSRC_LIVE_TESTS=1 npx tsx --test src/daemon/__tests__/model-check-vibe-live.test.ts against the installed vibe 3.1.4 binary (fixed stderr-capture test, run after the catalog alias fix). All 5 model ids and every retained alias dispatched with outcome 'finished' and vibeActiveModelMatches true. Full run log (24 dispatches, each logged with exitCode/stderr/evidence): /tmp/insrc-vibe-t7-live.log. Test run: 1 pass, 0 fail, 101s.

**live: Every shipped model's full declared efforts list runs without a stderr downgrade match or an export.json backend rejection**

Reported by the builder, not run by the gate: **pass**. Evidence: Same run and log (/tmp/insrc-vibe-t7-live.log): all 14 declared-effort dispatches logged with their real stderr (captured via spawnSync on every exit code, not just nonzero) -- `grep -i 'cannot send thinking' /tmp/insrc-vibe-t7-live.log` returns zero matches across all 24 log lines, and no outcome/errorMessage named any claimed effort.

**live: The tier defaults (core/mid/cheap) and the summariser model each resolve to a model this sweep confirms via vibeActiveModelMatches, including the renamed mid-tier default**

Reported by the builder, not run by the gate: **pass**. Evidence: Same run: tierDefaults.core (mistral-large-4-0), .mid (mistral-medium-latest, the renamed t1 default) and .cheap (zai-glm-5-3-flash), plus summariserModel (zai-glm-5-3-flash), each confirmed among the model ids the sweep's own dispatch loop (logged in /tmp/insrc-vibe-t7-live.log) already verified live.
