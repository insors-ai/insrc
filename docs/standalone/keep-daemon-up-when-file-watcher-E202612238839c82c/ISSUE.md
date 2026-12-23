<!-- insrc:artifact ISSUE-8839c82c6acf437e -->

# Keep the daemon up when the file watcher runs out of inotify watches

## Reproduction

On Linux, register a repository whose `.insrc/tmp/` holds large scratch trees (on 2026-12-23: `.insrc/tmp/worktrees/wsl-s1` with node_modules and cloned repositories' `.git/objects`, about 13,700 directories) while other programs already hold most of the per-user inotify watches (limit 65,536; VS Code alone held about 42,500). Start the daemon. Observed: the indexing worker fails to start with `inotify_add_watch on '/home/subho/work/dev/insors/insrc/.insrc/tmp/worktrees/wsl-s1/.insrc/tmp/source-consumers-dr78YN/linux-x64/origin/.git/objects/42' failed: No space left on device`; the supervisor logs 'a worker did not start; replacing it'; about 20 seconds after start the whole daemon process dies with SIGSEGV (exit 139) and no further log line. Under gdb the crash is in napi_get_and_clear_last_exception called from Watcher::findCallback, Watcher::watch and queueSubscriptionWork<SubscribeRunner> in @parcel/watcher-linux-x64-glibc's watcher.node, on a worker thread. Every start repeated this, so clients that auto-start the daemon restarted it every ~30 seconds and no daemon stayed up. Expected: insrc's own scratch trees under `.insrc/` are never watched, and running out of watches leaves the daemon running with the affected repository reported as not watched.

## Root cause

Two faults combine. (1) The watcher's native ignore list does not keep inotify off insrc's own scratch trees: Watcher.addRepo (src/indexer/watcher.ts) subscribes to the whole repository with the ignore list from nativelyIgnoredPaths (src/indexer/file-filter.ts), which includes `<repo>/.insrc`, yet the failing inotify_add_watch is for a directory under an `.insrc/tmp/` path, so the ignore list is not preventing watches there (either the backend still walks ignored directories on Linux, or the subscription was made before a filter existed, when the ignore list is empty: `filter === undefined ? []`). (2) A failed subscribe is not a contained failure: the indexing worker (src/daemon/threads/indexing-worker.ts) dies on the ENOSPC error, and Supervisor.startOrReplace (src/daemon/threads/supervisor.ts) replaces it; the replacement worker subscribes again through @parcel/watcher's process-wide native state, and that second subscribe from a new worker thread crashes the whole process inside the addon instead of throwing, so the supervisor's own rate limit and shutdown never run and nothing is logged.

## Fix intent

Never place inotify watches under insrc's own `.insrc/` scratch trees (managed worktrees, temp clones), whether or not a repository's filter is ready when it is first subscribed. Treat an out-of-watches subscribe failure as a contained, logged degradation: the daemon stays up, the indexing worker keeps serving the repositories it could watch, the repository that could not be watched is reported as such (with the OS error) where repository status is shown, and the native subscribe is never retried from a new worker thread in a way that can crash the process. Add regression coverage for the ignored scratch tree and for a forced ENOSPC subscribe failure that keeps the daemon alive.

## Citations

- **[[c1]]** `code` `src/indexer/watcher.ts:108-112` — "const ignored = filter === undefined ? [] : nativelyIgnoredPaths(filter); ... const sub = await this.subscribe(repoPath, filter, ignored);"
- **[[c2]]** `code` `src/indexer/file-filter.ts:456-460` — "return [...new Set([...state.prunedDirs, ...state.nestedRepos, join(filter.repoPath, '.insrc')])].sort();"
- **[[c3]]** `code` `src/daemon/threads/supervisor.ts:96-104` — "log.error({ worker: spec.name, err: ... }, 'supervisor: a worker did not start; replacing it'); await this.replace(spec);"
- **[[c4]]** `code` `src/daemon/threads/indexing-worker.ts:52` — "const watcher = new Watcher();"
- **[[c5]]** `step-output` `/tmp/.insrc/daemon.2.log` — "the indexing worker did not start: inotify_add_watch on '/home/subho/work/dev/insors/insrc/.insrc/tmp/worktrees/wsl-s1/.insrc/tmp/source-consumers-dr78YN/linux-x64/origin/.git/objects/42' failed: No s"
- **[[c6]]** `step-output` `/tmp/claude-1000/s/730766918956/scratchpad/gdb.log` — "Thread 73 "node" received signal SIGSEGV ... napi_get_and_clear_last_exception () ... Watcher::findCallback ... Watcher::watch ... queueSubscriptionWork<SubscribeRunner> ... watcher.node"
