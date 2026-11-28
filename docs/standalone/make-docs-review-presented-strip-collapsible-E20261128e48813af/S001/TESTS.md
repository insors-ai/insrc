<!-- insrc:artifact TESTS-e48813af5ed4f9e0-s1 -->

# Tests: e48813af5ed4f9e0 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## s1

Run at 2026-11-28T17:50:32.025Z on commit `57d6c43a6`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: renderShellFor(SHELL_BASELINE.nonce)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | e48813af5ed4f9e0/s1: the emitted shell matches the pinned baseline (sha256/chars/bytes) | `vscode-plugin/src/chat/__tests__/docs-review-panel-presented.test.ts` |
| pass | e48813af5ed4f9e0/s1: the presented strip is a details/summary disclosure, collapsed by default | `vscode-plugin/src/chat/__tests__/docs-review-panel-presented.test.ts` |

**unit: rvPresented source**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | e48813af5ed4f9e0/s1: the presented strip is a details/summary disclosure, collapsed by default | `vscode-plugin/src/chat/__tests__/docs-review-panel-presented.test.ts` |

**unit: SHELL_BASELINE pin**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | e48813af5ed4f9e0/s1: the emitted shell matches the pinned baseline (sha256/chars/bytes) | `vscode-plugin/src/chat/__tests__/docs-review-panel-presented.test.ts` |

**integration: createDocsReviewHost posted docs-content payloads**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | e48813af5ed4f9e0/s1: the presented list rides on docs-content, list-row opens are not presentations, and dispose drops it | `vscode-plugin/src/chat/__tests__/docs-review-panel-presented.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/docs-review-panel-presented.test.ts` | 0 | 3 | 0.6 s |  |
