<!-- insrc:artifact ISSUE-d5a81e879d117e1f -->

# Tracker Epic/Story issue creation fails on personal-account repositories (issue types are org-only)

## Reproduction

On a repo whose owner is a personal GitHub account (not an organisation): run the tracker setup — the issue-types step cannot create Epic/Story (org issue-types API does not exist for personal accounts; token lacks admin:org so the step degrades to manual and the type list reads []). Then create an Epic or Story through the tracker (e.g. triage a bugfix on such a repo): ghCreateIssueTyped POSTs /repos/{owner}/{repo}/issues with type=Epic/Story, GitHub answers HTTP 422 (the repo has no such native type), isIssueTypeRejection does not match the error text, so the untyped retry never runs and issue creation hard-fails. Expected: the issue is created (untyped, or with a user-level type when available). Observed: the whole create fails.

## Root cause

Four compounding causes, verified at HEAD: (1) ensureIssueTypes (src/workflow/tracker/setup.ts:269) only knows org-level issue-type APIs — org_issue_types_list (GraphQL organization(login:)) and POST orgs/{org}/issue-types in src/daemon/tools/builtins/gh/tracker.ts:221-245 — there is no user-level (/user/issue-types) or repo-level path anywhere. (2) The defaults DEFAULT_EPIC_ISSUE_TYPE=Epic / DEFAULT_STORY_ISSUE_TYPE=Story (src/workflow/config/github.ts:96-97) are attached to every epic/story spec (src/workflow/tracker/unit-issue.ts:493-516) and ghCreateIssueTyped (src/workflow/tracker/registry-table.ts:239-258) always sends type first, with no check of whether the repo offers the type. (3) issue_create_typed sets diagnostic:stderr (src/daemon/tools/builtins/gh/tracker.ts:68), but errorOfFailure (src/workflow/tracker/tool-denied.ts:54-58) throws GhCommandError(kind, failure.message) and drops failure.original, so the API errors array is not preserved structurally. (4) isIssueTypeRejection (src/workflow/tracker/registry-table.ts:91-95) requires the literal phrase "issue type(s)" plus a 422-ish token in err.reason; a 422 whose body carries errors[].field=="type" does not reliably contain that phrase, so the single untyped retry at registry-table.ts:252 never fires.

## Fix intent

Make typed issue creation degrade gracefully on repos without org issue types: support user-level issue types for personal accounts in tracker setup (list/create via the user issue-types API when the owner is not an organisation), preserve the API errors array through the gh failure path, and make the untyped-retry detection match on the structured signal (errors[].field == "type") instead of a fragile phrase — or skip sending type altogether when the target repo does not offer it. The create must always succeed, typed when possible and untyped otherwise.

## Citations

- **[[c1]]** `code` `src/workflow/tracker/setup.ts:269-292` — "ensureIssueTypes uses only table.ghListOrgIssueTypes(org) / table.ghCreateOrgIssueType(org, ...) — org-only; personal accounts degrade to manual/failed."
- **[[c2]]** `code` `src/daemon/tools/builtins/gh/tracker.ts:221-245` — "org_issue_types_list (GraphQL organization) and org_issue_type_create (POST orgs/{org}/issue-types); no user/repo-level issue-types op exists in the OPS table."
- **[[c3]]** `code` `src/workflow/config/github.ts:95-97` — "DEFAULT_TASK_ISSUE_TYPE='Task'; DEFAULT_EPIC_ISSUE_TYPE='Epic'; DEFAULT_STORY_ISSUE_TYPE='Story'."
- **[[c4]]** `code` `src/workflow/tracker/unit-issue.ts:493-516` — "epic/story/task issue specs carry issueType: cfg.epicIssueType / cfg.storyIssueType / cfg.taskIssueType unconditionally."
- **[[c5]]** `code` `src/workflow/tracker/registry-table.ts:239-258` — "ghCreateIssueTyped tries create(issueType) first; the untyped retry runs only when isIssueTypeRejection(err) matches."
- **[[c6]]** `code` `src/workflow/tracker/registry-table.ts:91-95` — "isIssueTypeRejection requires the literal "issue type" phrase AND a 422-ish token in err.reason — errors[].field=="type" alone does not match."
- **[[c7]]** `code` `src/workflow/tracker/tool-denied.ts:54-58` — "errorOfFailure returns new GhCommandError(kind, failure.message) — failure.original (the stderr/API body kept via diagnostic:stderr) is dropped."
- **[[c8]]** `code` `src/daemon/tools/builtins/gh/tracker.ts:66-68` — "issue_create_typed ... diagnostic: 'stderr'"
