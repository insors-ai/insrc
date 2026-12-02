<!-- insrc:artifact TESTS-ba209680a7e3a826-s1 -->

# Tests: ba209680a7e3a826 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 13 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-01T19:31:47.959Z on commit `a333db13f`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: vscode-plugin/src/chat/__tests__/project-local-store.test.ts: a stageable replay recovery file refuses project-local writes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a stageable replay recovery file refuses project-local writes | `vscode-plugin/src/chat/__tests__/project-local-store.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/merged-session-store.test.ts: createVerifiedStore: writes go to the local root while git verification holds, else to the private fallback**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | createVerifiedStore: writes go to the local root while git verification holds, else to the private fallback | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/merged-session-store.test.ts: writes to an existing legacy session stay in the legacy store (no copy into the project)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | writes to an existing legacy session stay in the legacy store (no copy into the project) | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | run config persists in the session head file and reads back (old heads without the fields read as absent) | `vscode-plugin/src/chat/__tests__/session-file-store.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` | 0 | 90 | 0.4 s |  |
| `vscode-plugin/src/chat/__tests__/project-local-store.test.ts` | 0 | 26 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/session-file-store.test.ts` | 0 | 50 | 0.7 s |  |

## t2

Run at 2026-12-01T19:36:53.395Z on commit `69b5af742`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: vscode-plugin/src/chat/__tests__/session-file-store.test.ts: an interrupted replay leaves the previous transcript and cursor readable until the head commits**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an interrupted replay leaves the previous transcript and cursor readable until the head commits | `vscode-plugin/src/chat/__tests__/session-file-store.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/session-file-store.test.ts: a process holding the file lock prevents another writer from changing the session**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a process holding the file lock prevents another writer from changing the session | `vscode-plugin/src/chat/__tests__/session-file-store.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/merged-session-store.test.ts: a later replay turn owns the full transcript, checkpoint and summary in either root**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a later replay turn owns the full transcript, checkpoint and summary in either root | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/merged-session-store.test.ts: an unmarked done local head owns its id before the active purge and suppresses a running fallback**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an unmarked done local head owns its id before the active purge and suppresses a running fallback | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/merged-session-store.test.ts: merged history and its message filter read the durable promotion file once per batch**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | merged history and its message filter read the durable promotion file once per batch | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` | 0 | 90 | 0.4 s |  |
| `vscode-plugin/src/chat/__tests__/session-file-store.test.ts` | 0 | 50 | 0.6 s |  |

## t3

Run at 2026-12-01T19:42:28.237Z on commit `ce77f71e5`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**unit: vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts: the extension builds a session output on ~/.insrc/chat-output, passes it to the provider registry, and reclaims shared assets only through onEvict**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the extension builds a session output on ~/.insrc/chat-output, passes it to the provider registry, and reclaims shared assets only through onEvict | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | extension wiring: the store is built on ~/.insrc/chat-attachments, the picker and opener are injected, onEvict removes a session's attachments | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts: extension.ts runs the migration before it builds the file store over join(PATHS.insrc, 'chat-sessions') with the session cap and the onEvict**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | extension.ts runs the migration before it builds the file store over join(PATHS.insrc, 'chat-sessions') with the session cap and the onEvict | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | shouldRemoveAssetsOnEvict: assets go only when NO owner retains the head | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |

**smoke: Packaged VS Code two-workspace fallback and shared-asset retention**

Reported by the builder, not run by the gate: **pass**. Evidence: /tmp/.insrc/ba209680a7e3a826-s1-t3-smoke.md

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` | 0 | 94 | 0.8 s |  |
| `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` | 0 | 90 | 0.4 s |  |
