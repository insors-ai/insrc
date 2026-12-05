# Exact installer qualification

The end-of-story suites use implementation commit `79eeffa8b7018649101495821aae9c952f7109d0`. The native pairs use detached commits `34cb62d161bf73381b881d53698bc4ed1791463c` and `5da4dec4b9c755c35e95c7f590c5b008f618e2b6`. The two detached revisions differ in the application and IDE release metadata so a real upgrade changes the observed package and payload identities. Their Git bundle, exact revisions and version assignments are retained under `/private/tmp/insrc-exact-freeze.aOXMLw`. The work uses local publisher and guest directories. Windows remains deferred.

## Native runs

| Target | Guest workspace | Independent process | Expected coverage |
| --- | --- | --- | --- |
| macOS ARM64 27.2.1 UTM | `/Users/insrc/iqc05` | Aqua launch agent `org.insrc.exact-native.20261205` | Native control and manual, VS Code and JetBrains install and upgrade in bundle and dev modes |
| Ubuntu ARM64 22.04.5 OrbStack | `/home/insrctest/iqc05` | Guest-local process session with private Xvfb | Same seven independent phase receipts |

Each guest stages its own predecessor and successor with Node 22.22.1 and npm 10.9.4. The macOS supervisor admits each phase with a six-hour ceiling and at least five hours fifteen minutes of remaining headroom. The coordinator uses a 40-minute build budget, an 80-minute file budget, a four-hour work budget and a separate 30-second drain. The authenticated private control channel records nested profile admission.

The macOS predecessor publisher completed. It staged a 484,734,128-byte application ZIP with SHA-256 `5daea5ff4f8318eaf6e14f9494f781031abfc3ee0f7845c96382cd9d2166cf3a`, VS Code extension 0.5.25 and JetBrains plugin 0.5.3. The pinned predecessor manifest and archive references are in its guest `component.json`.

Linux startup first lacked the private `xdpyinfo` shared library and then the existing user-local Git directory on `PATH`. Both attempts ended before packaging. The first publisher run then hit the normal runtime acquisition limit on the USB-backed volume. The longer retry published the verified private runtime and then found that the copied dependency tree lacked `onnxruntime-node`. Both publisher owners confirmed closure. Linux stages the same frozen revisions after a clean dependency install from the lockfile under Node 22.22.1 and npm 10.9.4. The guest workspace retains each attempt.

## Host validation

The frozen end-of-story suite and timestamps are retained under `/private/tmp/insrc-frozen-suite.auRO9I/evidence`. The first batch selected 22 script files and released its coordinator. The installer staging, promotion, receipt, ownership and timing checks produced successful focused results. The native packaged desktop results are tracked separately.

The previous host baseline is commit `269aba4c16dee38e989e580ecea81b95876d421a`. The original and resumed runs report 1,599 distinct Node test files. The raw TAP and digest inventory for 112 unsuccessful files is under `/private/tmp/insrc-frozen-suite.auRO9I/evidence/baseline-local.json`. Baseline comparison requires matching case titles and diagnostics. Historical evidence verifier and nested coordinator failures have dedicated baseline and current reruns.

| Local baseline exclusion | Reproduced cases | Reason |
| --- | ---: | --- |
| Historical S2 installer evidence verifier | 1 | The fresh worktree has no S2 regression pointer. The current installer still requires its own native receipts. |
| Archived Project Memory qualification and queue studies | 5 | The archived package or workload evidence predates source changes already present at the baseline commit. |
| Harness wrapper integration | 1 | The expected VS Code sync command predates the existing installer packaging staging command. Seven other cases passed in both standalone harness reruns. |
| VS Code chat theme | 9 | The same stylesheet assertions failed on both commits. Both files reached the coordinator timeout with matching partial TAP. |
| VS Code document review process exit | 2 files | Both revisions printed the same passing case lists, 14 decision cases and 240 panel cases, then reached the process timeout before emitting the TAP summary. |

The historical verifier and standalone harness logs are retained under `/private/tmp/insrc-suite-exceptions.qQ2f0u`. The VS Code timeout closed its owner successfully, and the host suite resumed the unset tests in a new batch.

The completed VS Code sweep reported 115 passing files out of 126. Nine unsuccessful files match baseline case diagnostics or incomplete process-exit traces. A paired baseline replay reproduced both remaining files' partial TAP case lists. The frame-message case timed out and the coordinator interrupted the presenter case during that drain. A standalone presenter replay checks its independent deadline. Case comparison is retained in `/private/tmp/insrc-frozen-suite.auRO9I/evidence/baseline-matches-current.json`.

All 14 JetBrains Node test files passed. JetBrains Gradle completed 454 tests with three failures and one skip. Both revisions failed the same two project-open MCP registration assertions and the same shared design-review fixture lookup, at the same source locations. The Gradle output is retained in each suite's `jetbrains-gradle.log`.

The first backend batch retained a blocked owner after the bootstrap fixture exceeded the ordinary file budget. The remaining fixture exited after the coordinator returned. The scoped process identities and retained markers are recorded in `evidence/host-bootstrap-reconciliation.json` under the frozen suite root. After positive process closure, the owner moved to the recovery journal and the unset backend tests resumed. A separate bootstrap retry uses the slow profile and its own scratch directory.

The legacy launcher reused verified cached runtime and control files with the network disabled. The isolated case passed in 184 seconds under the slow profile. The ordinary build gate ran the entire bootstrap fixture file and reached its test budget. Test-only commit `4b0612cd2` makes the promotion test run just the offline case with the focused allowance. The registered T5 build gate passed all five integration tests and four acceptance checks. The isolated output is at `/private/tmp/insrc-frozen-suite.auRO9I/evidence/offline-legacy-control-focused.tap`.

On the physical Mac, the second packaged VS Code bundle attempt installed and upgraded the daemon and launched the TUI twice. Its final harness check expected the manager's fresh-install correlation for an upgrade. The two observations and the independently confirmed graceful shutdown of that disposable daemon remain under `/private/tmp/iq-tui.sfa22x/evidence-bundle-vscode-r2`. Both corrected VS Code modes passed with the durable upgrade intent, the exact predecessor and successor, graceful exit receipts and confirmed actor, daemon and transport closure. Their host evidence is under `/private/tmp/iq-tui.sfa22x/evidence-bundle-vscode-r3` and `/private/tmp/iq-tui.sfa22x/evidence-dev-vscode-r3`.

Both physical Mac JetBrains modes passed the same install, upgrade, TUI and closure checks. The four host reports are indexed by SHA-256 under `/private/tmp/iq-tui.sfa22x/desktop-host-smoke.json`. All four local cases in `scripts/__tests__/installer-exact-desktop.test.ts` passed with that evidence. The registered T4 build gate passed both named desktop tests and all four acceptance checks.

## Result

Native receipts, local promotion and the full host batches are pending.
