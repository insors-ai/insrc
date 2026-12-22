<!-- insrc:artifact ISSUE-c4c7855c8e94acc5 -->

# Complete the bounded WSL qualification receipt

## Reproduction

Run the protected Windows and WSL native qualification matrix for candidate e0b8452d0. Qualification sequence 22 exported evidence showing all 70 planned cases passed. Final verification took 31,459 ms and settlement took 10,681 ms. The worker then exited with EFBIG and Windows produced no controller-result.json. The terminal export recorded settlement pending and deletion unconfirmed. The expected outcome is a verified final controller receipt and confirmed disposition.

## Root cause

The control launcher imposes a 256 KiB RLIMIT_FSIZE on the worker. The native suite entry serializes the entire result to a single file before emitting its terminal receipt. The matching pre-disposal export alone measured 6,629,522 bytes. The final write exceeded the inherited limit, and the Windows controller correctly withheld confirmation.

## Fix intent

Complete qualification using a bounded final worker receipt and the verified, durable evidence already exchanged by the qualification protocol. Preserve the worker limits, signed interval, full case and correspondence evidence, and fail-closed disposition confirmation. Validate the end-to-end Windows and WSL path and failure handling.

## Citations

- **[[c1]]** `doc` `docs/standalone/complete-wsl-native-qualification-within-signed-E202612207b5dedc8/S001/evidence/dec20-seq22-partial-export.json`
- **[[c2]]** `code` `scripts/__tests__/fixtures/wsl-qualification-control-launch.py:174`
- **[[c3]]** `code` `scripts/__tests__/fixtures/wsl-native-suite-entry.mjs:151-154`
- **[[c4]]** `code` `scripts/__tests__/fixtures/wsl-qualification-export-controller.ps1:115`
