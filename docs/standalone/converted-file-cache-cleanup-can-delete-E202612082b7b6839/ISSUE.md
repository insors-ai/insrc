<!-- insrc:artifact ISSUE-2b7b6839e62fed75 -->

# Converted-file cache cleanup can delete a copy another session is reading

## Reproduction

To query an Avro, BSON, fixed-width or Excel file through a saved database connection, the daemon first converts it to Parquet and keeps the copy in a cache folder under `~/.insrc/cache/` that every session uses. When the folder grows past its size limit (5 GB by default, or `INSRC_CONVERTER_CACHE_MB`), the oldest copies are deleted.

Steps: (1) set a small cache limit; (2) in one session, query a converted file, so that its copy is in use; (3) in a second session, query a different converted file, which takes the folder over the limit.

Expected: a copy that a session is using is kept until that session has finished with it. Observed: the second session's cleanup can delete the first session's copy, and the first query then fails because the file is gone; running it again converts the file again. The code review of bugfix 276a059d reproduced the deletion with a temporary cache folder and a real worker thread. It has not been reproduced through a full query on a running daemon.

One possible further effect, not reproduced: a single Excel workbook is read with a `*.parquet` pattern over a folder holding one file per sheet, so a deletion that happens while the pattern is being read might give fewer rows without an error.

## Root cause

Each session runs on its own daemon worker thread. The cache folder on disk is shared by all of them, but the records of which copies are in use (`PINS`), which are being converted (`INFLIGHT`) and which are being cleared (`CLEARING`) are ordinary variables in `src/daemon/db/converter-cache.ts`, so each thread has its own. The size cleanup in the same file skips only the copies in its own thread's records, so another thread's copies look unused. The only production user of the cache is the DuckDB file driver (`src/daemon/db/drivers/duckdb-file.ts`), which takes the copy's path first and opens the query connection afterwards, leaving a gap in which the copy can be removed. The fault became reachable when bugfix 276a059d made tools work on worker threads.

## Fix intent

A converted copy that any thread is using or producing must not be deleted by another thread's cleanup, from the moment its path is handed out until the last read has finished. Records held for a thread that has stopped must be released, so a stopped session cannot keep copies in the cache for ever. The cache must still be brought back under its size limit once copies are free. A test with two real worker threads must force cleanup while one of them holds a converted copy.

## Citations

- **[[c1]]** `code` `src/daemon/db/converter-cache.ts:28` — "const INFLIGHT = new Map<string, Promise<string>>(), PINS = new Map<string, number>(), CLEARING = new Set<string>();"
- **[[c2]]** `code` `src/daemon/db/converter-cache.ts:325` — "if (PINS.has(entry.path) || INFLIGHT.has(entry.identity))"
- **[[c3]]** `code` `src/daemon/db/drivers/duckdb-file.ts:553-568`
- **[[c4]]** `code` `src/daemon/db/drivers/duckdb-file.ts:569-596`
