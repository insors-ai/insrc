<!-- insrc:artifact TESTS-1f08642487739f72-s1 -->

# Tests: 1f08642487739f72 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 46 pass, 0 fail, 0 skipped, 0 not found; 4 reported by the builder and not run by the gate.

## s1

Run at 2026-12-30T16:40:26.247Z on commit `5ea0c0d9e`. Tests check: **passed**. 46 pass, 0 fail, 0 skipped, 0 not found; 4 reported by the builder and not run by the gate.

**unit: Verified read: a copy whose bytes, size, link count, owner or identity do not match is damaged and looks absent**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a custody copy whose bytes or size differ from its row is refused while other sessions still read | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a copy with a second hard link is refused | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a copy owned by another user is refused, and says so | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a copy that gains a hard link or changes its mode while it is being hashed is refused | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Verified read: the owner check is skipped when the platform has no process.getuid**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | copies are verified on a platform with no process.getuid | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Verified read: same-size corruption is refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a custody copy changed without changing its size is still refused | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Verified read: a copy changed or deleted after verification is marked damaged on the next stat, list, damaged check or read, and a chat held in memory stops opening**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat held in memory no longer opens once its custody copy is deleted or replaced | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a rows file over 16 MB is verified once, read by range and refused once it changes | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a copy that changes after verification is damaged on stat, list and damaged, with one warning naming its chat | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a copy that changes under a read is damaged and the read says so once | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Verified read: a damaged head leaves the chat without messages and unopenable, whatever the rows hold**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a damaged head leaves the chat without messages and unopenable, whatever the rows hold | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Verified read: a damaged previous rows copy next to a good current one leaves the chat out of the feed and unopenable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a damaged previous rows copy leaves the chat out of the feed even when the current copy is intact | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Read-only store: append, setStatus and the ten fs mutators throw and nothing on disk changes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | every mutator including copyRange throws and leaves the custody folder and ledger byte-identical | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a file store over this fs refuses save, append and setStatus with WriteRefusedError and a torn rows file is not repaired | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | building and reading the retained stores leaves queue rows and every file byte-identical | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | an opened retained chat cannot be changed in its rows, and a change to its fields is not seen by the next open | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | an opened retained chat, read by segment, cannot be changed in its rows, and a change to its fields is not seen by the next open | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Read-only store: a retained chat is never active, even when its head says working**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained chat is never active, even when its head was left as working | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Read-only store: a chat a generation store holds is neither listed, counted nor opened from here**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained chat never opens in place of a generation chat of the same id, even when the generation one cannot be read | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a retained chat carrying Q&A state is still read through the checks, with one root or two and as the app composes it | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Read-only store: a chat held by two roots opens from the first-listed root**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat held by two roots opens from the root the snapshot lists first | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a chat whose copy in the first-listed root is damaged does not open from a later root | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Read-only store: the newest four opened chats are kept over all roots together**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the newest four opened chats are kept over all roots together, not four for each root | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Read-only store: a head that records another chat id opens nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat whose head records another chat id does not open, with rows or through salvage | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Row checks: a row the panel cannot show becomes a marker, including selection-outcome choices that are not strings**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a selection-outcome row whose choices are not all strings becomes a marker | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a row whose role is not a string becomes a marker instead of throwing | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a retained row of an unsupported kind becomes a labelled marker in its place and supported rows are unchanged | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Salvage: a missing, short or previous-only rows file opens with every row that parses and creates nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat whose rows file holds fewer rows than its head records opens with the rows that parse | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a chat whose rows file is missing opens empty, is left out of the feed, and nothing is created | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a chat with only a previous rows copy opens with those rows | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Long chats: showing, paging and expanding a long retained chat, read as it is or by salvage, reads only the rows asked for**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | showing, paging and expanding a long retained chat reads only the rows asked for | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | showing, paging and expanding a long retained chat opened by salvage reads only the rows asked for | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a long retained chat is shown lazily: opening reads no more than the file store needs, and older rows are read when asked for | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Long chats: a long retained chat read from its previous rows copy is read by segment**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a long retained chat read from its previous rows copy is read by segment | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a long retained chat read from its previous rows copy, which its head committed over a newer current one, is read by segment | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Long chats: a long retained chat with badly formed rows opens and shows each as a marker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a long retained chat with badly formed rows opens and shows each as a marker | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a long retained chat with badly formed rows, opened by salvage, opens and shows each as a marker | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: Shared index: a badly formed line indexes as nothing and the rows around it index as before**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a badly formed line indexes as nothing and the rows around it index as before | `vscode-plugin/src/chat/__tests__/session-index.test.ts` |
| pass | index answers equal a scan of the array | `vscode-plugin/src/chat/__tests__/session-index.test.ts` |

**integration: Panel: a retained chat opens with the retained notice, holds no lock and refuses a send, with or without chatLocks**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained chat is read-only with the retained notice and no lock, with chatLocks | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |
| pass | a retained chat is read-only with the retained notice and no lock, without chatLocks | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |
| pass | every changing message is refused in a retained chat, including a chat with a native session, and nothing changes | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |
| pass | a retained chat stays read-only when its copy is damaged and the window reloads | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: Panel: no viewer timer runs for a retained chat**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | no viewer timer runs for a retained chat, so it is not re-rendered or made writable | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: Panel: a chat held by another window keeps its existing read-only behaviour**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a second window shows a held chat read-only and every changing message is refused with both files unchanged | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |
| pass | a chat that is not retained, and a chat after a retained one, keep their ordinary behaviour | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**smoke: Real generation: all 17 retained chats open, 249,516 rows, no placeholders, append refused and no generation file changed**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/show-migrated-chat-sessions-vs-code-E202612231f086424/S001/SMOKE.md, 'Run after retained chats were made unchangeable in memory', on source 6a85c35d8: 17 listed and opened, 249,516 rows, 0 placeholders, append refused with WriteRefusedError, 340 generation files identical, queue counts unchanged; through the panel host all 17 shown with 0 warnings.

**smoke: Window: the dropdown lists the earlier chats**

Reported by the builder, not run by the gate: **pass**. Evidence: Checked by the user on an earlier build, not on this one. SMOKE.md: on the build with 766d99ab4, 'confirmed, all three window checks pass.'; on the later build with a772ad204 and 07001d1aa, opening each of the 17 earlier chats was in the list the user confirmed with 'all three checks pass.'

**smoke: Window: each opens read-only with the notice**

Reported by the builder, not run by the gate: **pass**. Evidence: Checked by the user on an earlier build, not on this one. SMOKE.md: 2026-12-29, on the build with a772ad204 and 07001d1aa, asked to check that each of the 17 earlier chats opens read-only with the notice: 'all three checks pass.'

**smoke: Window: sending is refused**

Reported by the builder, not run by the gate: **pass**. Evidence: Checked by the user on earlier builds, not on this one. SMOKE.md: on the build with 766d99ab4 sending in an earlier chat was one of the checks confirmed; on 5c67f9c65 the user ticked that sending a message in a locked chat is refused. On 6a85c35d8 the scripted run shows append refused.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` | 0 | 11 | 1.9 s |  |
| `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` | 0 | 18 | 3.1 s |  |
| `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` | 0 | 60 | 4.5 s |  |
| `vscode-plugin/src/chat/__tests__/session-index.test.ts` | 0 | 2 | 0.3 s |  |
