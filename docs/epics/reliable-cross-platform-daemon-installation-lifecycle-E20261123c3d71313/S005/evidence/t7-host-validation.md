# S5 T7 host validation

The installed-path and neighboring regression tests ran on macOS 27.0
(26A428) ARM64 with the official Node 22.22.1 distribution and its npm.
The tested source and fixtures are in commit `f0091eef5`.

Run `c3e243e4-e0b9-4605-9ae4-1df26def94a5` finished with nine passes, zero
failures, zero skips, and confirmed coordinator cleanup.

| Test file | Result | Coverage |
| --- | --- | --- |
| `src/installer/__tests__/installed-migration.test.ts` | 3 passed | Bundle and dev installed predecessor recovery, retained LMDB state and fresh terminal-to-TUI handoff |
| `src/installer/__tests__/installed-dev.test.ts` | 3 passed | Fresh manager reopen, common handoff and bundle receipt and sibling admission |
| `src/installer/__tests__/production-peers.test.ts` | 3 passed | Factory side effects, real migration and lifecycle peers, control bundling and dependency policy parity |

```sh
npm test -- --file-ms=2400000 --run-ms=5400000 src/installer/__tests__/installed-migration.test.ts src/installer/__tests__/production-peers.test.ts src/installer/__tests__/installed-dev.test.ts
```

The coordinator retained the three TAP logs, `prepared.json`,
`results.json`, and `cleanup.json` under
`.insrc/tmp/test-harness/runs/c3e243e4-e0b9-4605-9ae4-1df26def94a5/`.
The SHA-256 of `results.json` is
`04ae291fa4e8d0d56a6b1c4f27567f499bee7b7bd7bd56bda7420fd69fe355a0`.
The SHA-256 of `cleanup.json` is
`c42cc27a78060b1276c4245bcf7348ce37b030f73aeffe93a40c4fe27743c10b`.

Each upgrade used a locally staged immutable candidate with the production
manager, migration runner, private Node runtime, native data lease, LMDB
graph and IPC shutdown. The deployed application and TUI were controlled
fixtures. Release distribution and full target qualification have separate
evidence requirements.

| Platform qualification | Status |
| --- | --- |
| macOS UTM | The prior S4 run remains failed. Combined epic VM validation is deferred. |
| Linux OrbStack | S5 VM validation is deferred. |
| Windows | Deferred. |
