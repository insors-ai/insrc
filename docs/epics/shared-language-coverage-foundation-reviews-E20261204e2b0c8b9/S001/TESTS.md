<!-- insrc:artifact TESTS-e2b0c8b9b30b6a93-s1 -->

# Tests: e2b0c8b9b30b6a93 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 35 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-04T15:13:45.989Z on commit `89d1495e7`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: types.test.ts: the sc1 type fixtures compile, with each expected error a real one**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the sc1 type fixtures compile, with each expected error a real one | `src/workflow/language-coverage/__tests__/types.test.ts` |
| pass | every compile-time fixture of the module is compiled by one of the tests above | `src/workflow/language-coverage/__tests__/types.test.ts` |

**unit: types.test.ts: the sc2 coverage fixtures compile, and a non-audited entry without cause, detail or toResolve is rejected**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the sc2 coverage fixtures compile, and a non-audited entry without cause, detail or toResolve is rejected | `src/workflow/language-coverage/__tests__/types.test.ts` |

**unit: types.test.ts: the sc3 and sc4 type fixtures compile, with each expected error a real one**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the sc3 and sc4 type fixtures compile, with each expected error a real one | `src/workflow/language-coverage/__tests__/types.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/language-coverage/__tests__/types.test.ts` | 0 | 4 | 1.7 s |  |

## t2

Run at 2026-12-04T15:21:28.980Z on commit `ad657a27a`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: descriptor-check.test.ts: every missing required part is named in one refusal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | every missing required part is named in one refusal | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` |

**unit: descriptor-check.test.ts: every inconsistent part is named in one refusal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | every inconsistent part is named in one refusal | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` |

**unit: descriptor-check.test.ts: a claim fileName that is not a plain name or a leading-star suffix is refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a claim fileName that is not a plain name or a leading-star suffix is refused | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` |

**unit: descriptor-check.test.ts: a graphTimeoutMs that is not a positive whole number is refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a graphTimeoutMs that is not a positive whole number is refused | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` |

**unit: descriptor-check.test.ts: an auditable project kind without the hook its graph source needs is refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an auditable project kind without the hook its graph source needs is refused | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` |

**unit: descriptor-check.test.ts: a named scheme with no ordering yet is refused as not yet provided**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a named scheme with no ordering yet is refused as not yet provided | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` |

**unit: descriptor-check.test.ts: an invalid or empty test-file pattern, an empty command and an absent command key are refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an invalid or empty test-file pattern, an empty command and an absent command key are refused | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` |

**unit: descriptor-check.test.ts: an absent or empty suffix list and a malformed suffix are refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an absent or empty suffix list and a malformed suffix are refused | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` |

**unit: descriptor-check.test.ts: the allowed repeats, suffixes, extra hooks and hook-free non-auditable kinds are accepted**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the allowed repeats, suffixes, extra hooks and hook-free non-auditable kinds are accepted | `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/language-coverage/__tests__/descriptor-check.test.ts` | 0 | 9 | 0.2 s |  |

## t3

Run at 2026-12-04T15:26:19.424Z on commit `4e7b49fa3`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: registry.test.ts: units() returns each unit's claim rules exactly as registered, in order**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | units() returns each unit's claim rules exactly as registered, in order | `src/workflow/language-coverage/__tests__/registry.test.ts` |

**unit: registry.test.ts: a refused unit is not returned by units()**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a refused unit is not returned by units() | `src/workflow/language-coverage/__tests__/registry.test.ts` |

**unit: registry.test.ts: a value that is not a unit is refused without throwing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a value that is not a unit is refused without throwing | `src/workflow/language-coverage/__tests__/registry.test.ts` |

**unit: registry.test.ts: two units claiming the same file name both register and both are returned by units() (running both over one directory is proven by the gathering Story)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | two units claiming the same file name both register and both are returned by units() | `src/workflow/language-coverage/__tests__/registry.test.ts` |

**unit: registry.test.ts: a duplicate language id is refused and the first unit is unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a duplicate language id is refused and the first unit is unchanged | `src/workflow/language-coverage/__tests__/registry.test.ts` |

**unit: registry.test.ts: the stored unit is a deep-frozen copy with hooks bound at registration**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the stored unit is a deep-frozen copy with hooks bound at registration | `src/workflow/language-coverage/__tests__/registry.test.ts` |

**unit: registry.test.ts: units() is a new list sorted by languageId whatever the registration order**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | units() is a new list sorted by languageId whatever the registration order | `src/workflow/language-coverage/__tests__/registry.test.ts` |

**unit: registry-factory.test.ts: empty and shipped registries are independent and the shipped list is empty**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | empty and shipped registries are independent and the shipped list is empty | `src/workflow/language-coverage/__tests__/registry-factory.test.ts` |

**unit: registry-factory.test.ts: a factory over a list holding a refused unit throws naming the unit and its parts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a factory over a list holding a refused unit throws naming the unit and its parts | `src/workflow/language-coverage/__tests__/registry-factory.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/language-coverage/__tests__/registry-factory.test.ts` | 0 | 2 | 0.2 s |  |
| `src/workflow/language-coverage/__tests__/registry.test.ts` | 0 | 7 | 0.2 s |  |

## t4

Run at 2026-12-04T15:28:27.508Z on commit `fa5673a34`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: version-comparers.test.ts: semver and go-module versions are ordered, including build metadata and pseudo-versions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | semver and go-module versions are ordered, including build metadata and pseudo-versions | `src/workflow/language-coverage/__tests__/version-comparers.test.ts` |

**unit: version-comparers.test.ts: a version the scheme cannot parse is uncomparable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a version the scheme cannot parse is uncomparable | `src/workflow/language-coverage/__tests__/version-comparers.test.ts` |

**unit: version-comparers.test.ts: a custom scheme follows the unit's hook, and a throwing or invalid hook is uncomparable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a custom scheme follows the unit's hook, and a throwing or invalid hook is uncomparable | `src/workflow/language-coverage/__tests__/version-comparers.test.ts` |

**unit: version-comparers.test.ts: a scheme that is not provided is uncomparable, and a semver unit never calls its extra hook**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a scheme that is not provided is uncomparable, and a semver unit never calls its extra hook | `src/workflow/language-coverage/__tests__/version-comparers.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/language-coverage/__tests__/version-comparers.test.ts` | 0 | 4 | 0.2 s |  |

## t5

Run at 2026-12-04T15:30:27.818Z on commit `0bd22c84c`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: marker-catalogue.test.ts: every listed ecosystem file matches its ecosystem**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | every listed ecosystem file matches its ecosystem | `src/workflow/language-coverage/__tests__/marker-catalogue.test.ts` |

**unit: marker-catalogue.test.ts: a different case, a non-marker file and a path match nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a different case, a non-marker file and a path match nothing | `src/workflow/language-coverage/__tests__/marker-catalogue.test.ts` |

**unit: marker-catalogue.test.ts: version and known limit are present and every pattern is anchored**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | version and known limit are present and every pattern is anchored | `src/workflow/language-coverage/__tests__/marker-catalogue.test.ts` |

**unit: marker-catalogue.test.ts: list holds exactly what match returns and cannot be changed**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | list holds exactly what match returns and cannot be changed | `src/workflow/language-coverage/__tests__/marker-catalogue.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/language-coverage/__tests__/marker-catalogue.test.ts` | 0 | 4 | 0.2 s |  |

## t6

Run at 2026-12-04T15:32:12.566Z on commit `e68ef3d2a`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: tooling-provider.test.ts: every request is refused as permission-off, with no, a live or an aborted signal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | every request is refused as permission-off, with no, a live or an aborted signal | `src/workflow/language-coverage/__tests__/tooling-provider.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/language-coverage/__tests__/tooling-provider.test.ts` | 0 | 1 | 0.2 s |  |

## t7

Run at 2026-12-04T15:43:12.079Z on commit `f13e13523`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: draft-units.test.ts: the draft Gradle and Go units state the files they claim and the project kind each shows (attributing repository paths with these rules is proven by the gathering Story)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the draft Gradle and Go units state the files they claim and the project kind each shows | `src/workflow/language-coverage/__tests__/draft-units.test.ts` |

**integration: draft-units.test.ts: the draft Gradle project kind states graph source tooling and the draft Go project kind states files, each with its time limit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the draft Gradle project kind states graph source tooling and the draft Go project kind states files, each with its time limit | `src/workflow/language-coverage/__tests__/draft-units.test.ts` |

**integration: draft-units.test.ts: the draft units keep their test-file naming, typecheck command, test command and result format through registration (the build gate and analyzer using them is proven by the Story that switches them)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the draft units keep their test-file naming, typecheck command, test command and result format through registration | `src/workflow/language-coverage/__tests__/draft-units.test.ts` |

**integration: draft-units.test.ts: the draft units keep their source suffixes through registration (leaving such files out of the unclaimed list is proven by the gathering Story)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the draft units keep their source suffixes through registration | `src/workflow/language-coverage/__tests__/draft-units.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/workflow/language-coverage/__tests__/draft-units.test.ts` | 0 | 4 | 0.3 s |  |
