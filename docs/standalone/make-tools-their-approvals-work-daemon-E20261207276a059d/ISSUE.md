<!-- insrc:artifact ISSUE-276a059d4e2e93fa -->

# Make tools and their approvals work on the daemon's worker threads

## Reproduction

Daemon with worker threads on (the default, daemon.threads.enabled).

Fault 1, reproduced on a running daemon built from commit 83e6e5fb7: send tools.call over the daemon socket for any built-in tool. git_tag (list), git_status and file_read each answered "No tool registered for '<id>'". Expected: the tool runs. A destructive call (git_tag delete of a tag that does not exist) answered the same, so no approval request was raised at all.

Fault 2, found by reading the code and not yet reproduced because fault 1 stops every call before approval: open approval.subscribe as one client (the terminal UI or the VS Code extension), then make a tool call that needs approval as another client (an agent). Expected: the subscriber receives the request. By the code: the request is asked of the caller's own worker, which has no subscriber, and is denied as 'no-client'.

## Root cause

Each worker thread has its own copy of every module's state.

Fault 1: the built-in tools are registered once, on the main thread, after boot (registerBuiltinTools in src/daemon/index.ts). tools.call and the other session-class methods are served by session worker threads, and src/daemon/threads/session-worker.ts registers the analyze templates and runtimes for itself but not the tools, so the executor's getTool finds nothing there. The shared-state worker is the same entry point.

Fault 2: the approval broker is created when src/daemon/approval.ts loads, so each worker has its own. approval.subscribe, approval.answer and tools.call are session-class methods that are not in a shared-state family, and each client (label and process id) gets its own session worker. A request therefore sees only the subscribers of its own client. The module-state inventory still marks this broker PROVISIONAL, not reviewed for cross-thread effect; GitHub issue 99, which asked for that review, is closed. The router's test shares one broker between its stand-in workers, so it does not show the fault.

By the code and not run, also affected: the security review's content identity, which runs git_rev_parse through the executor, and the read-only tool surface of a daemon analyze run, which refuses an empty registry. The workflow tracker's calls avoid fault 1 by registering the one tool they use when it is missing.

Related, same cause: the tracker refresh rules that run after a git pull or push are also registered on the main thread only.

## Fix intent

Every daemon thread that serves requests can run the built-in tools, with the same approval classes, repository checks and post-call rules as the main thread, so a pull or push from a worker still refreshes the tracker status. The daemon has one approval exchange: a request raised on any thread reaches every subscribed client, the first answer from any of them is applied to that request, and cancellation, time-out and replay to a new subscriber behave as they do today. With no client subscribed the call is still denied. Tests run with real worker threads and two client identities, so a per-thread copy cannot pass them, and the provisional classification of the approval and tool state is replaced by a reviewed one. Nothing about which calls need approval changes.

## Citations

- **[[c1]]** `code` `src/daemon/index.ts:454` — "registerBuiltinTools();"
- **[[c2]]** `code` `src/daemon/threads/session-worker.ts:69` — "registerBuiltinTemplates();"
- **[[c3]]** `code` `src/daemon/threads/method-class.ts:327` — "['tools.call', 'session', true],"
- **[[c4]]** `code` `src/daemon/tools/executor.ts:90` — "const tool = getTool(toolId);"
- **[[c5]]** `code` `src/daemon/approval.ts:43` — "export const approvalBroker = new ApprovalBroker();"
- **[[c6]]** `code` `src/daemon/threads/session-pool.ts:7` — "Session pool (Epic 86197ac6, Story s3, contract sc6): one worker per client session"
- **[[c7]]** `code` `src/workflow/security-review/content-identity.ts:105` — "const head = await executeTool('git_rev_parse', { cwd: repoPath, rev: 'HEAD' }, makeToolDeps(repoPath));"
- **[[c8]]** `code` `src/analyze/context/driver.ts:1006` — "tools:    getReadOnlyTools(),"
- **[[c9]]** `code` `src/daemon/index.ts:459` — "registerTrackerRefreshHooks({ registeredRepos: async () => new Set((await listRepos(db)).map(r => r.path)) });"
- **[[c10]]** `doc` `src/daemon/threads/__tests__/fixtures/module-state-inventory.json:324` — "src/daemon/approval.ts#approvalBroker"
