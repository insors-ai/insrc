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

## Validation after the critical self-review

All **58 tests across 10 files** passed on macOS 27.0 arm64 with Node 22.22.1 and npm 10.9.4. The run exercised the source committed as `31e7287ee` and expanded the original seven-file check with manager admission, migration recovery and immediate shutdown forwarding. Native release and VM qualification remain in the installer epic.

| Test file | Passed | Review coverage |
| --- | ---: | --- |
| `src/installer/__tests__/canonical-installer-discovery.test.ts` | 3 | Authenticated daemon observation without the data lock, exact upgrade retry after the owner exits, and installed manager validation |
| `src/installer/__tests__/expected-upgrade-offer.test.ts` | 4 | A stale offer with an empty control cache stops before asset fetch. A matching offer reaches the same TTY using temporary control files. |
| `src/installer/__tests__/install-retry.test.ts` | 9 | Live owner remains busy, a retained install exposes its exact retry after owner death, and legacy retained intent still permits explicit admission |
| `src/installer/__tests__/lifecycle-peer.test.ts` | 3 | Exact protected readiness and shutdown evidence |
| `src/installer/__tests__/manager-observation.test.ts` | 3 | Typed and legacy wire behavior, exact retry and redacted hook diagnostics |
| `src/installer/__tests__/manager.test.ts` | 14 | Lock admission, cancellation, process death and recovery without duplicate hooks |
| `src/installer/__tests__/migration-recovery.test.ts` | 5 | Exact recovery across interrupted dispatch and validated migration |
| `src/installer/__tests__/operation-control.test.ts` | 2 | Cross-window immediate shutdown forwarding and exact owner checks |
| `src/installer/__tests__/terminal-install.test.ts` | 13 | TTY and launcher handoff, consent, cancellation and post-install retry |
| `vscode-plugin/src/__tests__/installer-assets.test.ts` | 2 | S6 asset verification |

The coordinator exited successfully and confirmed child closure. Run `9f3a8ff5-1bd4-4f4c-a485-3894b1413a9c` retains `results.json`, `cleanup.json`, per-file TAP logs and the child close journal under `.insrc/tmp/test-harness/runs/9f3a8ff5-1bd4-4f4c-a485-3894b1413a9c`. The terminal handoff case uses the existing manager file budget after the first pass exceeded its fixed two-minute limit on this host.

```sh
INSRC_LIVE_TESTS=0 npm test -- --concurrency=2 --file-ms=1200000 --run-ms=2400000 --cleanup-ms=30000 \
  src/installer/__tests__/expected-upgrade-offer.test.ts \
  src/installer/__tests__/install-retry.test.ts \
  src/installer/__tests__/manager.test.ts \
  src/installer/__tests__/migration-recovery.test.ts \
  src/installer/__tests__/operation-control.test.ts \
  src/installer/__tests__/canonical-installer-discovery.test.ts \
  src/installer/__tests__/lifecycle-peer.test.ts \
  src/installer/__tests__/manager-observation.test.ts \
  src/installer/__tests__/terminal-install.test.ts \
  vscode-plugin/src/__tests__/installer-assets.test.ts
```

## Bundle recovery and launcher cancellation follow-up

All **47 tests across nine files** passed on macOS 27.0 arm64 with Node 22.22.1 and npm 10.9.4. Run `af1cc9b0-619b-4fc4-bad8-259c9d6e68b7` exercised the source committed as `b869b47a3` and confirmed child-process cleanup.

- Bundle recovery required the exact retained descriptor in the absence of a dependency attempt. The test interrupted the candidate snapshot commit after publication, retried under the same operation ID and reused the verified candidate. It recorded one download and one shutdown. Discovery withheld retry when the saved offer was missing.
- A signal sent to the uncached launcher's PID reached its terminal child while it still owned the TTY and temporary control files. The launcher waited for the child to drain before removing the stage. A separate PTY check exercised TERM, INT and HUP.
- The combined run covered bundle recovery, expected offers, canonical discovery, install retry, daemon lifecycle, manager observation, manager admission, migration recovery and VSIX asset validation. Native release and VM qualification remain in the installer epic.

```sh
INSRC_LIVE_TESTS=0 npm test -- --concurrency=3 --file-ms=1200000 --run-ms=2400000 --cleanup-ms=30000 \
  src/installer/__tests__/bundle-recovery.test.ts \
  src/installer/__tests__/expected-upgrade-offer.test.ts \
  src/installer/__tests__/canonical-installer-discovery.test.ts \
  src/installer/__tests__/install-retry.test.ts \
  src/installer/__tests__/manager-observation.test.ts \
  src/installer/__tests__/manager.test.ts \
  src/installer/__tests__/migration-recovery.test.ts \
  src/installer/__tests__/lifecycle-peer.test.ts \
  vscode-plugin/src/__tests__/installer-assets.test.ts
```

The follow-up identity check at `0ad509fdc` passed **13 focused cases across four files** in run `4b68260f-7917-4f5c-be74-74b50ae4b13f`, with child-process cleanup confirmed. It reran bundle recovery, lifecycle, canonical discovery and manager observation. Discovery returned uncertainty for a foreign daemon identity during an active operation. The lifecycle fixture distinguished a successor with the exact retained activation admission from a daemon with conflicting evidence while the incumbent remained selected.
