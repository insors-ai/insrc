# s4 / t10 live check: convert an already-registered repository from VS Code

Date: 2026-12-29. Daemon `aedf90388` (pid 489987), VS Code extension rebuilt from `aedf90388` and reinstalled.

1. Fixture `/home/subho/work/tmp/insrc-t10-older`: `git archive 66758e6e9~1 .insrc/artifacts docs`
   (this repository's 1,432 records before its own conversion), with a committed `.gitignore`.
2. Registered through the daemon (`repo.add`), so no VS Code offer was shown:
   `{"conversion":{"schema":"older","conversion":"offered","changes":3548}}`; `git status --porcelain` empty.
3. The daemon build's refusal for the unregistered-format repository (`repoSchemaRefusal`):
   "convert it first: in VS Code run 'insrc: Convert workflow records', in JetBrains use Tools > Convert insrc
   Workflow Records, or in the insrc TUI add the repository again from the Repos pane".
   (This session's older MCP server process still printed the old wording until reconnected.)
4. The user opened the folder in VS Code, ran **insrc: Convert workflow records**, was asked to convert
   (3548 changes), clicked **Convert**, saw progress, and reported "convert done".
5. Result: `.insrc/schema.json` `{"version": 2, "convertedAt": "2026-12-29T07:00:55.206Z"}`, no
   `.insrc/convert-progress.json`, and `repoSchemaRefusal` now returns none (the repository is admitted).
6. The repository was then unregistered and deleted.
