<!-- insrc:artifact ISSUE-7b5dedc8bfc78991 -->

# Complete WSL native qualification within the signed trust window

## Reproduction

Cold-build commit 1020b52d0 on the selected Windows and Ubuntu 24.04 WSL2 VM. Enroll and launch the required 70-case protected native matrix. Diagnostic sequence 16 created 25 case directories, then stopped before exporting evidence. The original fixture remained available and zero entries were removed. [[c1]]

## Root cause

The protected qualification run exhausted its signed trust window before settlement. The worker reached actor closure, returned a trust refusal, and exited 5,274 milliseconds after expiry. The suite, protected owner, and privileged scope are the relevant timing boundaries. Per-phase timing has yet to identify the dominant cost. [[c1]] [[c2]] [[c3]] [[c4]]

## Fix intent

Measure preparation, case execution and settlement. Reduce the work that keeps the native matrix from completing within the existing trust window while retaining all authority checks, isolation and evidence requirements. Verify all 70 required cases and final disposal on Windows and WSL. [[c1]]

## Citations

- **[[c1]]** `doc` `docs/standalone/correct-wsl-native-qualification-ownership-coverage-E20261212fe2cd0ab/S001/evidence/dec20-wsl-enrollment-and-matrix-expiry.json`
- **[[c2]]** `code` `scripts/wsl-native-suite.mjs`
- **[[c3]]** `code` `scripts/wsl-native-protected-owner.mjs`
- **[[c4]]** `code` `scripts/__tests__/fixtures/wsl-qualification-scope.py`
