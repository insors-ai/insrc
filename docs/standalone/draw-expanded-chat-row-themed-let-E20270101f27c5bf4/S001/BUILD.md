<!-- insrc:artifact BUILD-f27c5bf466e2668d-s1 -->

# Build (standalone small) — Story s1

**Size class:** small  ·  **Standalone:** yes  ·  **Created:** 2027-01-01T18:23:16.489Z  ·  **Updated:** 2027-01-01T18:25:33.229Z

**Commit:** 537dc22a3

## Summary

The fix was built before its ISSUE existed, at the user's request after the smoke check of task t11 of Story a21e8a34a23a2fbc/s1 (commits 0f344da42, b3843f89d). The latest commit (fc2d6e5b3) adds expander.toggle, used by the page's expand handler, and a test in vscode-plugin/src/chat/__tests__/render-registry.test.ts, 'pressing the row's own button twice opens its expansion and then closes it, through the real expander', that presses the real rendered button: the first press asks the host, the answer opens the expansion and the button shows it is open, the second press closes it and asks nothing, a third asks again. I passed no tests mapping because the build names no tests (an attempted mapping was refused as 'not a test this Task names'); the test files run and pass by hand: render-registry, row-expand, chat-theme, chat-panel, chat-lock-panel (463 pass, 0 fail). The user tried the installed build and reported that it works.

## Tasks validated

- ✗ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.
