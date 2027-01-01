# Smoke check — Story a21e8a34a23a2fbc/s1, task t11

Run by the user by hand in VS Code on 2026-01-01, with the extension built from this Story's commits
(package `insrc-vscode` 0.5.24, installed over the earlier copy, window reloaded). It is a report from the
user, not something the build gate ran, and no log was kept.

| Step | Result |
| :--- | :--- |
| Open a large existing session | fine |
| Scroll to the start | fine |
| Expand a saved diff ("show all") | worked, but the expansion was not themed and could not be closed |
| Expand a saved command ("show all") | same as the diff |
| Open a diff over 16 MB in the diff view | fine |
| Run a turn | fine |

Findings from this run, fixed in the same task:

- the expansion was drawn plain; it is now drawn by the chat's own renderer (`0f344da42`);
- it had no way to close; the row's own button now toggles it (`b3843f89d`, after the user found a separate
  close button hard to see);
- "show all" and "open diff" are icon-only buttons (`0f344da42`).

After those commits the user tried the build again and reported: "works".

Not checked by hand: the generated 300 MB and 900 MB histories (covered by `heap-bounded.test.ts`), and a
patch over 64 MB (described by its counts).
