<!-- insrc:artifact ISSUE-5dc248ceb7c4a55b -->
**Tracker:** [insors-ai/insrc#407](https://github.com/insors-ai/insrc/issues/407)

# Icon-ify chat progress/outbox indicators; queued list as a collapsed-by-default disclosure above the input

## What was asked

Requested change (as the user stated it): in the chat panel the user prompts are displayed above the chat input as "processing ..." and queued messages are displayed below this; replace the text by icons for both processing and queued, show the queued messages in an expandable panel (closed by default) that shows the count of queued messages and the next message snippet when closed, and the queued view must appear above the chat input.

## Why

The chat webview shell rendered the progress phase as plain text and the queued rows as plain text rows in a flat band; there was no icon language and no disclosure, so long queued lists were visually heavy and the queued state was easy to miss next to the input.

## Change

After the change: #insrc-progress shows a per-phase icon glyph (aria-hidden) with the phase text exposed accessibly (role=status, aria-label, title, hidden status node); each queued row shows a state icon plus a visible snippet preview (full text in the accessible name/description), and the queued list lives in a native details/summary panel inside the outbox band ABOVE the chat input, collapsed on first display, showing "N queued · next: <snippet>" when collapsed; expansion is preserved within a session and reset on a session switch; focus is restored to the summary or the input when a rebuild removes the focused row. Host outbox payload and messages unchanged (rendering-only). Implemented and gate-validated in commit ec71072ac (BUILD-2385b826b93bfd27-s1 rev 4 passed; judge scopeRespected; 11/11 mapped test cases + real-browser smoke 29/29).
