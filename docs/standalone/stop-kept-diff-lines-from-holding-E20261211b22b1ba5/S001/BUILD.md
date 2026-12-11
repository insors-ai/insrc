<!-- insrc:artifact BUILD-b22b1ba5a2d4c3d9-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-11T14:37:27.613Z  ·  **Updated:** 2026-12-11T14:41:00.051Z

**Commit:** b5daaef9f

## Scope

Stop kept diff lines from holding the whole git patch in memory: every string parsePatch (vscode-plugin/src/chat/diff-sections.ts) returns is an independent copy, so the patch can be freed once a check finishes. Section contents do not change. A test shows the heap no longer grows with the size of the diffs.

## Triage rationale

One function's output strings must be copies. One production file and its test; one production caller.

## Summary

parsePatch now returns its own copy of every kept diff line and path, so the git patch can be freed after each check. A new test grew the heap by 77 MB before the change and passes after it. Related chat tests and both type checks pass. The full chat suite has 10 failures in docs-review, extension-wiring, link-opener and review-frame tests that are the same without this change.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `vscode-plugin/src/chat/__tests__/diff-sections.test.ts` — **insrc-build** (2026-12-11T14:41:00.051Z)
- `vscode-plugin/src/chat/diff-sections.ts` — **insrc-build** (2026-12-11T14:41:00.051Z)
