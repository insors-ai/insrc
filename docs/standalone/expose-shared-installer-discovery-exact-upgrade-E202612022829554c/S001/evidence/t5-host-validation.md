# Shared installer host validation

All **37 tests across 7 files** passed on macOS 27.0 arm64 with Node 22.22.1 and its matching npm 10.9.4. The run exercised installer code at `3a3dd3708700b2a95cf346a3dd866868157c6c2d`.

This is macOS host fixture evidence using disposable installation homes. Native release qualification and IDE integration remain in the installer epic.

| Test file | Passed | Coverage |
| --- | ---: | --- |
| `src/installer/__tests__/canonical-installer-discovery.test.ts` | 3 | Fresh and managed discovery, ready and stopped evidence, malformed output, and cancellation |
| `src/installer/__tests__/expected-upgrade-offer.test.ts` | 4 | Argument boundaries, offer checks, owner revalidation, and TUI handoff |
| `src/installer/__tests__/install-retry.test.ts` | 9 | Explicit cleanup ordering, exact launch ID, duplicate rejection, and interrupted actor recovery |
| `src/installer/__tests__/lifecycle-peer.test.ts` | 3 | Exact protected readiness and shutdown evidence |
| `src/installer/__tests__/manager-observation.test.ts` | 3 | Typed and legacy manager wire behavior, exact retry, and redacted hook diagnostics |
| `src/installer/__tests__/terminal-install.test.ts` | 13 | Native terminal TUI launch, cancellation, launcher ownership, and post-install retries |
| `vscode-plugin/src/__tests__/installer-assets.test.ts` | 2 | Existing S6 asset verification for target-matched fixtures and invalid package data |

The checkout coordinator confirmed all owned test actors closed and recorded successful cleanup.

Run `89b246fe-b50e-4b62-892c-1f9f1466bc59` retains `results.json`, `cleanup.json`, per-file TAP logs, and child close journals under `.insrc/tmp/test-harness/runs/89b246fe-b50e-4b62-892c-1f9f1466bc59`.

```sh
INSRC_LIVE_TESTS=0 npm test -- --concurrency=2 --file-ms=1200000 --run-ms=2400000 --cleanup-ms=30000 \
  src/installer/__tests__/canonical-installer-discovery.test.ts \
  src/installer/__tests__/expected-upgrade-offer.test.ts \
  src/installer/__tests__/install-retry.test.ts \
  src/installer/__tests__/lifecycle-peer.test.ts \
  src/installer/__tests__/manager-observation.test.ts \
  src/installer/__tests__/terminal-install.test.ts \
  vscode-plugin/src/__tests__/installer-assets.test.ts
```
