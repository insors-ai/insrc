<!-- insrc:artifact TESTS-2846f076fd5f785f-s4 -->

# Tests: 2846f076fd5f785f s4

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 1 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-01T15:11:58.635Z on commit `f839c52c3`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: PublicViewCompatibilityGate**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | dated public view compatibility preserves configured source selection history and real code mounts | `vscode-plugin/src/panels/__tests__/scratch-dated-seams.test.ts` |

**live: PublicNativeSourceCompatibility**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t1/native-final.json; final coordinator806d557c-ac86-4640-abc8-7f2e90ea5cfe (non-skipped native TAP retained), VSCode1.141.0. SAME rich Markdown module and SHA256 as browser, loaded local PNG, trusted typing and trusted renderer Backspace deletion with independent start/result/accept/confirm proof, exact native inverses, confirmed cleanup. T1-COMPATIBILITY.json binds current source/runtime hashes and retained failed gate1.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-dated-seams.test.ts` | 0 | 1 | 1.3 s |  |
