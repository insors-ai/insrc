<!-- insrc:artifact TESTS-c4c7855c8e94acc5-s1 -->

# Tests: c4c7855c8e94acc5 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 6 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-21T06:42:16.597Z on commit `ff873b805`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Bounded protected receipt with multi-megabyte evidence**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Protected WSL receipt stays bounded when full case evidence exceeds the worker limit | `scripts/__tests__/wsl-qualification-receipt.test.ts` |

**integration: Refuse invalid worker receipt or failed worker closure**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL supervisor refuses invalid receipts or failed worker closure | `scripts/__tests__/wsl-qualification-receipt.test.ts` |

**integration: WSL native cases regression suite**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Protected suite settles complete evidence only after native actor closure | `scripts/__tests__/wsl-native-cases.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-native-cases.test.ts` | 0 | 11 | 1.2 s |  |
| `scripts/__tests__/wsl-qualification-receipt.test.ts` | 0 | 2 | 0.5 s |  |

## t2

Run at 2026-12-21T06:56:57.383Z on commit `2f6b693a5`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Windows final receipt correlation and refusal paths**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Windows receipt confirmation validates durable evidence and refuses incomplete runs | `scripts/__tests__/wsl-qualification-receipt.test.ts` |

**integration: WSL qualification disposal regression suite**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Live fixture disposal requires the original identity and exact export acknowledgement | `scripts/__tests__/wsl-qualification-disposal.test.ts` |
| pass | Qualification channel binds kernel peer identity and enforces the settlement order | `scripts/__tests__/wsl-qualification-disposal.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `scripts/__tests__/wsl-qualification-disposal.test.ts` | 0 | 2 | 0.5 s |  |
| `scripts/__tests__/wsl-qualification-receipt.test.ts` | 0 | 3 | 1.7 s |  |

## t3

Run at 2026-12-21T07:54:32.560Z on commit `6e68a47e2`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Complete Windows and WSL matrix with a verified final receipt**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/complete-bounded-wsl-qualification-receipt-E20261220c4c7855c/S001/evidence/README.md links raw VM evidence including pre-disposal.json.gz (digest over decompressed bytes), cold build and enrollment, signed trust and grant, controller receipt, floor and disposition.
