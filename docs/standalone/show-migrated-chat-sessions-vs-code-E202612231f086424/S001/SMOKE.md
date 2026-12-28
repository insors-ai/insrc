# Smoke record — Story s1 (show migrated chat sessions in the VS Code history dropdown)

Recorded 2026-12-28 by the builder. The window checks were made by the user in their own VS Code
window (installed extension 0.5.24 with the retained-history build); the scripted checks were run
by the builder against the real generation `~/.insrc/chat-generations/e49cade17d555e50/abefad75-…`.

## Reported by the user, in the chat

- Asked to confirm three window checks (dropdown lists the 17 earlier chats; each opens read-only
  with the retained notice; sending in one is refused), the user answered: "confirmed on all".
- Before that, after the freeze investigation: "chat's are opening up fine now".

## Scripted, real generation (builder)

- 17 sessions listed and opened, 249,516 rows, 0 placeholder rows.
- Appending to a retained session is refused with `WriteRefusedError`.
- Every generation file identical before and after the run, and `qa_import_items` and `messages`
  row counts unchanged (321 files on the first run, 322 on the second; the live extension window
  writes into the generation between the runs, and each run compares only against its own start).

## Known limitation

The first open of the largest retained chats takes 14–37 s: the shared session file store parses
every row of a long history file to index it. Repeat opens are served from a small cache. The shared
reader is to be fixed in its own tracked Story.
