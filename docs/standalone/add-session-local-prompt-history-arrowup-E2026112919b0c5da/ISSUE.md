<!-- insrc:artifact ISSUE-19b0c5da9957ac92 -->
**Tracker:** [insors-ai/insrc#392](https://github.com/insors-ai/insrc/issues/392)

# Add session-local prompt history with ArrowUp/ArrowDown recall in the chat prompt

## What was asked

User request: the chat panel should capture and be able to show prompt history. Up/down arrows in the empty chat prompt should navigate the history; the history should be local to a session.

## Why

The chat webview composer (#insrc-input) had no history at all: Enter submits via doSubmit and clears the box, and the box keydown handler dealt with Enter only — arrow keys did nothing in the empty prompt. There was no stored record of previously submitted prompts anywhere in the webview.

## Change

The chat webview now keeps an in-memory, per-session prompt history: each submitted non-empty prompt is captured in order (consecutive duplicates skipped); with an empty prompt, ArrowUp recalls the most recent prompt and repeated unmodified arrows keep navigating older/newer entries (clamped, caret at end), and ArrowDown past the newest returns to an empty prompt. While a recalled prompt is shown unedited, arrows keep navigating; any real edit (typing/paste via the input event, or the scratchpad Send-to-chat and Ctrl+Enter insertions) ends recall. Switching chat sessions resets the history and clears the prompt box only when it held a recalled prompt — a separately typed draft is preserved. History is local to the session in the webview: it is not shared across sessions and not persisted to disk. Implemented and build-approved (BUILD-37ba4df2d254b5ee-s1 rev 4, commit d7aea2b24): gate tests 10 pass / 0 fail, root and plugin tsc clean.
