<!-- insrc:artifact ISSUE-9a303867a75a3dde -->

# Data model diagrams state relationship limits that the definition does not give

## Reproduction

Reproduced with the page builder on Node 22.22.1. Give one entity, Owner, five relationship slots that all point to Item: optional many, required many, a minimum of one with a maximum of five, required single, and optional single. The definition passes validation. The drawn lines are:

- optional many: `Owner ||--o{ Item`
- required many: `Owner ||--o{ Item`
- minimum one, maximum five: `Owner ||--o{ Item`
- required single: `Owner ||--|| Item`
- optional single: `Owner ||--o| Item`

Two things are wrong. Every line says that each Item belongs to exactly one Owner, which the definition never says. The two relationships that need at least one Item are drawn as allowing none.

Seen in a real design: many claim rules name the same project kind, yet the diagram draws claim rule to project kind as one to one, and it shows a language description as allowed to have no claim rules and no project kinds although registration requires at least one of each.

## Root cause

The relationship line writes a fixed 'exactly one' mark at the near end, whatever the definition says. A relationship slot only states how many targets one owner has; it states nothing about how many owners may point to one target.

For the far end, the helper returns 'zero or more' for every relationship that allows many, without looking at whether at least one is required, although the cardinality function it calls already works that out.

The plan that introduced the page listed these three line forms and had none for 'at least one of many', and the test written for it pins the current lines.

## Fix intent

1. The far end of a relationship line says exactly what the slot states: none or more, one or more, exactly one, or none or one.

2. The near end claims no limit that the definition does not state. Because a slot says nothing about it, it is drawn as 'none or more'. This replaces the earlier plan's 'exactly one' near end.

3. The test that pins the old lines is corrected, and covers a relationship that requires at least one of many, both by being required and by a stated minimum.

Pages already written are not rewritten by hand. They show the corrected lines the next time their record's diagrams are generated. Not part of this defect: any new way for a definition to state a limit on the near end, and the data model view in the editor panel, which shows the slot's own cardinality and draws no near end.

## Citations

- **[[c1]]** `code` `src/workflow/artifacts/companion/er.ts:347-352`
- **[[c2]]** `code` `src/workflow/artifacts/companion/er.ts:381-386`
- **[[c3]]** `code` `src/workflow/artifacts/companion/er.ts:201-210`
- **[[c4]]** `code` `src/workflow/artifacts/companion/__tests__/er-page.test.ts:82-90`
- **[[c5]]** `doc` `docs/standalone/implement-approved-spec-77932eaa1a85819b-docs-standalone-E20261011d9f85b3c/S001/PLAN.md:73` — "relationship lines labelled with the slot name and cardinality (||--o{ multivalued, ||--|| required single, ||--o| optional single, self-loops)"
- **[[c6]]** `doc` `docs/epics/shared-language-coverage-foundation-reviews-E20261204e2b0c8b9/S001/er-model.html:123-125`
- **[[c7]]** `code` `src/workflow/artifacts/companion/render.ts:104`
