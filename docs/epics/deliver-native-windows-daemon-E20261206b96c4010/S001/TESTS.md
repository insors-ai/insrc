<!-- insrc:artifact TESTS-b96c401021db48d8-s1 -->

# Tests: b96c401021db48d8 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 13 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-12-06T15:40:30.407Z on commit `9089d3f74`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: contract: WSL V1 schemas preserve HLD fields and reject malformed or unknown authority**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL V1 shared schema corpus agrees with the decoder for SID and string boundaries | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 SID decimal range alternatives cover every boundary without normalization | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 golden contracts preserve exact fields, role branches and unavailable observations | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 rejects missing, unknown, nested and cross-role authority fields | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 refuses duplicate keys, invalid scalars and unsafe lexical numbers before rounding | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 validates identifier, path, version, number and primitive boundaries without coercion | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 enforces fatal UTF-8, Unicode scalars, byte-size and nesting limits | `src/shared/__tests__/wsl-codec.test.ts` |
| pass | WSL V1 decoded values and schema are immutable data with bounded local failures | `src/shared/__tests__/wsl-codec.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/wsl-codec.test.ts` | 0 | 8 | 0.6 s |  |

## t2

Run at 2026-12-06T17:04:57.110Z on commit `142b25aa2`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: contract: WSL fingerprints distinguish stable context and exact artifact inputs**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | WSL fingerprint canonical UTF-8 and domain separation match independent Python golden hashes | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL execution subject binds every measured artifact and refuses external authorization fields | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL environment binds stable identity and topology while boot and live fixture observations stay separate | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL measured trees bind exact bytes, root permissions and file symlink hardlink topology | `src/shared/__tests__/wsl-evidence.test.ts` |
| pass | WSL fingerprint inputs reject ambiguous raw JSON and unsafe object values without invoking code | `src/shared/__tests__/wsl-evidence.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/wsl-evidence.test.ts` | 0 | 5 | 0.5 s |  |
