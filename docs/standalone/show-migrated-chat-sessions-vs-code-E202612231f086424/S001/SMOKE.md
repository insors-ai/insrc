# Smoke record — Story s1 (show migrated chat sessions in the VS Code history dropdown)

Recorded 2026-12-28 by the builder. The window checks were made by the user in their own VS Code
window (installed extension 0.5.24 with the retained-history build); the scripted checks were run
by the builder against the real generation `~/.insrc/chat-generations/e49cade17d555e50/abefad75-…`.

## Reported by the user, in the chat

- Asked to confirm three window checks (dropdown lists the 17 earlier chats; each opens read-only
  with the retained notice; sending in one is refused), the user answered: "confirmed on all".
- Before that, after the freeze investigation: "chat's are opening up fine now".

## Scripted, real generation (builder)

- 17 sessions listed and opened, 249,516 rows; 0 placeholder rows among the newest 200 rows of each chat (the panel reads a chat in windows like this; reading all 250k rows one by one through the lazy view takes about 1 ms a row, so the script does not).
- Every custody copy is now verified before the history is handed out (about 0.4 s for the real generation).
- Appending to a retained session is refused with `WriteRefusedError`.
- Every generation file identical before and after the run, and `qa_import_items` and `messages`
  row counts unchanged (321 files on the first run, 322 on the second; the live extension window
  writes into the generation between the runs, and each run compares only against its own start).

## Open time of the largest chats (corrected)

An earlier version of this record said the first open of the largest retained chats took 14-37 s and
blamed the shared session file store. That was wrong: the retained wrapper copied every row up front,
which forced the whole file to be read. With rows checked lazily as they are read, on the real
generation (scripted, `get()` per chat): the largest chat opens in about 1.0 s (was 36 s), all 17
together take about 3 s (was about 2 minutes), and the process holds 419 MB (was 1.1 GB).
