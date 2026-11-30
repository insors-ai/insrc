<!-- insrc:artifact BUILD-d5a81e879d117e1f-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-11-30T06:21:21.704Z  ·  **Updated:** 2026-11-30T09:34:10.460Z

**Commit:** bcc0f46b0

## Scope

GH #419 (ISSUE-d5a81e879d117e1f): Make tracker Epic/Story issue creation work on personal-account repositories. Verified root causes at HEAD: (1) ensureIssueTypes (src/workflow/tracker/setup.ts:269) only uses org APIs (org_issue_types_list GraphQL organization + POST orgs/{org}/issue-types in src/daemon/tools/builtins/gh/tracker.ts) — add user-level issue-types support for personal accounts; (2) DEFAULT_EPIC/STORY_ISSUE_TYPE (src/workflow/config/github.ts:96-97) are sent unconditionally via unit-issue.ts specs and ghCreateIssueTyped (registry-table.ts:239) always POSTs type first — only send type when the repo offers it; (3) errorOfFailure (tool-denied.ts:54) drops failure.original — preserve the API errors array; (4) isIssueTypeRejection (registry-table.ts:91) matches only the literal phrase "issue type" — match the structured errors[].field=="type" 422 signal so the untyped retry fires. Create must always succeed: typed when possible, untyped otherwise.

## Triage rationale

bugfix (small), routed to issue stage: defect spanning workflow/tracker + gh tracker builtins; single caller chain github-adapter.ts:65 -> ghCreateIssueTyped; fix is localized (user-level issue types, preserve errors array, robust untyped-retry match).

## Summary

GH #419 rev9-review fixes (commit bcc0f46b0): retry status is accepted only from the leading -i header block of stdout (responseStatusOf, same boundary rule as the body parser) or a parenthesized (HTTP NNN) suffix on gh own error line — a headerless/statusless diagnostic can never authorize a second POST; setup reads owner type + repo/org type lists ONCE into a shared context shared by the scope checklist and the issue-types step (needsOrgCreate = same create-vs-enable decision), reports already before demanding admin:org on the unreadable path, and uses step-specific refresh actions. All tracker/gh/workflow-create tests green; tsc clean.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `docs/plans/tool-registry-migration-record.md` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/daemon/tools/builtins/gh/__tests__/gh-tracker-family.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/daemon/tools/builtins/gh/__tests__/gh-tracker-mapped-ops.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/daemon/tools/builtins/gh/tracker.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/__tests__/bugfix-tracker.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/tracker/__tests__/github-adapter.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/tracker/__tests__/registry-table.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/tracker/__tests__/setup.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/tracker/__tests__/site-list.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/tracker/__tests__/tool-denied.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/tracker/__tests__/tracker-push-registry.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/tracker/registry-table.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/tracker/setup.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/tracker/tool-denied.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/daemon/tools/builtins/gh/__tests__/gh-tracker-diagnostic.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/daemon/tools/builtins/gh/helpers.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/daemon/tools/types.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/tracker/github.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/__tests__/tracker-auto.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
- `src/workflow/__tests__/tracker-tasks.test.ts` — **insrc-build** (2026-11-30T09:34:10.460Z)
