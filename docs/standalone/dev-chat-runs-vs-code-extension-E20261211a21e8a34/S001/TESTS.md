<!-- insrc:artifact TESTS-a21e8a34a23a2fbc-s1 -->

# Tests: a21e8a34a23a2fbc s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 99 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

## t1

Run at 2026-12-11T15:39:18.101Z on commit `97e9f1bd0`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: index answers equal a scan of the array**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | index answers equal a scan of the array | `vscode-plugin/src/chat/__tests__/session-index.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/session-index.test.ts` | 0 | 1 | 0.7 s |  |

## t2

Run at 2026-12-20T08:26:54.352Z on commit `482abcd4a`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: restore, load-older, Q&A history, attachment lookup and the pinned reply give the same results as with the full array**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | chat host: restore, load-older, attachment lookup and the pinned reply give the same results as a scan of the full array | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |
| pass | load-older for the active session answers one transcript-page whose rows end just before `before`; repeated requests walk back to index 0 | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |
| pass | chat host: latestAssistantPin joins one turnId group (fragments interleaved with tool rows), skips info rows, and reports lastRowIndex | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |
| pass | Q&A transcript references paginate and deduplicate without affecting legacy roles | `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` |
| pass | index answers equal a scan of the array | `vscode-plugin/src/chat/__tests__/session-index.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` | 0 | 316 | 11.4 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` | 0 | 3 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/session-index.test.ts` | 0 | 1 | 0.2 s |  |

## t3

Run at 2026-12-20T08:44:19.841Z on commit `a26cdd7e5`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: an existing history file opens unchanged and every row can be read back equal**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an existing history file opens unchanged and every row can be read back equal | `vscode-plugin/src/chat/__tests__/session-row-reader.test.ts` |
| pass | torn and damaged lines are handled as before | `vscode-plugin/src/chat/__tests__/session-row-reader.test.ts` |
| pass | no read builds the whole file as one string | `vscode-plugin/src/chat/__tests__/session-row-reader.test.ts` |
| pass | the file system seam reads a byte range and copies one without holding either file | `vscode-plugin/src/chat/__tests__/session-row-reader.test.ts` |
| pass | a replaced history keeps a backup and an interrupted replacement is restored from it, with the rows copied by bytes and never read as text | `vscode-plugin/src/chat/__tests__/session-row-reader.test.ts` |
| pass | committed-rows checks and line inspection read in chunks and agree with a scan of the text | `vscode-plugin/src/chat/__tests__/session-row-reader.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/session-row-reader.test.ts` | 0 | 6 | 1 s |  |

## t4

Run at 2026-12-20T08:59:37.948Z on commit `f799f00fe`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: an ordinary save appends only rows after the checkpoint without any earlier row in memory**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an ordinary save appends only rows after the checkpoint without any earlier row in memory | `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` |

**integration: a failed save keeps the checkpoint and the pending rows**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a failed save keeps the checkpoint and the pending rows | `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` |

**integration: a half-written last row is not counted and is cut before the next append**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a half-written last row is not counted and is cut before the next append | `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` |

**integration: rows appended by another store instance are neither lost nor duplicated**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | rows appended by another store instance are neither lost nor duplicated | `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` |
| pass | rows appended by another store instance are neither lost nor duplicated when it rewrote the file shorter | `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` |

**integration: a replay cut in an older segment yields the same file a full rewrite would**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a replay cut in an older segment yields the same file a full rewrite would | `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` |

**integration: a file rewritten by another writer is detected and re-indexed**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a file rewritten by another writer is detected and re-indexed | `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` |

**integration: an interrupted replay cut restores from the backup**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an interrupted replay cut restores from the backup | `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/session-checkpoint.test.ts` | 0 | 8 | 0.6 s |  |

## t5

Run at 2026-12-20T09:07:25.982Z on commit `eb2aedb50`. Tests check: **passed**. 28 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: a session with Q&A state keeps its protections when rows are read in chunks**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a session with Q&A state keeps its protections when rows are read in chunks | `vscode-plugin/src/chat/__tests__/qa-session-chunked.test.ts` |
| pass | generic stale and forged session saves cannot replace canonical Q&A | `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` |
| pass | Q&A retention repair replay and metadata writes preserve state and durability | `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` |
| pass | uncommitted rows cannot mask damaged committed Q&A transcript prefixes or trigger repair | `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` |
| pass | durable Q&A transitions match S001 memory behavior across historical decisions | `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` |
| pass | file-backed drafts and terminal mutations enforce current ownership revision and immutable outcomes | `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` |
| pass | independent response budget and committed-row integrity hold at the file boundary | `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` |
| pass | Q&A acknowledgement follows durable publication and directory synchronization | `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` |
| pass | publication-stage failures distinguish definite refusal from uncertainty | `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` |
| pass | native session publication requires real synchronization and existing lock identity | `vscode-plugin/src/chat/__tests__/qa-session-files.integration.test.ts` |
| pass | native crash boundaries preserve a complete Q&A revision and inseparable terminal intent | `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` |
| pass | independent file writers reject stale views and recover after proven owner exit | `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` |
| pass | postpublication uncertainty cannot acknowledge or silently reapply a changed mutation | `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` |
| pass | Q&A transcript references paginate and deduplicate without affecting legacy roles | `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` |
| pass | canonical terminal history and unsupported reference fallback remain nonactionable | `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` |
| pass | valid maximum Unicode identities retain one bounded Q&A presentation key | `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` |
| pass | persisted Q&A validation preserves exact shared semantics and component bounds | `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` |
| pass | legacy absent and unsupported corrupt future Q&A states remain distinct and immutable | `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` |
| pass | record validation reuse preserves current contents descriptors copies scope and reader separation | `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` |
| pass | normal chat restoration binds saved Q&A drafts under a fresh owned view | `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` |
| pass | restored outcomes stay fixed and follow-up corrections enter the ordinary message path | `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` |
| pass | storage-only integration cannot enable authoring provider delivery or permissions | `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` |
| pass | all session wrappers forward or refuse Q&A capability without generic-save fallback | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |
| pass | Q&A physical ownership remains pinned across unsafe roots stale copies and merged histories | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |
| pass | native completed retention preserves unsupported live and unreadable Q&A homes | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |
| pass | retention cannot resolve conflicting Q&A authority in any physical root pair | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |
| pass | root retargeting cannot hide acknowledged Q&A or redirect publication cleanup | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |
| pass | repeated native inspections re-read bytes ownership and physical rows without exposing inspection objects | `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/qa-session-chunked.test.ts` | 0 | 1 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-files.integration.test.ts` | 0 | 1 | 0.8 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-files.test.ts` | 0 | 2 | 0.3 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-guards.test.ts` | 0 | 2 | 0.6 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-history.test.ts` | 0 | 3 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-recovery.test.ts` | 0 | 3 | 20.2 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-restoration.test.ts` | 0 | 3 | 1.3 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-routing.test.ts` | 0 | 6 | 0.8 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-state.test.ts` | 0 | 3 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/qa-session-store.test.ts` | 0 | 4 | 0.7 s |  |

## t6

Run at 2026-12-20T09:29:32.573Z on commit `39f412233`. Tests check: **passed**. 20 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: merging the project and fallback stores gives the same rows as today's array merge**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | merging the project and fallback stores gives the same rows as today's array merge | `vscode-plugin/src/chat/__tests__/session-merge.test.ts` |
| pass | the rows one history file lacks equal the rows an array merge finds, with repeats and key order | `vscode-plugin/src/chat/__tests__/session-merge.test.ts` |
| pass | an interrupted replay cut leaves the committed rows to be merged, not the replacement that never committed | `vscode-plugin/src/chat/__tests__/session-merge.test.ts` |
| pass | a long divergent history merges to the same rows as the array merge | `vscode-plugin/src/chat/__tests__/session-merge.test.ts` |
| pass | a cross-writer retry of a row is merged once and a repeated row keeps its multiplicity, in real files | `vscode-plugin/src/chat/__tests__/session-merge.test.ts` |
| pass | a copy a store handed out and changed since it was read is merged as the copy, as the array merge does | `vscode-plugin/src/chat/__tests__/session-merge.test.ts` |
| pass | createVerifiedStore: writes go to the local root while git verification holds, else to the private fallback | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore over REAL file stores: continuation keeps every row; local root byte-identical when unsafe | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: an unsafe append handoff UNIONS divergent rows from both stores — no source-only row is lost | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: rows with the same fields in a different property order are ONE row (stable key) | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: appending a row identical to an existing one persists TWO rows (multiplicity); a cross-writer retry of the same row is still deduped at the disk level | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: save() preserves row multiplicity in the supplied object (identical chunks stay two rows) and merges destination-surplus rows into it once | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: a promoted read preserves multiplicity in a fallback copy even when the local copy is absent | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore over file stores (fake fs): incremental saves with a RETAINED dual copy re-read neither rows file | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: a damaged destination (rows lost, head kept) is re-seeded from the intact fallback instead of silently dropping an append | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: recovery seed transfers the AUTHORITATIVE copy checkpoint (newer generation/offset on equal markers), not the destination stale one | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: recovery seed persists an advanced checkpoint even when transcript and replayFrom are identical | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: a replay cut during the INITIAL fallback handoff does not resurrect discarded rows (seed honors the cut, read honors the persisted replayFrom) | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore: a FAILED union seed followed by a successful fallback append does NOT promote (incomplete copy must not hide local-only rows) | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |
| pass | createVerifiedStore + file store: an explicit replay cut (save with replaceFrom) replaces the discarded segment without resurrecting it, keeping the concurrent suffix | `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/merged-session-store.test.ts` | 0 | 90 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/session-merge.test.ts` | 0 | 7 | 1.8 s |  |

## t7

Run at 2026-12-21T11:56:39.048Z on commit `e5ec42b5b`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: a buffer is sealed at 100 rows and at 50 MB, a row is never split, and the current buffer is never dropped**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a buffer is sealed at 100 rows and at 50 MB, a row is never split, and the current buffer is never dropped | `vscode-plugin/src/chat/__tests__/transcript-segments.test.ts` |

**unit: at most four older segments are held**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | at most four older segments are held | `vscode-plugin/src/chat/__tests__/transcript-segments.test.ts` |

**unit: the diff-version index shows the latest version even when it is in an unloaded segment**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the diff-version index shows the latest version even when it is in an unloaded segment | `vscode-plugin/src/chat/__tests__/transcript-segments.test.ts` |

**unit: a buffer with unsaved rows is never sealed, and after failed saves at most four older segments are held and an off-screen chat keeps only its current buffer**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a buffer with unsaved rows is never sealed, and after failed saves at most four older segments are held and an off-screen chat keeps only its current buffer | `vscode-plugin/src/chat/__tests__/transcript-segments.test.ts` |
| pass | a short chat whose saves fail holds no more than one buffer, on screen and off | `vscode-plugin/src/chat/__tests__/save-blocked-panel.test.ts` |

**integration: a failed save blocks the chat, holds the next reply event and refuses a new message, and a later successful save resumes with every row once**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a failed save blocks the chat, holds the next reply event and refuses a new message, and a later successful save resumes with every row once | `vscode-plugin/src/chat/__tests__/save-blocked-panel.test.ts` |
| pass | Stop while the chat is paused ends the turn and takes in no more of its output | `vscode-plugin/src/chat/__tests__/save-blocked-panel.test.ts` |
| pass | a turn read in the background stops while a save fails, and goes on with every row once after it succeeds | `vscode-plugin/src/chat/__tests__/save-blocked-panel.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/save-blocked-panel.test.ts` | 0 | 4 | 1.2 s |  |
| `vscode-plugin/src/chat/__tests__/transcript-segments.test.ts` | 0 | 7 | 0.9 s |  |

## t8

Run at 2026-12-21T14:01:17.260Z on commit `d935349bd`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: opening a second expansion removes the first**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | opening a second expansion removes the first | `vscode-plugin/src/chat/__tests__/row-expand.test.ts` |

**integration: expanded command output over 16 MB is cut with a note**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | expanded command output over 16 MB is cut with a note | `vscode-plugin/src/chat/__tests__/row-expand.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/row-expand.test.ts` | 0 | 3 | 1.1 s |  |

## t9

Run at 2027-01-01T15:58:19.783Z on commit `71cc212e6`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: diff previews follow the 8 changed lines or 128 KB limit**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | diff previews follow the 8 changed lines or 128 KB limit | `vscode-plugin/src/chat/__tests__/row-preview.test.ts` |
| pass | a saved row is reduced in memory only, an unsaved row is not, and every preview expands to the whole saved row | `vscode-plugin/src/chat/__tests__/row-preview.test.ts` |
| pass | a short chat draws a saved diff section whole while its newer version is unsaved, and as a preview once that is saved | `vscode-plugin/src/chat/__tests__/row-preview.test.ts` |
| pass | saving a chat whose saved rows are held as previews never changes the history file before the new rows | `vscode-plugin/src/chat/__tests__/row-preview.test.ts` |
| pass | a short chat shows its saved diff and command as previews and expands each to the whole row | `vscode-plugin/src/chat/__tests__/row-expand.test.ts` |

**unit: command previews follow the 128 character command and 3 line 384 character output limits**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | command previews follow the 128 character command and 3 line 384 character output limits | `vscode-plugin/src/chat/__tests__/row-preview.test.ts` |
| pass | a previewed diff or command row carries a control that asks for the whole row by its place, and a whole row carries none | `vscode-plugin/src/chat/__tests__/render-registry.test.ts` |
| pass | a previewed command result that pairs with its tool row still carries the show-all control | `vscode-plugin/src/chat/__tests__/render-registry.test.ts` |
| pass | a saved command longer than 1 MB expands whole, and is cut only when the answer would pass the limit | `vscode-plugin/src/chat/__tests__/row-expand.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/render-registry.test.ts` | 0 | 93 | 0.3 s |  |
| `vscode-plugin/src/chat/__tests__/row-expand.test.ts` | 0 | 6 | 1.2 s |  |
| `vscode-plugin/src/chat/__tests__/row-preview.test.ts` | 0 | 5 | 0.6 s |  |

## t10

Run at 2027-01-01T16:46:22.101Z on commit `6261c29a5`. Tests check: **passed**. 10 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: a diff of a file with a patch over 16 MB opens the diff view**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a diff of a file with a patch over 16 MB opens the diff view | `vscode-plugin/src/chat/__tests__/row-expand.test.ts` |
| pass | a diff row of a file with a patch over 16 MB carries an open-diff control that asks for the diff view, not for the row | `vscode-plugin/src/chat/__tests__/render-registry.test.ts` |
| pass | the open-diff control is on a replayed diff without a preview (only its counts are kept), on a live one, and on a live one after it is redrawn | `vscode-plugin/src/chat/__tests__/render-registry.test.ts` |
| pass | a short diff restored from the history gets the open-diff control when a later version of it grows over 16 MB | `vscode-plugin/src/chat/__tests__/render-registry.test.ts` |
| pass | a diff of a file with a patch over 16 MB keeps only its first lines in the chat and has no control that shows more of them inline | `vscode-plugin/src/chat/__tests__/render-registry.test.ts` |
| pass | git-baseline (real git): both ids recorded on a changed file can be read from git after the turn | `vscode-plugin/src/chat/__tests__/git-baseline.integration.test.ts` |
| pass | git-baseline (real git): a file whose patch passes what one call of git may print stands as its counts and ids, and the other files still show their sections | `vscode-plugin/src/chat/__tests__/git-baseline.integration.test.ts` |
| pass | git-baseline: when one call of git cannot hold the patch, it is read file by file, and a file whose own patch is too large stands as its counts, its two ids and a size of at least the limit | `vscode-plugin/src/chat/__tests__/git-baseline.test.ts` |
| pass | git-baseline: small files after large ones still give their sections when the large patches used up the limit | `vscode-plugin/src/chat/__tests__/git-baseline.test.ts` |
| pass | parsePatch: a file's sections carry its two git ids and its patch size; a new file has no old id and a deleted one no new id | `vscode-plugin/src/chat/__tests__/diff-sections.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/diff-sections.test.ts` | 0 | 9 | 0.4 s |  |
| `vscode-plugin/src/chat/__tests__/git-baseline.integration.test.ts` | 0 | 3 | 0.5 s |  |
| `vscode-plugin/src/chat/__tests__/git-baseline.test.ts` | 0 | 6 | 0.4 s |  |
| `vscode-plugin/src/chat/__tests__/render-registry.test.ts` | 0 | 97 | 0.3 s |  |
| `vscode-plugin/src/chat/__tests__/row-expand.test.ts` | 0 | 7 | 2.3 s |  |

## t11

Run at 2027-01-01T18:26:45.434Z on commit `fc2d6e5b3`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: heap stays bounded while loading and scrolling a generated 300 MB history**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | heap stays bounded while loading and scrolling a generated 300 MB history | `vscode-plugin/src/chat/__tests__/heap-bounded.test.ts` |
| pass | and it stays as bounded for a history three times as large | `vscode-plugin/src/chat/__tests__/heap-bounded.test.ts` |

**smoke: open a large existing session, scroll to the start, expand a diff and a command, run a turn**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/standalone/dev-chat-runs-vs-code-extension-E20261211a21e8a34/S001/SMOKE.md (manual check by the user, 2027-01-01; no log)

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/heap-bounded.test.ts` | 0 | 2 | 6.4 s |  |
