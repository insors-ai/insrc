<!-- insrc:artifact ISSUE-7b2ae9c9532c9c36 -->

# Restore readable ER attribute text in dark-mode companions

## Reproduction

During final T19 validation of STORY-04c4bdff636fc8b9-s1, run the approved companion browser check and open its retained dark ER screenshot: docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T26/companions-9c785bb7-a388-4da5-a900-8cc101997b58/0-dark.png. Attribute type/name/key text is pale on white or pale-green row cells and is effectively unreadable. The light ER screenshot is readable. The automated source/label/theme-rerender checks pass, demonstrating a missing rendered contrast assertion rather than successful readability qualification. Expected: attribute values remain legible in both themes. The screenshot was visually inspected; this is a separate shared artifact-rendering defect, not Vibe authentication or native Q&A failure.

## Root cause

src/artifact-theme/theme.ts:254-265 exports DIAGRAM_OVERRIDES_CSS, which pins .er.attributeBoxOdd and .er.attributeBoxEven to light surfaces in both modes, but its attribute text selector targets .er.attributeLabelBox/.er.attributeText. Direct inspection of the bundled Mermaid renderer shows actual attribute values are text.er.entityLabel with attribute IDs containing -attr-, so the text override does not match and dark-mode pale text remains. The analyzer identifies shared workflow-companion and docgen consumers; source search confirms main and fallback shells also embed these overrides. Graph coverage is incomplete and was not treated as an exhaustive caller proof.

## Fix intent

Restore readable rendered ER attribute values in light and dark modes while preserving entity headers, relationship labels, definitions and lifecycle approval integrity. Reuse the shared theme/rendering surfaces and add actual-browser attribute contrast checks so source/label-presence checks alone cannot falsely pass. Regenerate the affected linked companion with the canonical generator, preserving its definition/ref contract; do not hand-edit HTML or fabricate approval records. Keep T19 final companion qualification and release freeze open until this defect has been validated. No provider auth, permissions, Q&A persistence or production activation changes are included.

## Citations

- **[[c1]]** `code` `src/artifact-theme/theme.ts:254-265`
- **[[c2]]** `code` `src/workflow/artifacts/companion/shell.ts:200-214`
- **[[c3]]** `code` `src/docgen/render/shell.ts:261`
- **[[c4]]** `doc` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T26/companions-9c785bb7-a388-4da5-a900-8cc101997b58/manifest.json`
- **[[c5]]** `doc` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/evidence/T26/companions-9c785bb7-a388-4da5-a900-8cc101997b58/0-dark.png`
- **[[c6]]** `prior-artifact` `docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/LLD.md`
