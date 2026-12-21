<!-- insrc:artifact TESTS-fde1255d81202437-s1 -->

# Tests: fde1255d81202437 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 11 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

## s1

Run at 2026-12-12T13:31:27.913Z on commit `b0d07ddd8`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

**contract: The shipped file validates and lists exactly the agreed models, aliases, efforts and tier defaults**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | model-catalog-asset.test.ts: shipped asset validates, ships via copy-assets, lists today's models and aliases; its tier defaults equal DEFAULT_TIERS; the installer reads its defaults from the file; the summariser comes from summariserModel | `src/daemon/__tests__/model-catalog-asset.test.ts` |
| pass | model-catalog-asset.test.ts: the shipped cli-vibe family pins the runtime-verified Mistral models and tier defaults (ISSUE-de3ab23659bc21fd) | `src/daemon/__tests__/model-catalog-asset.test.ts` |
| pass | model-catalog-asset.test.ts: the shipped file validates, lists ollama-claude after the existing families, and every host-family model has hosting 'cloud' with its efforts | `src/daemon/__tests__/model-catalog-asset.test.ts` |

**contract: The VS Code coreModel setting default equals the shipped tool-loop model**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | The VS Code coreModel setting default equals the shipped tool-loop model | `src/daemon/__tests__/model-catalog-asset.test.ts` |

**contract: Removed ids are absent from every family**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | model-catalog-asset.test.ts: shipped asset validates, ships via copy-assets, lists today's models and aliases; its tier defaults equal DEFAULT_TIERS; the installer reads its defaults from the file; the summariser comes from summariserModel | `src/daemon/__tests__/model-catalog-asset.test.ts` |
| pass | model-catalog-asset.test.ts: the shipped cli-vibe family pins the runtime-verified Mistral models and tier defaults (ISSUE-de3ab23659bc21fd) | `src/daemon/__tests__/model-catalog-asset.test.ts` |
| pass | model-catalog-asset.test.ts: the shipped file validates, lists ollama-claude after the existing families, and every host-family model has hosting 'cloud' with its efforts | `src/daemon/__tests__/model-catalog-asset.test.ts` |

**contract: The offered effort values equal the shipped models' efforts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the catalog declares models.tiers.{core,mid,cheap}.effort as enum ['', 'low','medium','high','xhigh','max','ultra'] (the shipped efforts) with default '' | `src/config/__tests__/config-catalog-contract.test.ts` |

**unit: mistral-large-4 resolves to mistral-large-4-0 with no fallback**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | mistral-large-4 resolves to mistral-large-4-0 with no fallback | `src/daemon/__tests__/model-catalog-asset.test.ts` |

**unit: A removed vendor id resolves to the tier default as unlisted-model**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A removed vendor id resolves to the tier default as unlisted-model | `src/daemon/__tests__/model-catalog-asset.test.ts` |

**unit: A removed Ollama-hosted id resolves to no model as model-not-supported**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A removed Ollama-hosted id resolves to no model as model-not-supported | `src/daemon/__tests__/model-catalog-asset.test.ts` |

**live: gpt-6.3-astra and gpt-6.1-terra with their efforts on Codex**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/refresh-shipped-model-definitions-latest-version-E20261212fde1255d/S001/live/codex.txt

**live: zai-glm-5-3, and mistral-large-4-0 at medium, on Vibe**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/refresh-shipped-model-definitions-latest-version-E20261212fde1255d/S001/live/vibe.txt

**live: qwen4:35b-a3b loads on local Ollama and its memory use is measured**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/refresh-shipped-model-definitions-latest-version-E20261212fde1255d/S001/live/qwen4.txt

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/config/__tests__/config-catalog-contract.test.ts` | 0 | 13 | 0.7 s |  |
| `src/daemon/__tests__/model-catalog-asset.test.ts` | 0 | 10 | 1 s |  |
