<!-- insrc:artifact ISSUE-3a62b82f1c99b4c5 -->

# Prevent scratchpad draft loss and repair renderer reload and link paste

## Reproduction

R1 (P1): Start with a clean unlocked note, insert enough text to exceed the rich-editor note or encoded-message limit, then use the offered Open in text editor action. The real-browser probe retained1,048,585bytes locally, emitted zero draft messages and exposed fallback; the native-adapter probe dispatched fallback with no dirty native document, recovery record or warning. Expected: a rejected edit cannot become the only unprotected copy or be silently abandoned by fallback/reload. [[c1]] [[c2]] [[c4]]

R2 (P2): Restart the renderer while retaining its native panel/host state. Its second editor-ready receives no document-state reply; the deterministic adapter probe observed one initial snapshot and zero replies after restart. Expected: a fresh renderer initializes against current canonical state, with safe identity/sequence reset and pending recovery retained. Same-panel native UI reload was not driven in the review; it must be qualified by the fix. [[c3]] [[c4]]

R3 (P2): Open Milkdown’s link editor, focus the visible URL input and paste an HTTP(S) URL. The actual-browser probe intercepted paste, kept the input empty and changed [Before](https://old.test) to [Before](https://new.test) before confirmation. Expected: paste fills the URL field; only explicit confirmation edits the note, and Cancel preserves it. [[c2]] [[c4]]

## Root cause

R1: ScratchRendererState.stage mutates local value/sequence before closed-protocol bounds validation and throws before posting the oversized draft. The adapter reports capture failure and exposes fallback, but the native open-text route only knows staged/controller state; it can replace the webview while the rejected bytes exist solely there. [[c1]] [[c2]] [[c3]]

R2: registerScratchEditor ignores editor-ready once Pane.ready is true, retaining initialized state and controller sequence/session ownership from the previous renderer. A new browser context has no ScratchRendererState and therefore waits indefinitely for a snapshot. Safe correction must account for in-flight accepted edits and stale old-renderer messages, rather than only resending a snapshot. [[c1]] [[c3]]

R3: The root capture-phase pasteUrl listener excludes code and files but not form inputs, so it handles the vendor link input’s paste as document content. [[c2]]

The237existing offline tests passed but omit these negative paths: size coverage injects a host conflict rather than real oversized local input; restart coverage recreates host state; URL paste coverage targets document content only. [[c4]]

## Fix intent

Correct all three defects within the existing S001 editor. Ensure invalid-size edits cannot be silently lost through fallback,close or renderer restart; rejected mutations must preserve the previously recoverable state and give actionable feedback. Safely initialize a fresh renderer on an existing panel, distinguish it from duplicate/stale traffic and retain pending recovery and already accepted native work. Restrict content paste conversion so library form fields retain normal paste/confirm/cancel semantics. [[c1]] [[c2]] [[c3]]

Add regression cases that fail on the current reproduced paths, including UTF-8 and JSON-encoded bounds, clean/pending/accepted-work renderer restart, old-session replay and visible focused link-input paste/Cancel/Confirm. Run the affected corpus,protocol,queue,recovery,actions,lock,authoring and packaging tests; qualify new restart/fallback/link-field behavior on private-display supported-floor/current real VSCode hosts. Re-run affected existing native lifecycle/authoring/recovery and full80sample performance qualification after runtime changes. Preserve1MiB notes,2MiB bridge,150msmedian render,1500msordinary-p95/latest sustained/burst/resumed acknowledgement including300msidle,one serialization/no synchronous full-document validation,sc1/public daemon contracts and existing recovery record compatibility. Scope excludes the known final-BUILD presentation issue caused by disabled code review. [[c4]] [[c5]]

## Citations

- **[[c1]]** `code` `vscode-plugin/src/panels/scratch-editor-state.ts` — "ScratchRendererState.stage sets local value/sequence then rejects an invalid-size draft before posting; existing controller/observation boundaries are grounded by analyzer."
- **[[c2]]** `code` `vscode-plugin/src/panels/scratch-editor-webview.ts` — "Live observer initialization, capture failure/fallback and root URL-paste handling were directly read and reproduced in actual Crepe browser probes."
- **[[c3]]** `code` `vscode-plugin/src/panels/scratch-editor-native.ts` — "registerScratchEditor owns retained Pane.ready, exact document/session operations and open-text handling; analyzed entity and direct source repro."
- **[[c4]]** `doc` `/tmp/.insrc/scratchpad-s001-critical-self-review.json` — "Three reproduced findings,R1-R3; full task mapping;237tests across30files passed with no skips; browser and adapter probe evidence and limitations retained."
- **[[c5]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/LLD.md` — "Approved LLD9:single-pane native Markdown,full safety/fidelity/recovery behavior,1MiB/2MiB bounds,150msrender and accepted1500msack limits."
