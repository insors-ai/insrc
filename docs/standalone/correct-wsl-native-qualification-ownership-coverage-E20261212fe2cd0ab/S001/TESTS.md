<!-- insrc:artifact TESTS-fe2cd0ab52d3ed65-s1 -->

# Tests: fe2cd0ab52d3ed65 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 12 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

## t1

Run at 2026-12-13T04:56:44.051Z on commit `2eaecf709`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**live: Selected WSL host readiness and enrolled-user privilege verification**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Qualification launch binds current readiness and bounds control child reaping | `scripts/__tests__/wsl-qualification-readiness.test.ts` |
| pass | Qualification channel binds kernel peer identity and enforces the settlement order | `scripts/__tests__/wsl-qualification-disposal.test.ts` |

Reported by the builder, not run by the gate: **pass**. Evidence: S001/evidence/live-invocation-readiness-binding.json and t1-admitted-root-readiness.json provide actual Windows→WSL distro and root identity checks. The new launch gate in 2eaecf709 waits in the original namespace for successful verified parent isolation before Node executes. The additional buffered-dead-peer regression passed with the focused host run 5cde8345-7b2d-4bff-9773-becb5162c2aa. A fresh live run of the updated gate remains part of full matrix verification.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-qualification-disposal.test.ts` | 0 | 2 | 0.5 s |  |
| `scripts/__tests__/wsl-qualification-readiness.test.ts` | 0 | 1 | 0.4 s |  |

## t4

Run at 2026-12-12T16:28:40.093Z on commit `c61cbe6b7`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Isolated credential overwrite, absence verification and failure cleanup**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Credential qualification verifies overwrite and cleans up partial writes without exposing values | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Private Secret Service confirms real credential overwrite and service closure | `scripts/__tests__/wsl-native-cases.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-native-cases.test.ts` | 0 | 10 | 1.6 s |  |

## t2

Run at 2026-12-13T05:00:23.949Z on commit `6328b2289`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Protected view byte correspondence, write rejection and dependency resolution**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Qualification projection uses fresh verified backing files and refuses changed source | `scripts/__tests__/wsl-qualification-projection.test.ts` |
| pass | Executable image observations bind actual mapping identities to retained material | `scripts/__tests__/wsl-qualification-images.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-qualification-images.test.ts` | 0 | 2 | 0.4 s |  |
| `scripts/__tests__/wsl-qualification-projection.test.ts` | 0 | 1 | 0.4 s |  |

## t5

Run at 2026-12-12T18:41:27.572Z on commit `e4749718c`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Original fixture identity, export acknowledgement and confined disposal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Live fixture disposal requires the original identity and exact export acknowledgement | `scripts/__tests__/wsl-qualification-disposal.test.ts` |
| pass | Qualification channel binds kernel peer identity and enforces the settlement order | `scripts/__tests__/wsl-qualification-disposal.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-qualification-disposal.test.ts` | 0 | 2 | 0.6 s |  |

## t6

Run at 2026-12-12T18:17:42.481Z on commit `692057675`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**smoke: Qualification compatibility, historical evidence and diagram consistency**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Recorded WSL native suite binds genuine isolated authority every required case and exact owned closure | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Protected suite settles complete evidence only after native actor closure | `scripts/__tests__/wsl-native-cases.test.ts` |
| pass | Retained documentation package metadata is measured as source outside the installed closure | `scripts/__tests__/wsl-native-inventory.test.ts` |
| pass | Qualification channel binds kernel peer identity and enforces the settlement order | `scripts/__tests__/wsl-qualification-disposal.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-native-cases.test.ts` | 0 | 11 | 1.3 s |  |
| `scripts/__tests__/wsl-native-inventory.test.ts` | 0 | 12 | 6.1 s |  |
| `scripts/__tests__/wsl-qualification-disposal.test.ts` | 0 | 2 | 0.6 s |  |

## t7

Run at 2026-12-13T04:46:16.733Z on commit `f10811df7`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Cold WSL build, inventory and genuine grant binding**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/correct-wsl-native-qualification-ownership-coverage-E20261212fe2cd0ab/S001/evidence/qualification-authority-windows-26300-10251/. The raw post-run-floor-observation.json records sequence 12 and envelopeDigest c37c8ec95d2d73a42fd9ae06a6cb9172027b0fd7e95a3e54154bf3e9ebfe6b32, verified equal to SHA-256 of the exact canonical signed envelope string in adjacent request.json. Same authority identity as the pre-run floor, installer 132, qualification 11 → 12. Exact source ae34e6c83 and cold build d74555cd-482a-4077-8f5c-4b137f97f09e; this validates authority preparation, not matrix completion.
