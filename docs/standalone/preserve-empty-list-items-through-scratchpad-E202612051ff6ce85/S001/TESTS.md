<!-- insrc:artifact TESTS-1ff6ce85c7138330-s1 -->

# Tests: 1ff6ce85c7138330 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 19 pass, 0 fail, 0 skipped, 0 not found; 5 reported by the builder and not run by the gate.

## t1

Run at 2026-12-06T06:27:38.114Z on commit `e82061ab6`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: ScratchEmptyListSyntax**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchEmptyListSyntax: only canonical list-owned markers pass without losing raw protection | `vscode-plugin/src/panels/__tests__/scratch-empty-list.test.ts` |
| pass | ScratchEmptyListSyntax: inline foreign malformed and alternate HTML stay unsupported | `vscode-plugin/src/panels/__tests__/scratch-empty-list.test.ts` |

**unit: ScratchListCanonicalIntent**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchListCanonicalIntent: only unrepresentable boolean spread canonicalizes with no document mutation | `vscode-plugin/src/panels/__tests__/scratch-empty-list.test.ts` |
| pass | ScratchListCanonicalIntent: semantic revision3 preserves actual schema and historical2 fingerprint framing | `vscode-plugin/src/panels/__tests__/scratch-empty-list.test.ts` |

**integration: ScratchEmptyListCodec**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchEmptyListCodec: actual configured empty-list documents pass independent admission and exact intent | `vscode-plugin/src/panels/__tests__/scratch-empty-list.test.ts` |
| pass | ScratchEmptyListTypingBaseline: trusted new-line dash Space preserves the configured document | `vscode-plugin/src/panels/__tests__/scratch-empty-list.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-empty-list.test.ts` | 0 | 6 | 3.9 s |  |

## t2

Run at 2026-12-06T06:36:50.120Z on commit `2dc645a20`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchRecoveryOnlyCodecCompatibility**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchRecoveryOnlyCodecCompatibility: actual legacy identity recovers copies but both ends refuse live compilation | `vscode-plugin/src/panels/__tests__/scratch-compile-client.test.ts` |
| pass | ScratchRecoveryOnlyCodecCompatibility: readiness is exact and contains at most one distinct valid legacy digest | `vscode-plugin/src/panels/__tests__/scratch-compile-client.test.ts` |
| pass | ScratchRecoveryOnlyCodecCompatibility: forged downgraded and timed-out begin acknowledgements cannot grant editing | `vscode-plugin/src/panels/__tests__/scratch-compile-client.test.ts` |
| pass | ScratchRecoveryOnlyCodecCompatibility: failed raw resets and invalid identities retain recovery purpose | `vscode-plugin/src/panels/__tests__/scratch-compile-client.test.ts` |
| pass | ScratchRecoveryOnlyCodecCompatibility: active jobs prevent changing purpose and stale headers cannot cross epochs | `vscode-plugin/src/panels/__tests__/scratch-compile-client.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-compile-client.test.ts` | 0 | 11 | 1.3 s |  |

## t3

Run at 2026-12-06T06:49:49.242Z on commit `2668bb8e3`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: ScratchEmptyListRecovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchEmptyListRecovery: actual historical codec2 Enter dash Space journal produces an exact copy without changing its records | `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` |
| pass | ScratchJournalRecovery: fresh configured workers replay exact rich LF CRLF and dated empty-marker prefixes into explicit copies | `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` |
| pass | ScratchJournalRecovery: corrupt gapped symlink and incompatible journals stay inert alongside a real legacy reader | `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` |
| pass | ScratchJournalRecovery: native reopened journal recovery opens only an explicit untitled copy and retains source and records | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | ScratchJournalRecovery: text fallback rechecks pending frames and source changes after awaited journal discovery | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |

**integration: ScratchRecoveryOnlyCodecCompatibility**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ScratchRecoveryOnlyCodecCompatibility: actual legacy identity recovers copies but both ends refuse live compilation | `vscode-plugin/src/panels/__tests__/scratch-compile-client.test.ts` |
| pass | ScratchRecoveryOnlyCodecCompatibility: failed raw resets and invalid identities retain recovery purpose | `vscode-plugin/src/panels/__tests__/scratch-compile-client.test.ts` |
| pass | durable recovery refuses missing duplicate and unacknowledged tails before starting replay | `vscode-plugin/src/panels/__tests__/scratch-compile-client.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-compile-client.test.ts` | 0 | 11 | 1.2 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-deferred-compile.test.ts` | 0 | 4 | 5.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 44 | 7.1 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-journal-recovery.test.ts` | 0 | 6 | 0.8 s |  |

## t4

Run at 2026-12-06T07:04:43.534Z on commit `81a1e8d2a`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: ScratchEmptyListTyping**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/build-evidence/t4/summary.json and round2/current, round2/floor; final owned coordinator9a68af1b-ff61-49e7-a9c6-f1ba5df0b22f:2pass0fail0skip, exact model/source/history/Find/date and2/3 native recovery checks.

## t5

Run at 2026-12-06T08:15:34.764Z on commit `17ffaa482`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: ScratchEmptyListQualification: frozen regressions and compatibility**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/build-evidence/t5/qualification.json — frozen commit 6667d71ee; offline 077933b2:414/414 across95files, current 00b5b649:10/10 across7files, floor b4aaead4:5/5 across3files, audits1a859355:4/4. Zero skips/failures, confirmed owned actor closure,402 exact frozen inputs. Actual pinned dependency receipts supplement the unchanged vendor manifest omitted from the aggregate enumeration; original freeze retained. Prior failures and diagnostic runs retained.

## t6

Run at 2026-12-06T08:38:18.421Z on commit `ee509846c`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: ScratchEmptyListQualification: full-bound rich/dense timing**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/build-evidence/t6/qualification.json. Unchanged valid run852840b2:3/3native roles,40actual profiles,20trusted edits per original1MiB corpus; medianrender106.45/72.45ms<=150; actual2000ms idle separated from measured processing1718.5/1134.6ms p95. All402 prior runtime/driver inputs still exact; new isolated rollback test is separately qualified, never substituted for this existing source-bound evidence.

**smoke: ScratchEmptyListQualification: coherent package and rollback**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/build-evidence/t6/qualification.json coupledJournalRollback and journal-rollback/final: fresh runefce1d7d-b760-4faa-b17a-43b30c5c523f passes2/2current/floor with confirmed closure. Both actual codec2 and actual captured codec3 pending prefixes survive current->older->current renderer cycles and host shutdown with exact original source/journal filenames/bytes. Codec2 source open is refused; compatible codec3 source opens but explicit pending-copy operation is refused by older client. Restored current client produces exact explicit copies of both originals without applying/rebasing/discarding. Three new qualification-only inputs have fresh measured hashes; all402prior inputs, exact VSIX/worker/dependency closure are unchanged. Initial failed registered verdict and diagnostic preserved. Explicit extension typecheck passes. Renderer rollback/mixed runtime scope, not an installer downgrade.

## t7

Run at 2026-12-06T08:45:21.029Z on commit `9262e48e1`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: ScratchEmptyListQualification: source-bound BUILD handoff and critical self-review**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/preserve-empty-list-items-through-scratchpad-E202612051ff6ce85/S001/BUILD-HANDOFF.md prepared and committed9262e48e1 before this final validation. build-evidence/t7/final-source-manifest.json verifies406exact inputs (402unchanged frozen +3new separately qualified test inputs +1unchanged vendor pin) and exact tested VSIX aa9ce4f78d744d08a5abf04d60e9e3a7916d44ac3f418ed99483d3a9f29e5ac2. self-check-evidence.json binds handoff/evidence hashes and tasks1–6passed. Critical review covers every requested domain and fixes/retains prior findings; genuine414offline,10current,5floor,4audits,3typing and2coupledrollback results with zero skips/failures and confirmed closure. Root/extension typechecks clean; code diff whitespace clean. Human BUILD presentation follows this final verdict; installation/installed-byte verification remain explicitly deferred. Fresh sequence rendering unavailable (browser access host); source/table checked, actual native UI screenshot inspected. Honest profile-processing/OS-IME/renderer-rollback limits retained.
