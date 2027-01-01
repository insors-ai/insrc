<!-- insrc:artifact ISSUE-39b3f4d202bd854c -->

# Daemon watches gitignored folders and uses up the system's file watches

## Reproduction

On Linux, run the daemon with a registered repository whose `.insrc` folder holds a large gitignored subfolder. In this repository `.gitignore` excludes `.insrc/tmp/`, which held about 44,000 folders of leftover test data.

Observed: the daemon placed a watch on every folder under `.insrc`, 44,075 in this repository and 48,450 in all. The system limit is 65,536 per user. With VS Code holding 16,573, no watches were left and VS Code reported that it could not watch for file changes (`ENOSPC: System limit for number of file watchers reached`).

Expected: the daemon watches no folder that the repository's gitignore rules exclude.

## Root cause

The daemon watches a repository twice. The watch on the repository root is given a list of ignored folders built from the gitignore rules, and that list names `.insrc`. The indexer then watches `.insrc` again as a configuration folder. That second watch is made through the same method with no file filter, so its ignore list is empty and everything below `.insrc` is watched. Of that folder, the daemon only acts on Markdown files under `templates`, `feedback` and `conventions` as configuration; a temporary file there is turned down at indexing, so the watches serve no purpose.

A second, related gap, read from the code and not yet tested: a watch is given its ignore list when it is made, and the list is renewed only when the ignore rules change or the repository is indexed in full. An ignored folder created after that, such as a new `node_modules`, may therefore be watched as well.

## Fix intent

Every watch the daemon places inside a repository follows that repository's gitignore rules, including the watch used for configuration files in `.insrc`. Ignored folders created after the daemon has started are not watched either; this is to be tested first. Changes to Markdown files under `templates`, `feedback` and `conventions` are still picked up, including when those folders are created later. The global configuration folders outside any repository are not affected.

One point for approval: whether those three configuration folders stay watched when the gitignore rules exclude them. The proposal is that they do, because the daemon reads them in any case.

## Citations

- **[[c1]]** `code` `src/indexer/watcher.ts:260-262` — "async addConfigDir(dirPath: string): Promise<void> {
    await this.addRepo(dirPath);
  }"
- **[[c2]]** `code` `src/indexer/watcher.ts:106-116` — "const ignored = filter === undefined ? [] : nativelyIgnoredPaths(filter);"
- **[[c3]]** `code` `src/indexer/file-filter.ts:456-460`
- **[[c4]]** `code` `src/indexer/index.ts:331-333`
- **[[c5]]** `code` `src/indexer/index.ts:436-438`
- **[[c6]]** `code` `src/config/paths.ts:94-108`
- **[[c7]]** `code` `.gitignore:33` — ".insrc/tmp/"
