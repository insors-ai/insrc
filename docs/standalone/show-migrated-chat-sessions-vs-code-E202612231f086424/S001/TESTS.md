<!-- insrc:artifact TESTS-1f08642487739f72-s1 -->

# Tests: 1f08642487739f72 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 118 pass, 0 fail, 0 skipped, 0 not found; 8 reported by the builder and not run by the gate.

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

## t1

Run at 2026-12-31T13:16:10.866Z on commit `8be99fca5`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a ledger whose hash differs from the staged receipt makes the loader refuse and return nothing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a ledger whose hash differs from the staged receipt makes the loader refuse and return nothing | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a ledger of 300 read-only rows is read completely**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a ledger of 300 read-only rows is read completely | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` | 0 | 61 | 4.5 s |  |

## t2

Run at 2026-12-31T13:17:16.975Z on commit `8be99fca5`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a snapshot whose hash differs from the receipt yields no roots**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a snapshot whose hash differs from the receipt yields no roots | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: only chat-sessions, workspace and profile roots for the active repo key are selected**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | only chat-sessions, workspace and profile roots for the active repo key are selected | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: roots are returned in snapshot order, so the first listed root wins a shared id**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | roots are returned in snapshot order, so the first listed root wins a shared id | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a chat held by two roots opens from the root the snapshot lists first | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a repo with no retained roots has no retained history**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a repo with no retained roots has no retained history | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a merged chain with an empty generation store lists, opens and counts the retained sessions in the history feed**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a merged chain with an empty generation store lists, opens and counts the retained sessions in the history feed | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` | 0 | 61 | 4.5 s |  |

## t3

Run at 2026-12-31T13:18:43.423Z on commit `8be99fca5`. Tests check: **passed**. 13 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: every mutator including copyRange throws and leaves the custody folder and ledger byte-identical**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | every mutator including copyRange throws and leaves the custody folder and ledger byte-identical | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: head, rows and rows.previous names resolve to the ledger row and an unknown name is not found**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | head, rows and rows.previous names resolve to the ledger row and an unknown name is not found | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a custody copy whose bytes or size differ from its row is refused while other sessions still read**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a custody copy whose bytes or size differ from its row is refused while other sessions still read | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a custody copy changed without changing its size is still refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a custody copy changed without changing its size is still refused | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy with a second hard link is refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a copy with a second hard link is refused | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy owned by another user is refused, and says so**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a copy owned by another user is refused, and says so | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy that gains a hard link or changes its mode while it is being hashed is refused**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a copy that gains a hard link or changes its mode while it is being hashed is refused | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: copies are verified on a platform with no process.getuid**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | copies are verified on a platform with no process.getuid | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy that changes after verification is damaged on stat, list and damaged, with one warning naming its chat**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a copy that changes after verification is damaged on stat, list and damaged, with one warning naming its chat | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a copy that changes under a read is damaged and the read says so once**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a copy that changes under a read is damaged and the read says so once | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a rows file over 16 MB is verified once, read by range and refused once it changes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a rows file over 16 MB is verified once, read by range and refused once it changes | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat held in memory no longer opens once its custody copy is deleted or replaced**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat held in memory no longer opens once its custody copy is deleted or replaced | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a damaged copy is never listed, even before anything calls verifyAll**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a damaged copy is never listed, even before anything calls verifyAll | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` | 0 | 61 | 4.5 s |  |

## t4

Run at 2026-12-31T13:19:51.518Z on commit `8be99fca5`. Tests check: **passed**. 24 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a file store over this fs refuses save, append and setStatus with WriteRefusedError and a torn rows file is not repaired**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a file store over this fs refuses save, append and setStatus with WriteRefusedError and a torn rows file is not repaired | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a save that would evict an old chat is refused before anything is removed, over a store with a small cap**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a save that would evict an old chat is refused before anything is removed, over a store with a small cap | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: append and setStatus on a chat opened by salvage are refused, not silently dropped**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | append and setStatus on a chat opened by salvage are refused, not silently dropped | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: an opened retained chat cannot be changed in its rows, and a change to its fields is not seen by the next open**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an opened retained chat cannot be changed in its rows, and a change to its fields is not seen by the next open | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: an opened retained chat, read by segment, cannot be changed in its rows, and a change to its fields is not seen by the next open**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an opened retained chat, read by segment, cannot be changed in its rows, and a change to its fields is not seen by the next open | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat whose rows file holds fewer rows than its head records opens with the rows that parse**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat whose rows file holds fewer rows than its head records opens with the rows that parse | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat whose rows file is missing opens empty, is left out of the feed, and nothing is created**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat whose rows file is missing opens empty, is left out of the feed, and nothing is created | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat with only a previous rows copy opens with those rows**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat with only a previous rows copy opens with those rows | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a damaged head leaves the chat without messages and unopenable, whatever the rows hold**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a damaged head leaves the chat without messages and unopenable, whatever the rows hold | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a damaged previous rows copy leaves the chat out of the feed even when the current copy is intact**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a damaged previous rows copy leaves the chat out of the feed even when the current copy is intact | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a damaged current rows copy leaves the chat out of the feed even when an older rows copy exists, and the log names the chat**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a damaged current rows copy leaves the chat out of the feed even when an older rows copy exists, and the log names the chat | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat whose copy in the first-listed root is damaged does not open from a later root**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat whose copy in the first-listed root is damaged does not open from a later root | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat held by two roots opens from the root the snapshot lists first**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat held by two roots opens from the root the snapshot lists first | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a retained chat is never active, even when its head was left as working**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained chat is never active, even when its head was left as working | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: the newest four opened chats are kept over all roots together, not four for each root**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the newest four opened chats are kept over all roots together, not four for each root | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a retained chat opened twice is read once, and the retained history keeps the newest four opened chats**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained chat opened twice is read once, and the retained history keeps the newest four opened chats | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: more sessions than maxSessions are all listed and none is evicted**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | more sessions than maxSessions are all listed and none is evicted | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat whose head records another chat id does not open, with rows or through salvage**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat whose head records another chat id does not open, with rows or through salvage | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a chat whose head cannot be read does not open, and one warning names it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat whose head cannot be read does not open, and one warning names it | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: showing, paging and expanding a long retained chat reads only the rows asked for**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | showing, paging and expanding a long retained chat reads only the rows asked for | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: showing, paging and expanding a long retained chat opened by salvage reads only the rows asked for**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | showing, paging and expanding a long retained chat opened by salvage reads only the rows asked for | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a long retained chat read from its previous rows copy is read by segment**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a long retained chat read from its previous rows copy is read by segment | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a long retained chat read from its previous rows copy, which its head committed over a newer current one, is read by segment**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a long retained chat read from its previous rows copy, which its head committed over a newer current one, is read by segment | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a long retained chat is shown lazily: opening reads no more than the file store needs, and older rows are read when asked for**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a long retained chat is shown lazily: opening reads no more than the file store needs, and older rows are read when asked for | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` | 0 | 61 | 4.6 s |  |

## t5

Run at 2026-12-31T13:21:04.486Z on commit `8be99fca5`. Tests check: **passed**. 7 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a retained chat is read-only with the retained notice and no lock, with chatLocks**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained chat is read-only with the retained notice and no lock, with chatLocks | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a retained chat is read-only with the retained notice and no lock, without chatLocks**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained chat is read-only with the retained notice and no lock, without chatLocks | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: every changing message is refused in a retained chat, including a chat with a native session, and nothing changes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | every changing message is refused in a retained chat, including a chat with a native session, and nothing changes | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: no viewer timer runs for a retained chat, so it is not re-rendered or made writable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | no viewer timer runs for a retained chat, so it is not re-rendered or made writable | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a chat that is not retained, and a chat after a retained one, keep their ordinary behaviour**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a chat that is not retained, and a chat after a retained one, keep their ordinary behaviour | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a retained chat stays read-only when its copy is damaged and the window reloads**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained chat stays read-only when its copy is damaged and the window reloads | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts: a second window shows a held chat read-only and every changing message is refused with both files unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a second window shows a held chat read-only and every changing message is refused with both files unchanged | `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-lock-panel.test.ts` | 0 | 11 | 1.8 s |  |
| `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` | 0 | 18 | 3 s |  |

## t6

Run at 2026-12-31T13:14:40.761Z on commit `8be99fca5`. Tests check: **passed**. 12 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a retained row of an unsupported kind becomes a labelled marker in its place and supported rows are unchanged**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained row of an unsupported kind becomes a labelled marker in its place and supported rows are unchanged | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts: a retained row of an unsupported kind shows as a labelled marker and the chat still opens**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained row of an unsupported kind shows as a labelled marker and the chat still opens | `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a row whose role is not a string becomes a marker instead of throwing**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a row whose role is not a string becomes a marker instead of throwing | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a selection-outcome row whose choices are not all strings becomes a marker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a selection-outcome row whose choices are not all strings becomes a marker | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a user row with malformed attachments becomes a marker and one with well-formed attachments is shown as it is**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a user row with malformed attachments becomes a marker and one with well-formed attachments is shown as it is | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a row with a field the display cannot convert becomes a marker, and every row that passes is drawn in full**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a row with a field the display cannot convert becomes a marker, and every row that passes is drawn in full | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | a tool result with an empty (null) command expands as it is, with no note | `vscode-plugin/src/chat/__tests__/row-expand.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a segmented chat checks the rows its slice hands out, not only the rows read by index**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a segmented chat checks the rows its slice hands out, not only the rows read by index | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a long retained chat with badly formed rows opens and shows each as a marker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a long retained chat with badly formed rows opens and shows each as a marker | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a long retained chat with badly formed rows, opened by salvage, opens and shows each as a marker**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a long retained chat with badly formed rows, opened by salvage, opens and shows each as a marker | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/session-index.test.ts: a line that is not a row object indexes as nothing and the rows around it index as before**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a line that is not a row object indexes as nothing and the rows around it index as before | `vscode-plugin/src/chat/__tests__/session-index.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/session-index.test.ts: index answers equal a scan of the array**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | index answers equal a scan of the array | `vscode-plugin/src/chat/__tests__/session-index.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel-retained.test.ts` | 0 | 18 | 3 s |  |
| `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` | 0 | 61 | 4.6 s |  |
| `vscode-plugin/src/chat/__tests__/row-expand.test.ts` | 0 | 4 | 0.9 s |  |
| `vscode-plugin/src/chat/__tests__/session-index.test.ts` | 0 | 2 | 0.2 s |  |

## t7

Run at 2026-12-31T13:22:13.080Z on commit `8be99fca5`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a merged chain with an empty generation store lists, opens and counts the retained sessions in the history feed**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a merged chain with an empty generation store lists, opens and counts the retained sessions in the history feed | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a retained chat never opens in place of a generation chat of the same id, even when the generation one cannot be read**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained chat never opens in place of a generation chat of the same id, even when the generation one cannot be read | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: isRetainedChat is true only when the retained store has the head and no generation store does**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | isRetainedChat is true only when the retained store has the head and no generation store does | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: the retained-history module only reads through the migration IO module and imports no publication or maintenance module**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the retained-history module only reads through the migration IO module and imports no publication or maintenance module | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: building and reading the retained stores leaves queue rows and every file byte-identical**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | building and reading the retained stores leaves queue rows and every file byte-identical | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**integration: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: a retained chat carrying Q&A state is still read through the checks, with one root or two and as the app composes it**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a retained chat carrying Q&A state is still read through the checks, with one root or two and as the app composes it | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**unit: vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts: the retained store holds no Q&A authority, so a retained chat never wins over a generation chat of the same id**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the retained store holds no Q&A authority, so a retained chat never wins over a generation chat of the same id | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |
| pass | isRetainedChat is true only when the retained store has the head and no generation store does | `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-retained-history.test.ts` | 0 | 61 | 4.6 s |  |

## t8

Run at 2026-12-31T13:23:24.199Z on commit `8be99fca5`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 4 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: Real generation: all 17 retained chats open, 249,516 rows, no placeholders, append refused and no generation file changed**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/show-migrated-chat-sessions-vs-code-E202612231f086424/S001/SMOKE.md, 'Run after every declared field was checked', 2026-12-31 on the source committed as f3b6e4458: 17 listed and opened, 249,516 rows, 0 placeholders, append refused with WriteRefusedError, 340 generation files identical, queue counts unchanged. The panel-host run was not repeated.

**smoke: Window: the dropdown lists the earlier chats**

Reported by the builder, not run by the gate: **pass**. Evidence: Checked by the user on an earlier build, not on this one. SMOKE.md: on the build with 766d99ab4, 'confirmed, all three window checks pass.'; on the later build with a772ad204 and 07001d1aa, the 17 earlier chats were in the checks the user confirmed with 'all three checks pass.'

**smoke: Window: each opens read-only with the notice**

Reported by the builder, not run by the gate: **pass**. Evidence: Checked by the user on an earlier build, not on this one. SMOKE.md: 2026-12-29, on the build with a772ad204 and 07001d1aa, asked to check that each of the 17 earlier chats opens read-only with the notice: 'all three checks pass.'

**smoke: Window: sending is refused**

Reported by the builder, not run by the gate: **pass**. Evidence: Checked by the user on earlier builds, not on this one. SMOKE.md: on the build with 766d99ab4 sending in an earlier chat was one of the checks confirmed; on 5c67f9c65 the user ticked that sending a message in a locked chat is refused. The 2026-12-31 scripted run shows append refused.
