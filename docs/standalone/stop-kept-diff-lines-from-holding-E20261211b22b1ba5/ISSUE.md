<!-- insrc:artifact ISSUE-b22b1ba5a2d4c3d9 -->

# Stop kept diff lines from holding the whole git patch in memory

## Reproduction

Observed on 2026-12-11 at 17:03 with extension version 0.5.24: the VS Code extension host stopped with 'JavaScript heap out of memory'. The crash dump held about 30 near-identical copies of one git diff of about 48 million characters each, about 2.9 GB of a heap of about 3.4 GB.

To trigger it:
1. Start a dev chat turn in a repository.
2. During the turn, make the working folder differ from the turn's starting point by tens of megabytes, for example by merging a branch that adds many large generated files.
3. Let the turn keep using tools while files keep changing, so the diff is computed again and again.

Expected: after each check, the diff text can be freed and only the lines that are shown or saved stay in memory.
Observed: copies of the diff accumulate until the process runs out of memory.

## Root cause

The extension computes the diff of the turn as one string. The parser splits it into lines and keeps pieces of those lines, and file paths cut from its header lines, in the sections it returns (`vscode-plugin/src/chat/diff-sections.ts:126-240`). In the JavaScript engine a piece cut from a string can be only a reference into the original, so one kept line keeps the whole diff alive. The sections are held between checks by the edit governor (`vscode-plugin/src/chat/edit-governor.ts:195-196`) and are stored in chat history rows held in memory (`vscode-plugin/src/chat/chat-panel.ts:742-755`). So each check that adds or changes a row can retain another full copy of the diff.

That this retention is what filled the heap is an inference: the behaviour was reproduced in plain Node.js, and the crash dump shows the copies, but the references inside the dump were not traced.

## Fix intent

Every string the parser returns is an independent copy, so the diff text can be freed once a check finishes. What the sections and history rows contain does not change.

A test shows the difference: parsing many large diffs and keeping one line of each no longer grows the heap with the size of the diffs.

Not part of this defect: the memory used by long chat histories, the size of the history files, and the temporary memory one check needs while it runs. The history memory redesign is paused and recorded in `docs/plans/dev-chat-memory-framework.md`.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/diff-sections.ts:126-240`
- **[[c2]]** `code` `vscode-plugin/src/chat/edit-governor.ts:195-196`
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-panel.ts:742-755`
- **[[c4]]** `doc` `docs/plans/dev-chat-memory-framework.md`
