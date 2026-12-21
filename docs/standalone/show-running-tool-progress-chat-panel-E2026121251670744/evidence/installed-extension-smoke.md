# Installed-extension smoke check (t8)

ISSUE-516707441b5dc636, Story s1, task t8. Date: 2026-12-12.

## Build installed

- Packaged with `npm run package` (`@vscode/vsce@3.2.1`) from `vscode-plugin/` at commit `24640761e` (t7), giving `insrc-vscode-0.5.24.vsix` (125 files, 2.95 MB).
- Installed with `code --install-extension vscode-plugin/insrc-vscode-0.5.24.vsix --force`; `code --list-extensions --show-versions` reports `insors.insrc-vscode@0.5.24`.
- The installed `~/.vscode/extensions/insors.insrc-vscode-0.5.24/out/extension.js` contains the t7 `toolProgress` code.
- The VS Code window was reloaded before the checks.

## Observations (reported by the user in chat)

| Provider | Check | Result |
|---|---|---|
| Claude | A long Bash command's tool row shows the running label, with its elapsed time advancing while the command runs | pass: "claude and codex rows tick" |
| Codex | A long command's tool row appears when the command starts, and its elapsed time advances while it runs | pass: "claude and codex rows tick" |
| Vibe | A turn that runs a tool keeps today's turn bar, unchanged | pass: "vibe unchanged" |

## Limitation recorded

Vibe streams no line while a tool runs: the tool's row arrives once, already completed (see `vibe-streaming-capture.md`). So a long Vibe command still shows no row until it ends; only the turn bar and its timer show the turn is working. The user chose to keep Vibe aside for now (2026-12-12); no further work is tracked under this issue.
