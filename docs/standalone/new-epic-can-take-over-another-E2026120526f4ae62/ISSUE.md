<!-- insrc:artifact ISSUE-26f4ae627337fde2 -->

# A new Epic can take over another Epic's GitHub issue

## Reproduction

1. In a repository with a GitHub tracker, run the definition workflow for an Epic. Its GitHub issue is created, labelled with the Epic's own ID label (insrc:unit:<id>) and with the label built from the Epic's name (epic:<name>). 2. Run the definition workflow again for a second Epic whose title gives the same name, for example to replace the first draft. The second Epic has a different ID.

Observed: no new issue is created. The second Epic reports the first Epic's issue as already existing and records itself as tracked by it. The issue keeps the first Epic's title, description and ID label, so GitHub shows the other Epic's content. This happened on 2026-12-05: the definition of Epic ceb5eb0d010941f0 was attached to insors-ai/insrc#531, which belonged to the unapproved draft 6f54a58a76056a76, and the issue had to be rewritten by hand.

Expected: the second Epic gets its own issue, and the first Epic's issue is left as it is.

## Root cause

When an Epic's issue is looked up in `src/workflow/tracker/unit-issue.ts`, the first search asks for the name label together with the Epic's own ID label. When that finds nothing, a second search for Epics asks only for the general epic label and the name label, and adopts whatever it finds. The name label is built from the Epic's name alone, so every Epic with that name shares it. The second search never checks whether the issue it found is labelled for, or titled with, a different Epic's ID. The later guard that looks an issue up by the ID at the start of its title is never reached, because the adopted issue returns first.

## Fix intent

An Epic adopts an existing issue only when that issue does not belong to another Epic: an issue labelled with a different Epic's ID label, or whose title starts with a different Epic's ID, is not a match. Such issues are ignored by the search, so one or several of them neither get adopted nor block the new Epic from getting its own issue. An older issue that names no Epic ID can still be adopted as today. If the information needed to decide cannot be read, the lookup counts as failed and nothing is adopted or created.

## Citations

- **[[c1]]** `code` `src/workflow/tracker/unit-issue.ts:287-291` — "const old = await findSingleIssue(port, [cfg.epicLabel, membership]);"
- **[[c2]]** `code` `src/workflow/tracker/unit-issue.ts:443-450` — "export async function findSingleIssue(port: TrackerPort, labels: string[]): Promise<PortResult<IssueRef | null>> {"
- **[[c3]]** `code` `src/workflow/tracker/conventions.ts:41` — "export function epicMembershipLabel(epicSlug: string): string {"
- **[[c4]]** `code` `src/workflow/draft-issues.ts:154` — "const r = await ensureUnitIssueDetailed(unit, loaded.value, deps.ensure);"
- **[[c5]]** `code` `src/workflow/tracker/port.ts:118` — "readIssueStatus?(issue: IssueRef): Promise<PortResult<{ state: 'open' | 'closed'; labels: string[] }>>;"
- **[[c6]]** `prior-artifact` `.insrc/artifacts/EPIC-ceb5eb0d010941f0.json` — ""entityId": "insors-ai/insrc#531""
