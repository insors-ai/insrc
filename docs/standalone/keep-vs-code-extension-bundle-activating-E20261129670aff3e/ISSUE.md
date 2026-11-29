<!-- insrc:artifact ISSUE-670aff3e6e1fc476 -->

# Keep the VS Code extension bundle activating without logger worker transports

## Reproduction

Build and package the VS Code extension from the current `v2` branch, install it and reload VS Code. Expected: the extension activates. Observed: activation fails with `Error: unable to determine transport target for "pino-pretty"`, thrown from `getLogger` while the bundle is loading, so no part of the extension is available. Seen on installed version 0.5.24. In the repository, `vscode-plugin/src/__tests__/packaging.test.ts`, run under Node 22, fails its bundle load test: there the bundle gets further and the logger's worker thread fails with `Cannot find module ... out/lib/worker.js`.

## Root cause

Commit `5e69b2036` added a logger that is created when `src/shared/vibe-adapter.ts` is loaded. The extension imports runtime functions from that module in `vscode-plugin/src/chat/cli-adapter.ts`, so the shared logger in `src/shared/logger.ts` is now part of the extension bundle and runs during activation. In its default mode it asks pino to start worker-thread transports (`pino-pretty`, `pino-roll`) that are looked up on disk at run time. The extension is shipped as a self-contained bundle built by `vscode-plugin/esbuild.mjs`, without `node_modules` and without the logger's worker files, so that logger cannot work inside it. An esbuild import graph of the three Node bundle entries shows `src/shared/vibe-adapter.ts` as the only importer of the logger, reached only from the extension entry. The existing packaging test detects the failure, but the default `npm test` selection covers only `src/`, so a change under `src/shared/` does not run it unless it is selected.

## Fix intent

The extension bundle gets a plugin-safe stand-in for the shared logger, substituted at build time, which keeps the same exported interface and starts no worker transport. This also protects against later shared modules that create a logger when loaded. The daemon, CLI and MCP processes keep the real logger unchanged. The packaging test must load the emitted extension bundle in an isolated process where no `node_modules` can be found, matching an installed extension, and fail if loading raises either synchronously or afterwards.

## Citations

- **[[c1]]** `code` `src/shared/vibe-adapter.ts:39` — "const log = getLogger('vibe-adapter');"
- **[[c2]]** `code` `vscode-plugin/src/chat/cli-adapter.ts:51` — "import { buildArgv, readExitEvidence, vibeMcpNaming } from '../../../src/shared/vibe-adapter.js';"
- **[[c3]]** `code` `src/shared/logger.ts`
- **[[c4]]** `code` `vscode-plugin/esbuild.mjs`
- **[[c5]]** `code` `vscode-plugin/src/__tests__/packaging.test.ts`
- **[[c6]]** `code` `scripts/test-harness/run.mjs:41` — "suite === 'vscode' ? 'vscode-plugin/src/**/__tests__/*.test.ts' : 'src/**/__tests__/*.test.ts'"
