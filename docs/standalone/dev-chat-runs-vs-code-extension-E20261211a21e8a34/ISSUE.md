<!-- insrc:artifact ISSUE-a21e8a34a23a2fbc -->

# Dev chat runs the VS Code extension host out of memory: the whole history is held in memory, with no limit

## Reproduction

Observed on 2026-12-11 at 17:03 with extension version 0.5.24: the extension host stopped with 'JavaScript heap out of memory' and was restarted by VS Code.

To trigger it:
1. Start a dev chat turn in a repository.
2. During that turn, make the working tree differ from the turn's starting point by tens of megabytes, for example by merging a branch that adds many large generated HTML pages.
3. Let the turn keep using tools. The changed sections are recomputed repeatedly.

Observed: the crash dump held about 30 near-identical copies of one git diff of about 48 million characters each (about 2.9 GB of a heap of about 3.4 GB).

Expected: memory used by the chat stays bounded however long the session is and however large a turn's changes or command output are, and the complete history stays available.

Separately, long sessions grow without limit: session history files of 88 MB and 265 MB were measured on this machine, almost all of it diff and command-output rows, and opening a session reads the whole file into memory.

## Root cause

1. The extension host holds every row of a session in memory. The file store builds a session with the complete array of rows, keeps it cached by session id, and removes it from that cache for consistency or session-count reasons, never because of its size. A row has no size limit (the largest row measured is 2.7 MB). The earlier paging work limits only what is sent to and drawn by the view.

2. Diff rows keep text cut out of the whole git patch. The patch for the turn is split into lines, and the kept lines are stored in transcript rows. In the JavaScript engine such a line can keep the whole patch string alive; this was reproduced in plain Node. Each recomputation that changes a section therefore appears to keep another full patch in memory. That link to the crash is inferred from the code and the reproduction; the references in the crash dump itself were not traced.

## Fix intent

History is handled in blocks of a fixed size.

- The on-disk chat history keeps storing everything, unchanged in content. A reduced block is never written back over the full rows.
- When a block moves into history, what is held in memory and shown for it is reduced: for git diffs only the list of changed files; for commands and their output only the command.
- The details of a historical segment are read from disk only when the user expands that segment.
- Opening a session loads the reduced form of its history, not the full rows.
- Text kept in memory from a patch, including in the newest block, no longer keeps the whole patch alive.

Existing sessions keep working, and no history is lost when a session is saved, replayed or changed by another window.

The block size, what counts as a segment, and how the behaviour that relies on the complete row array (positions, diff updates, saving, replay, questions and answers) is preserved are decided in design.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/session-file-store.ts:332-336` — "return { ...fields, transcript: rows };"
- **[[c2]]** `code` `vscode-plugin/src/chat/session-file-store.ts:367-377`
- **[[c3]]** `code` `vscode-plugin/src/chat/diff-sections.ts:126-128` — "const lines = patch.split('\n');"
- **[[c4]]** `code` `vscode-plugin/src/chat/chat-panel.ts:735-755`
- **[[c5]]** `code` `vscode-plugin/src/chat/git-baseline.ts`
- **[[c6]]** `code` `vscode-plugin/src/chat/transcript-window.ts`
- **[[c7]]** `stakeholder` `user, 2026-12-11` — "the design should be compression when moving a block to history. for git diffs, only list the changed files. for commands/output only show the command when loading. the actual chat history should stor"
