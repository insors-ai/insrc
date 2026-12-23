<!-- insrc:artifact ISSUE-b977a6ac8c921cd5 -->

# List a tracked Story's BUILD for approval without a code-review record

## Reproduction

Build every task of a Story that belongs to an Epic, so its BUILD record exists as a draft. Call insrc_present with the BUILD's id or its BUILD.md path. Observed on 2026-12-23 with BUILD-e1bfe4a4e63b6e95-s1: insrc_present answers notPending for both names, and workflow.pending does not list the record, so it cannot be presented and, under the approval rules, cannot be approved. Expected: the BUILD is listed as pending and insrc_present reports it presented, as it already does for a standalone Story's BUILD.

## Root cause

listPendingArtifacts in src/workflow/pending.ts skips a BUILD record that is not standalone unless its Story's code-review record (the same name under the CR prefix) is in the artifacts directory. Automated code review has been removed: its endpoint returns an error without starting work, and the daemon tells callers that no automated review is required. So no CR record is ever written for a new Story, and every tracked Story's BUILD stays hidden from the pending list.

## Fix intent

A tracked Story's BUILD record that awaits approval is listed as pending whether or not a code-review record exists, so it can be presented and approved by a human; a BUILD that already has a code-review record is listed as before.

## Citations

- **[[c1]]** `code` `src/workflow/pending.ts:158-164` — "if (kind === 'BUILD' && meta['standalone'] !== true && !names.has(`CR${file.slice('BUILD'.length)}`)) continue;"
- **[[c2]]** `code` `src/mcp/server.ts:771` — "Code review functionality is being rewritten. This compatibility endpoint always returns an error without starting work."
- **[[c3]]** `code` `src/daemon/workflow-rpc.ts:115` — "Automated design and code review functionality is being rewritten. No automated review is required. Present the artifact for explicit human approval."
- **[[c4]]** `step-output` `insrc_present` — "{"presented":[],"notPending":["BUILD-e1bfe4a4e63b6e95-s1"]}"
