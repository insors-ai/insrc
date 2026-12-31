# Dev chat memory framework: discussion record (paused 2026-12-11)

Paused so the crash fix can go first. Nothing here is built. Pick up from "Where to
pick up" at the end.

## The two problems (they are different)

| | The crash | Long history |
|---|---|---|
| Cause | lines kept from a git patch keep the whole patch string alive | every row of a session is loaded into memory |
| Fix | copy each kept line and path | the memory redesign below |
| Size | small | large |
| Seen crashing | yes | no |

**The buffer redesign alone would not have prevented the crash.**

### Crash facts (2026-12-11 17:03, extension 0.5.24)

- Extension host died with "JavaScript heap out of memory"; heap about 3.4 GB.
- The core dump held about 30 near-identical copies of one git diff of about 48
  million characters each (about 2.9 GB).
- `origin/v2` was merged at 16:51 during a turn (hundreds of files, including about
  3.4 MB of generated HTML pages).
- Inferred, not traced in the dump: `parsePatch`
  (`vscode-plugin/src/chat/diff-sections.ts`) does `patch.split('\n')` and keeps
  slices; a slice can keep its parent string alive (reproduced in plain Node).
- The original crash file is `/var/crash/_usr_share_code_code.1000.crash`. It holds
  process memory and should not be shared as is.

**Crash fix done (2026-12-11):** filed as `ISSUE-b22b1ba5a2d4c3d9`, built and
approved (`BUILD-b22b1ba5a2d4c3d9-s1`), commit `b5daaef9f` on `v2`, not pushed. The
installed extension needs a rebuild and reinstall to get it. The earlier defect
`ISSUE-a21e8a34a23a2fbc` (approved) lists both problems together and now only the
long-history part is open under it.

## What the user asked for, in order

1. First direction: compress a block when it moves into history; for git diffs list
   only the changed files; for commands show only the command; the chat history on
   disk stores everything; details are fetched only when the user expands.
2. Rejected my details-file design (a second file beside the history): no
   duplication; reduce while loading.
3. "save shouldn't be changed AT ALL. only the read changes".
4. **The redesign spec** (replaces 1 where they differ):
   - each session: ring buffer of 5
   - buffer size: max 100 lines or 50 MB
   - all diffs/commands are lazy loaded
     - diffs: show the first 8 changed lines plus a diff summary
     - commands: command line cut to 128 chars, plus 2 lines of output
   - only one expansion at a time; loading another clears the previous one from
     memory and collapses its widget
   - one expansion buffer per session, not counted in the 50 MB (or large
     expansions would flush buffers), maximum 128 MB
   - diffs over 16 MB open in the VS Code diff view, not in the chat view
5. The current buffer is fixed and never overwritten; a segment is created only when
   the current buffer hits its limit. Saving is real-time and has nothing to do with
   buffers.
6. "save needs to be checkpoint based, not count based." (This replaces 3.)

## Assumptions I made and told the user (not explicitly confirmed)

- The 100 limit counts history rows (message, command, diff), not lines of text.
- The 5 buffers include the current one.
- "Over 16 MB" means a whole file's change, opened from git where the old version
  is still available.
- The 400-line per-section save limit stays; changing it is a separate fix.
- Every preview line is cut to 128 characters (not only the command line).

## Current design draft

`LLD-a21e8a34a23a2fbc-s1`,
`docs/standalone/dev-chat-runs-vs-code-extension-E20261211a21e8a34/S001/LLD.md`.
**Pending, not approved.** It replaced the details-file draft.

Shape: a transcript log with a current buffer, up to four older segments, a segment
index over the whole file, and a checkpoint `{ rows, bytes, lastRowHash }`; saving
appends rows after the checkpoint; a replay cut copies the file up to the cut row's
byte position and appends; previews are never written; expansion reads one row from
the same file; the file format is unchanged apart from additive fields.

Rejected: a full-length array of placeholders (memory still grows, keeps count-based
saving); the daemon owning chat history (far larger than the problem).

## Known gaps and problems in the draft

1. **Latest diff version.** A newer version of a section (`replaces`) can be in a
   different segment from the original. Loading only the older one would show an
   outdated change as current. The draft needs an index from section `sid` to its
   latest row. I offered to add it; the user has not answered.
2. The pinned-reply reader (`latestAssistantPin` in `chat-panel.ts`) and Q&A
   projections scan all rows. The draft lists a Q&A flag but no pin index.
3. The document title came out as the whole request text (cosmetic).
4. Whether an older build keeps the added head field when it saves is not verified.
5. Up to 128 MB in one expansion may freeze the chat view. I suggested opening
   large output in an editor tab; the user did not take it up.
6. Diagrams and the UX mock were generated but not viewed rendered.

## The VS Code diff view limits (explained to the user)

It needs the two whole files. History has only changed lines, so the design records
git object ids on new diff rows. Old rows have none. Snapshot objects are
unreferenced and git removes them after about two weeks by default; a private ref
would keep them at the cost of repository size. I recommended leaving it.

## How diffs are recorded today

One JSON row per changed section: `sid` (or `replaces`), `path`, line ranges,
added/removed counts, `lines` (at most 400, rest counted in `omitted`), `at`. At
most 20 new sections per check. The comparison is turn-start snapshot against the
working folder, so it includes anything that changes the folder, including merges.
Each change to a section saves the whole section again.

## Measurements

| Session | File | Diff rows | Notes |
|---|---|---|---|
| `mvawonp7-umpizq` (claude, home) | 265 MB | 160 MB, 32,085 rows | biggest row 2.7 MB, longest line 893 KB |
| `mwj7juyg-k4b6qg` (codex, home) | 182 MB | 97 MB, 22,167 rows | 46% newer versions; 92 MB distinct; 26 MB in lines over 2,000 chars; `.json` 32, `.html` 22, `.ts` 17, `.md` 14 MB |
| `mwk73nn2-b6790h` (claude, home) | 110 MB | 58 MB, 15,553 rows | |
| `mx4iwmx1-lwe7n3` (claude, this repo) | 88 MB | 44 MB, 6,931 rows | 2,031 newer versions, 267 cut at 400 lines |

The redesign limits memory only. It does not make these files smaller or slow their
growth; that would need a change to what is saved (for example one final version per
section per turn, and a line length cap). Not filed.

## Facts about saving today

- During a turn, rows are saved at most every 500 ms (`CURSOR_SAVE_MS`,
  `turn-lifecycle.ts`) and at turn end.
- `session-file-store.ts` decides by row count; it appends `transcript.slice(count)`
  and rewrites the whole file on a replay cut or a shortened array.
- The merged store (`session-store.ts`) merges the project and home copies from full
  arrays. This is the riskiest part of the redesign.

## Not done / offered and not taken up

- Marking generated `docs/epics/**/*.html` as `-diff` in `.gitattributes` as a
  stopgap.
- Limits on diff size, or leaving generated files out of diffs.

## Where to pick up

1. Confirm the assumptions above.
2. Add the latest-version index (gap 1) and the pin index (gap 2) to the draft.
3. Drop the crash fix from the draft's rollout, since it ships separately.
4. Review and approve `LLD-a21e8a34a23a2fbc-s1`, then plan, build, validate.

## Confirmed on resuming (2026-12-11)

- The 100 limit counts rows. "50MB should take care of usage."
- "Rows need to be flushed as atomic blocks not lines." Read as: a row is the unit
  for writing, sealing a buffer and dropping from memory; it is never split or left
  partly written. To confirm with the user.
- Not answered, so unchanged: expansion up to 128 MB in the chat view (editor tab
  for output over 16 MB was suggested, not accepted).
- Confirmed: the 5 buffers include the current one.
- Decided: very large command output is truncated to 16 MB at most when shown
  (replaces the 128 MB line above for command output). Read as display only; the
  history file keeps the whole output.
- Decided: command line preview cut to 128 chars; output preview limited to
  3 * 128 chars. Read as 3 lines of up to 128 each, replacing "2 lines" (to confirm).
- Open: length limit for the 8 diff preview lines (suggested 128 each; not answered).
- Decided: diff preview is the first 8 changed lines or 128 KB, whichever comes first
  (no per-line 128-char cut). Closes the open item above.
- Corrected: command output preview is up to 3 lines and at most 384 (3 * 128)
  characters in total, not 128 per line. The user declined a design rewrite for now;
  wait for them to ask.
- 2026-12-11: the user said "rest is fine, go ahead". `LLD-a21e8a34a23a2fbc-s1`
  was rewritten with the decisions above and was approved on 2026-12-11; the build plan (PLAN-a21e8a34a23a2fbc-s1) followed.
