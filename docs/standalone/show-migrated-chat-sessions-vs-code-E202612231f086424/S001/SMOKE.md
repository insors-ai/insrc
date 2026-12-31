# Smoke record — Story s1 (show migrated chat sessions in the VS Code history dropdown)

Recorded 2026-12-28 by the builder. The window checks were made by the user in their own VS Code
window (installed extension 0.5.24 with the retained-history build); the scripted checks were run
by the builder against the real generation `~/.insrc/chat-generations/e49cade17d555e50/abefad75-…`.

## Reported by the user, in the chat

- Asked to confirm three window checks (dropdown lists the 17 earlier chats; each opens read-only
  with the retained notice; sending in one is refused), the user answered: "confirmed on all".
- Before that, after the freeze investigation: "chat's are opening up fine now".

## Scripted, real generation (builder)

- 17 sessions listed and opened, 249,516 rows; 0 placeholder rows among all 249,516 rows (every row of every chat read through the lazy view in one 8-second run, after revision 4's fixes; an earlier run checked only the newest 200 rows of each chat).
- Every custody copy is now verified before the history is handed out (about 0.4 s for the real generation).
- Appending to a retained session is refused with `WriteRefusedError`.
- Every generation file identical before and after the run, and `qa_import_items` and `messages`
  row counts unchanged (321 files on the first run, 322 on the second; the live extension window
  writes into the generation between the runs, and each run compares only against its own start).

## Showing a chat, timed through the panel (corrected again)

Earlier versions of this record gave about 1.0 s for the largest chat. That timed only loading the
chat (`get()`), not showing it. Showing it also built a second index by reading every row, and each
read re-parsed its segment: the 74,469-row chat took about 71 s and the 66,798-row chat about 70 s.
The window checks above were made with a build that had this fault.

After the fix (`c80ed78ef`), the panel host was driven over the 17 real chats with a stand-in for the
window (script, plain Node, not inside VS Code): open the chat, load two older pages, expand one row.

- First open: 8 to 858 ms; the 74,469-row chat 801 ms, the 66,798-row chat 858 ms.
- Opening the same chat again: 7 to 11 ms.
- An older page: at most 3 ms. Expanding a row: at most 3 ms.
- All 17 opened read-only, no warnings, every generation file identical, row counts unchanged.

## Window check after the speed fix

After reloading the window on the build with `c80ed78ef`, and being asked to open one of the longest
earlier chats, the user reported: "it opened in a couple of seconds, but the chat is locked". After
being told that these chats open read-only by design, and offered a separate piece of work to make
them continuable, the user answered: "no, that's fine. leave it at this."

The later fix for badly formed rows (`a2ffda8c4`) changes the shared transcript index. It is
installed but has not been tried in a window. The scripted checks above were rerun after it: 17
opened, 249,516 rows, 0 placeholders, first open at most 893 ms through the panel host, generation
files and queue counts unchanged.

## Run on the revision 5 build

After `bbfbac7e6` (a backup copy is read by segment) and `a6bd92887` (the attachment lookup passes
over an empty entry), the extension was rebuilt and installed, and the scripted check of the real
generation was rerun: 17 retained chats listed and opened, 249,516 rows, 0 placeholders, append
refused with `WriteRefusedError`, 322 generation files identical and queue counts unchanged.

This build has not been tried in a window. The window checks above were made on earlier builds.

## Run after the backup-copy and warning fixes

After `766d99ab4` (a backup copy is read from after its first line; a chat with an unusable head is
warned about once), the extension was rebuilt and installed and the scripted checks rerun: 17 listed
and opened, 249,516 rows, 0 placeholders, append refused with `WriteRefusedError`, 322 generation
files identical, queue counts unchanged, no warnings through the panel host.

## Window check on the final build

After reloading the window on the build with `766d99ab4` and being asked to check that the history
dropdown lists the earlier chats, that a long one opens read-only with the notice and that sending
is refused, the user reported: "confirmed, all three window checks pass."

On the same build, asked to open each of the 17 earlier chats from the history dropdown and check
that each opens read-only with the notice, the user reported: "all 17 open read-only with the
notice".

## Run after the Q&A read-route fix

Build with a772ad204 and 07001d1aa (the second shows the upgrade status only in locked chats),
packaged and installed as 0.5.24. The same scripted run on the real generation: 17 listed and
opened, 249,516 rows, 0 placeholders, append refused with WriteRefusedError, 328 generation files
identical, queue counts unchanged. Through the panel host: 17 chats, files identical, queue counts
unchanged, 0 warnings. None of the 17 retained heads carries Q&A state, so the fixed route did not
affect them. The window checks have not yet been repeated on this build.

On 2026-12-29, after reloading the window on that build and being asked to check that each of the
17 earlier chats opens read-only with the notice, that the status panel shows in locked chats and
not in a chat that can be typed in, and that text in an earlier chat can be selected and copied,
the user reported: "all three checks pass."

## Sending in a locked chat, on a later build

On 2026-12-29, on extension 0.5.24 with `5c67f9c65`, asked which of a list of window checks they had
seen pass, leaving out any they had not tried, the user ticked among them that sending a message in a
locked chat is refused.

## Run after the listing and cache fixes

2026-12-30, on the source at `96d5d299a`. The same scripted run on the real generation, without the
panel host: 17 listed and opened, 249,516 rows, 0 placeholders, append refused with
WriteRefusedError, 340 generation files identical before and after, queue counts unchanged. The
window checks were not repeated on this build.

## Run after the left-out chat warning

2026-12-30, on the source at `5032ef7b6`. The same scripted run on the real generation, without the panel
host: 17 listed and opened, 249,516 rows, 0 placeholders, 0 warnings, append refused with
WriteRefusedError, 340 generation files identical before and after, queue counts unchanged. The
window checks were not repeated on this build.

## Run after the store's other readers were closed

2026-12-30, on the source at `472b71dd4`. The same scripted run on the real generation, without the panel
host: 17 listed and opened, 17 with messages, 249,516 rows, 0 placeholders, 0 warnings, append
refused with WriteRefusedError, 340 generation files identical before and after, queue counts
unchanged. The window checks were not repeated on this build.

## Run after retained chats were made unchangeable in memory

2026-12-30, on the source at `6a85c35d8`, on the real generation.

- Store run: 17 listed and opened, 17 with messages, 249,516 rows, 0 placeholders, append refused
  with WriteRefusedError, 340 generation files identical before and after, queue counts unchanged.
- Through the panel host: all 17 shown read-only with the retained notice, older pages and row
  expansion answered, 0 warnings, generation files identical and queue counts unchanged.
- Handover reader over all 17 transcripts: 17 read, 0 failures, 0 warnings.
- Open time of the largest chat (74,469 rows) through the panel host: 1,008 to 1,084 ms in five runs,
  and 1,021 to 1,056 ms in five runs without this change. This is over the design's "under 1 s",
  which was measured at 801 ms earlier; the cause of the difference was not looked into.

The window checks were not repeated on this build.

## Open time against earlier builds

2026-12-30, the largest chat (74,469 rows) through the panel host, on the same data, to see whether
the longer open time came from a code change.

| Build | Recorded when built | Measured 2026-12-30 |
| :--- | :--- | :--- |
| `a2ffda8c4` | at most 893 ms | 1,037 to 1,070 ms (five runs) |
| `766d99ab4` | not recorded | 1,042 to 1,058 ms (six runs, alternating with `6a85c35d8`) |
| `6a85c35d8` | | 1,032 to 1,050 ms (the same six alternations) |

The older builds measure the same as the current one, so the difference from the recorded figures is
not from a code change. What changed on the machine or its setup was not determined. LLD revision 6,
approved the same day, sets the limit at under 2 seconds.

## Run after the row checks were tightened

2026-12-31, on the merged source (`5052ea8d8`) with the row, warning and listing fixes, on the real generation.

- Store run: 17 listed and opened, 17 with messages, 249,516 rows, 0 placeholders, append refused
  with WriteRefusedError, 340 generation files identical before and after, queue counts unchanged.
- The panel-host run, the handover reader run and the timing were not repeated, and neither were the
  window checks.

## Run after every declared field was checked

2026-12-31, on `7de3d452d` with the change that checks every declared field of a row and its
attachments and bounds how deep a row nests, on the real generation.

- Store run: 17 listed and opened, 17 with messages, 249,516 rows, 0 placeholders, append refused
  with WriteRefusedError, 340 generation files identical before and after, queue counts unchanged.
- The panel-host run, the handover reader run and the timing were not repeated, and neither were the
  window checks.
