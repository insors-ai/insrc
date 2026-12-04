<!-- insrc:artifact ISSUE-fed7c7ab804fa445 -->

# Re-rendering a record page can drop its Resolved questions section

## Reproduction

1. Take an Epic whose definition had an open question that has since been resolved. Its page lists the question under Open questions and records the answer in a Resolved questions section below.
2. Add a Story to that Epic (the definition run that extends an existing Epic).
3. Read the rewritten definition page.

Expected: the answer is still shown. Observed: the Resolved questions section is gone, so the question reads as unanswered. Seen on 2026-12-05 on the definition of Epic e2b0c8b9b30b6a93. The answer is still stored in the record; only the page lost it.

Reading the code, linking the Epic's documents to their tracker issues rewrites the definition, high-level design and story design pages the same way and would drop the section too. That second path was not run.

## Root cause

The page renderers for a definition, a high-level design and a story design do not include the resolved answers; each writer that rewrites a page has to add that tail itself. Recording a resolution does so (`src/workflow/questions.ts:323-346`), and the automatic tracker push does so through a private helper whose comment says that without it a re-render silently drops the section (`src/workflow/tracker-auto.ts:375-385`). Two writers call the bare renderer instead: appending a Story to a definition (`src/workflow/gates.ts:222-237`) and linking documents to tracker issues (`src/workflow/tracker/link.ts:82-97`).

## Fix intent

Every writer that rewrites an existing definition, high-level design or story design page keeps the same tail the other rewriting writers produce, so a resolved answer never disappears from a page. The tail is assembled in one shared place so a new writer does not have to repeat it. Stored records do not change, and pages already rewritten are not repaired by this fix. The tail also repeats the reference list under a second heading; that repetition is existing behaviour and is not changed here.

## Citations

- **[[c1]]** `code` `src/workflow/gates.ts:222-237` — "writeAtomic(mdPath, renderDefineMarkdown(next));"
- **[[c2]]** `code` `src/workflow/tracker/link.ts:82-97` — "relinkDoc(defineArtifactPaths(repoPath, epicHash, anchor, 'epic', epicSlug), () => renderDefineMarkdown(readDefineArtifact(repoPath, epicHash)));"
- **[[c3]]** `code` `src/workflow/tracker-auto.ts:375-385` — "tracker relink re-renders with the bare renderer and silently drops both"
- **[[c4]]** `code` `src/workflow/questions.ts:323-346` — "return renderDefineMarkdown(art) + renderResolvedQuestionsSection(res) + renderCitationBlock(art.citations);"
- **[[c5]]** `analyze-bundle` `insrc_analyze_step callers of renderResolvedQuestionsSection, renderDefineMarkdown, renderHldMarkdown and renderLldMarkdown` — "appendStoryToDefine and linkDocsToIssues rewrite pages and are not among the section renderer's callers."
