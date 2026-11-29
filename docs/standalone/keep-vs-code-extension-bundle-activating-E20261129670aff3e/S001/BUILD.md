<!-- insrc:artifact BUILD-670aff3e6e1fc476-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-11-29T17:01:34.280Z  ·  **Updated:** 2026-11-29T17:39:36.835Z

**Commit:** 875891af5

## Scope

The extension bundle gets a plugin-safe stand-in for the shared logger, substituted at build time, which keeps the same exported interface and starts no worker transport. The daemon, CLI and MCP processes keep the real logger unchanged. The packaging test must load the emitted extension bundle in an isolated process where no node_modules can be found, and fail if loading raises either synchronously or afterwards.

## Summary

Added vscode-plugin/src/plugin-logger.ts (in-process pino, warnings and errors to the extension host log) and an esbuild plugin in vscode-plugin/esbuild.mjs that substitutes it for src/shared/logger.ts in the Node bundles. The packaging load test now loads the bundle in a separate process with no node_modules, lets that process exit on its own, and rejects pino worker transports. It failed with the reported pino-pretty error before the change and passes after; an injected error raised 2 s after load also failed it. Plugin typecheck is clean. Direct plugin suite, run before the final test edit: 2138 pass, 10 skipped, 12 fail; the same 12 fail with the Story's files stashed.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.
