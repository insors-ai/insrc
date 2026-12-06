<!-- insrc:artifact ISSUE-1ff6ce85c7138330 -->

# Preserve empty list items through scratchpad compilation

## Reproduction

In the rich scratchpad, press Enter to start a new paragraph, then type '-' followed by a space to create an empty bullet item. Pause for the normal two-second compile. Actual: the pane reports unsupported markup, disables editing and requires a recovery copy. Expected: an ordinary empty list item remains editable and survives compile, independent proof and native acknowledgement. A data-independent reproduction constructs a document with a paragraph 'Body' and an empty bullet item using createScratchBackgroundCodec().schema. Its actual serializer emits 'Body\n\n* <br />\n'; checkScratchMarkdown rejects that exact generated output with unsupported=['html']. The user's durable journal independently records the same list conversion at draft sequence3. Evidence and a private snapshot of the retained compiled draft are in /tmp/.insrc/scratchpad-markup-recovery-i3naohi9; the original note and recovery records were not modified. [[c1]] [[c2]] [[c3]]

## Root cause

The configured codec emits '<br />' as the empty-paragraph marker inside an empty list item. inspectScratchTree in vscode-plugin/src/panels/scratch-markdown.ts admits its canonical empty marker only as a standalone root child with a suitable preceding sibling; the same marker nested beneath a listItem is classified as unsupported html. ScratchMarkdownValidationJob.checkUncached refuses the generated draft before round-trip checks can succeed. ScratchEditorPane.fail then retains the unacknowledged journal, disables unsafe editing/source fallback and requests explicit recovery. This is an inconsistency between editor-produced Markdown and its own source-preservation admission, rather than evidence that the user supplied unsupported HTML. The same empty-list spelling exists in an older retained draft, so introduction by the latest typing change is not established. [[c1]] [[c2]] [[c3]] [[c4]]

## Fix intent

Make ordinary empty-list editing round-trip through the configured codec, source admission, deferred compiler and independent browser/native proof with the intended empty paragraph/list structure preserved. Specify a narrowly verified canonical representation; keep arbitrary HTML, malformed markers, unsupported extensions and source-fidelity changes rejected. Retain two-second idle scheduling, exact native action acknowledgements and durable journal recovery, including explicit recovery of existing affected drafts. Cover bullet/ordered/task-list and relevant nested/loose cases, continuing/exiting a list, source EOL, genuine unsupported HTML and retained pending edits in configured-codec and trusted typing regressions. Requalify affected sources and packaged bytes; do not overwrite the user's canonical note or discard recovery data. Relates to completed story0c45cf96345d12a3/s1. [[c1]] [[c2]] [[c4]] [[c5]]

## Citations

- **[[c1]]** `code` `vscode-plugin/src/panels/scratch-markdown.ts:45-66` — "Canonical empty marker admission requires parent?.type === 'root'; other unsupported html is rejected."
- **[[c2]]** `code` `vscode-plugin/src/panels/scratch-markdown-codec.ts` — "Existing configured schema/parser/serializer provides the actual empty-list output used in the reproduction."
- **[[c3]]** `stakeholder` `/tmp/.insrc/scratchpad-markup-recovery-i3naohi9/reproduction.json` — "Generated Markdown Body\n\n* <br />\n is refused with unsupported html; actual retained draft is also refused."
- **[[c4]]** `code` `vscode-plugin/src/panels/scratch-editor-webview.ts:349-370` — "The fail and preserveUnappliedDraft path retains journal work and asks for a recovery copy."
- **[[c5]]** `prior-artifact` `docs/standalone/stabilize-scratchpad-typing-anchor-editor-messages-E202612040c45cf96/S001/LLD.md` — "Approved typing/recovery design preserves independent proof and exact pending-edit ownership."
