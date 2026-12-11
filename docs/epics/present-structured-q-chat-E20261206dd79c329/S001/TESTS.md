<!-- insrc:artifact TESTS-dd79c32976299859-s1 -->

# Tests: dd79c32976299859 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 21 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

## t1

Run at 2026-12-06T18:38:40.281Z on commit `a7963749d`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/shared/__tests__/chat-qa-schema.test.ts: closed request answer and outcome variants enforce structural schema**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | closed request answer and outcome variants enforce structural schema | `src/shared/__tests__/chat-qa-schema.test.ts` |

**unit: src/shared/__tests__/chat-qa-schema.test.ts: strict public types and JSON Schema share the same wire properties**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | strict public types and JSON Schema share the same wire properties | `src/shared/__tests__/chat-qa-schema.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/chat-qa-schema.test.ts` | 0 | 2 | 1.2 s |  |

## t2

Run at 2026-12-06T18:48:28.995Z on commit `eda791178`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/shared/__tests__/chat-qa-validation.test.ts: request semantics reject ambiguous identities bounds and malformed Unicode**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | request semantics reject ambiguous identities bounds and malformed Unicode | `src/shared/__tests__/chat-qa-validation.test.ts` |

**unit: src/shared/__tests__/chat-qa-validation.test.ts: group outcomes validate false alternatives comments and optional omissions**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | group outcomes validate false alternatives comments and optional omissions | `src/shared/__tests__/chat-qa-validation.test.ts` |

**unit: src/shared/__tests__/chat-qa-validation.test.ts: canonical JSON preserves source text and produces deterministic ordering**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | canonical JSON preserves source text and produces deterministic ordering | `src/shared/__tests__/chat-qa-validation.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/chat-qa-validation.test.ts` | 0 | 3 | 0.4 s |  |

## t3

Run at 2026-12-06T18:57:17.179Z on commit `ae81dd775`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: src/shared/__tests__/chat-qa-state.test.ts: trusted admission activation and scoped draft CAS preserve ownership**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | trusted admission activation and scoped draft CAS preserve ownership | `src/shared/__tests__/chat-qa-state.test.ts` |

**unit: src/shared/__tests__/chat-qa-state.test.ts: immutable terminal retries and delivery transitions reject conflicting mutations**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | immutable terminal retries and delivery transitions reject conflicting mutations | `src/shared/__tests__/chat-qa-state.test.ts` |

**unit: src/shared/__tests__/chat-qa-state.test.ts: snapshots cannot mutate stored state and refusals leave revisions unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | snapshots cannot mutate stored state and refusals leave revisions unchanged | `src/shared/__tests__/chat-qa-state.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/chat-qa-state.test.ts` | 0 | 3 | 0.5 s |  |

## t4

Run at 2026-12-06T19:07:59.501Z on commit `f0f220eea`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts: every chunk split and checkpoint restore produces equivalent request candidates**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | every chunk split and checkpoint restore produces equivalent request candidates | `vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts: quoted nested malformed and truncated envelopes remain nonactionable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | quoted nested malformed and truncated envelopes remain nonactionable | `vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts: oversized bodies lines and replay bookkeeping stay bounded**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | oversized bodies lines and replay bookkeeping stay bounded | `vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts` | 0 | 3 | 0.6 s |  |

## t5

Run at 2026-12-06T19:17:17.718Z on commit `016c8eab0`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: vscode-plugin/src/chat/__tests__/qa-adapter.test.ts: Claude Codex and Vibe assistant fixtures share opt-in QA decoding**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Claude Codex and Vibe assistant fixtures share opt-in QA decoding | `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/qa-adapter.test.ts: item replay deduplicates candidates without suppressing independent prose**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | item replay deduplicates candidates without suppressing independent prose | `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/qa-adapter.test.ts: authoring instructions remain opt-in and never reinterpret tool or permission output**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | authoring instructions remain opt-in and never reinterpret tool or permission output | `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` | 0 | 3 | 0.5 s |  |

## t6

Run at 2026-12-06T20:02:25.793Z on commit `e4f0f8ed9`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: vscode-plugin/src/chat/__tests__/qa-adapter.test.ts: QA parser checkpoints stay paired with live resumed and observer cursors**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | QA parser checkpoints stay paired with live resumed and observer cursors | `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/chat-panel.test.ts: optional QA checkpoint round trips preserve legacy session behavior**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | optional QA checkpoint round trips preserve legacy session behavior | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` | 0 | 315 | 11.2 s |  |
| `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` | 0 | 4 | 0.7 s |  |

## t7

Run at 2026-12-07T04:14:54.625Z on commit `eba975894`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 3 reported by the builder and not run by the gate.

**integration: vscode-plugin/src/chat/__tests__/qa-adapter.test.ts: production default preserves legacy output selection and permission behavior**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | production default preserves legacy output selection and permission behavior | `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` |
| pass | Claude Codex and Vibe assistant fixtures share opt-in QA decoding | `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` |
| pass | full required optional question and allowed feedback matrix validates schema drafts and outcomes | `src/shared/__tests__/chat-qa-validation.test.ts` |
| pass | resolution identities remain unique across historical records without breaking retries | `src/shared/__tests__/chat-qa-state.test.ts` |
| pass | maximum payload survives LF CRLF framing and checkpoint restoration without expanding JSON limits | `vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts` |

**smoke: Backend build and extension typecheck pass for the complete S001 source snapshot**

Reported by the builder, not run by the gate: **pass**. Evidence: S001/evidence/qualification.json run 58f0064c-2acb-4439-937d-0d0cf34e343f: prepared.buildExitCode=0, backend stages and extension host/webview typechecks.

**smoke: Extension bundle keeps pure QA contracts free of daemon storage and provider imports**

Reported by the builder, not run by the gate: **pass**. Evidence: S001/evidence/qualification.json: canonical extension bundle and bundleProbe.result=pass with only four pure QA source modules and no external imports.

**smoke: Affected legacy chat and queue regression suites pass without skipped required cases**

Reported by the builder, not run by the gate: **pass**. Evidence: S001/evidence/qualification.json run 58f0064c-2acb-4439-937d-0d0cf34e343f: 779/779 tests in 20 files; zero failure/skip/cancel/TODO; every literal top-level title verified. 19 files complete normally, chat-panel only forced-exit. Exact source/log hashes and confirmed coordinator-child cleanup.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/chat-qa-state.test.ts` | 0 | 4 | 0.5 s |  |
| `src/shared/__tests__/chat-qa-validation.test.ts` | 0 | 4 | 0.5 s |  |
| `vscode-plugin/src/chat/__tests__/qa-adapter.test.ts` | 0 | 5 | 0.6 s |  |
| `vscode-plugin/src/chat/__tests__/qa-envelope-decoder.test.ts` | 0 | 4 | 6 s |  |
