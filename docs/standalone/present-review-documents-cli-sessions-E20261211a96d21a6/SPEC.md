<!-- insrc:artifact SPEC-a96d21a67f1b1a93 -->

# Spec: Define how Claude Code, Codex and Vibe CLI sessions present tracked review documents, extending the host-independent document presentation change request (/home/subho/.insrc/daemon/plans/host-independent-document-presentation-change-request.md).

**Category:** requirements

## Intent

Define how Claude Code, Codex and Vibe CLI sessions present tracked review documents, extending the host-independent document presentation change request (/home/subho/.insrc/daemon/plans/host-independent-document-presentation-change-request.md). The host owns presentation. Desktop sessions open HTML artifacts in the default browser and open Markdown documents in the detected default browser, suggesting a suitable Markdown-viewer browser extension for that browser type (no in-repo Markdown-to-HTML renderer is built). An interactive terminal session without a usable browser (e.g. SSH) displays the complete Markdown document in the conversation in bounded sections, where the host terminal UI's native markdown rendering is the viewer; Claude Code (2.1.336), Codex CLI (0.174.0) and Vibe all render markdown in-transcript and none ships a dedicated document viewer. Presentation is Markdown-only: all tracked artifacts are authored in Markdown, and when no document handler is found for a document (HTML artifacts in a CLI session, or a browser-unavailable session), insrc_present simply returns the document's full absolute file path and nothing more, leaving what to do with it to the user. Presentation provides full-document access and preserves explicit human approval in the conversation: showing a document is never consent.

## Scope boundary

Stops at presenting pending review documents in interactive CLI sessions (Claude Code, Codex, Vibe). Non-interactive or programmatic sessions are unsupported by design. No HTML rendering in the terminal, no HTML-to-markdown conversion, no text-mode browsers, no terminal pagers (less/more), no per-review presentation choice offered to the user, and no diagram-rendering claims for unrendered HTML companions (the change request's CR9 truthfulness rule applies). Does not alter the existing approval discipline, the IDE review-pane flow, or the governed approval gates.

## Non-goals

- No mandatory handoff to the insrc TUI.
- No changes to human approval requirements.
- No general-purpose artifact browser.
- Show in the conversation
- Open a local Markdown viewer
- Open a terminal pager
- Let the user choose each time

## Decisions

- **Render in the browser** — The existing request already separates resolution, viewer activation, and approval, and requires bounded full-document access for headless sessions. This decision selects the default Markdown experience when a desktop viewer is available.
  - Ruled out: _Show in the conversation_, _Open a local Markdown viewer_
- **Display Markdown in the conversation** — Browser rendering is settled for desktop Markdown viewing; the required headless fallback still needs a concrete default that provides the full document.
  - Ruled out: _Open a terminal pager_, _Let the user choose each time_

## Citations

- **[[c1]]** `step-output` `s1` — "The host owns presentation: desktop sessions open HTML in the default browser and render Markdown for browser viewing. When browser viewing is unavailable, the host displays the complete Markdown docu"
- **[[c2]]** `doc` `/home/subho/.insrc/daemon/plans/host-independent-document-presentation-change-request.md` — "Make insrc_present a host-independent declaration and document-resolution tool. IDEs can continue opening their review panes; Claude Code and Codex CLI sessions must be able to present the same docume"
- **[[c3]]** `stakeholder` `user, brainstorm elicitation, this session` — "ok, let's go with markdown only. if document handler not found, inser_present should just print the full file path"
