# Exact installer qualification

The end-of-story suites use implementation commit `79eeffa8b7018649101495821aae9c952f7109d0`. The native pairs use detached commits `34cb62d161bf73381b881d53698bc4ed1791463c` and `5da4dec4b9c755c35e95c7f590c5b008f618e2b6`. The two detached revisions differ in the application and IDE release metadata so a real upgrade changes the observed package and payload identities. Their Git bundle, exact revisions and version assignments are retained under `/private/tmp/insrc-exact-freeze.aOXMLw`. The work uses local publisher and guest directories. Windows remains deferred.

## Native runs

| Target | Guest workspace | Independent process | Expected coverage |
| --- | --- | --- | --- |
| macOS ARM64 27.2.1 UTM | `/Users/insrc/iqc05` | Aqua launch agent `org.insrc.exact-native.20261205` | Native control and manual, VS Code and JetBrains install and upgrade in bundle and dev modes |
| Ubuntu ARM64 22.04.5 OrbStack | `/home/insrctest/iqc05` | Guest-local process session with private Xvfb | Same seven independent phase receipts |

Each guest stages its own predecessor and successor with Node 22.22.1 and npm 10.9.4. The macOS supervisor admits each phase with a six-hour ceiling and at least five hours fifteen minutes of remaining headroom. The coordinator uses a 40-minute build budget, an 80-minute file budget, a four-hour work budget and a separate 30-second drain. The authenticated private control channel records nested profile admission.

The macOS predecessor publisher completed. It staged a 484,734,128-byte application ZIP with SHA-256 `5daea5ff4f8318eaf6e14f9494f781031abfc3ee0f7845c96382cd9d2166cf3a`, VS Code extension 0.5.25 and JetBrains plugin 0.5.3. The pinned predecessor manifest and archive references are in its guest `component.json`.

The macOS successor publisher sealed candidate `a704628fae57b87cbcdb5b793f805011b515da18bc2ac2509f1031515a9e10ad`, including VS Code 0.5.26 and JetBrains 0.5.4. The first guest supervisor admitted the native-control row with about 360 minutes remaining. The host copy of the inventory, publisher provenance and first supervisor admission is in `/private/tmp/insrc-exact-freeze.aOXMLw/macos-candidate-evidence`.

The macOS native-control row passed in 2,322 seconds. Both native lock and atomic-replacement checks passed with the verified Node 22.22.1 and npm 10.9.4 runtime. The protected installation sentinel matched before and after. The coordinator and supervisor confirmed closure before the disposable directory was reclaimed and the manual bundle row started. Host evidence is under `macos-candidate-evidence/native-control`, with phase report SHA-256 `63dfbb6dd36086b7c0a852e80c71760ce7188ff9bd7a79c1c88a51ba10cf3e55` and exact receipt SHA-256 `c53e551907e4e38f97acd84aa6ba29735c2546159ede9b2c0e537eb6f168ab33`.

The first macOS manual bundle row failed before the shared launcher ran. macOS `script` rejected the coordinator's stdin socket with `tcgetattr/ioctl: Operation not supported on socket`. The sole terminal child exited with code 1 and its group and private transport closed. The phase's conservative daemon state remained uncertain. The guest confirmed the empty installation and scratch directories, absent endpoint, absent owned processes and open phase files, and matching protected sentinel before recovering the lease. The failed phase and separate reconciliation are under `macos-candidate-evidence/e-manual-bundle` and `macos-candidate-evidence/manual-bundle-reconciliation.json`. Its phase report SHA-256 is `987902e567a65ec37c9f435da479b1da4e0ef6629a8652b2a5fb32a827d31301`.

Commit `b12098253feb57a25762e89aa246616f3ea249d1` gives macOS `script` an anonymous pipe while keeping prompt input under the same coordinator-owned process group. The focused host regression reproduced the missing terminal and then passed alongside the other five exact manual tests. The corrected successor is frozen at `2b72d9f68cbafdf9a6f1ee22e9b882adee8204b3`. The new cycle uses each guest's verified predecessor, a newly staged successor and new phase directories. The first macOS native-control receipt remains evidence for the original successor only.

Linux startup first lacked the private `xdpyinfo` shared library and then the existing user-local Git directory on `PATH`. Both attempts ended before packaging. The first publisher run then hit the normal runtime acquisition limit on the USB-backed volume. The longer retry published the verified private runtime and then found that the copied dependency tree lacked `onnxruntime-node`. Both publisher owners confirmed closure. Linux stages the same frozen revisions after a clean dependency install from the lockfile under Node 22.22.1 and npm 10.9.4. The guest workspace retains each attempt.

The next Linux publisher run passed runtime publication and reached the payload probe, where the guest rejected a file write with `ENOSPC`. OrbStack reported 84.6 GB of machine data against the configured 80 GiB quota. The publisher closed cleanly. The retry has an 88 GiB quota for this test VM and uses the same frozen revisions and locked dependencies. The host records the quota values in `/private/tmp/insrc-exact-freeze.aOXMLw/linux-stage-quota.json`.

The 88 GiB retry wrote the 55,493-file, 2,227,879,206-byte payload probe. Its 16 admitted subprocesses, including the native dependency probe, all returned zero with closure receipts. OrbStack became unresponsive during release assembly and recovered after its kernel terminated the publisher Node process at the test machine's 8 GiB cgroup limit. The release directory was empty. The process scan and retained receipts confirmed closure before the checkout lease moved to the recovery journal. The guest retains the complete partial probe inventory and generated control assets in `publisher-oom-31201505`. The host retains the kernel events and reconciliation in `/private/tmp/insrc-exact-freeze.aOXMLw/linux-oom-recovery`. The test machine's memory allowance is now 12 GiB. The retry uses the same source revisions and application inputs.

Both guests initially returned connection refused at the local Ollama endpoint. Both now have independent user-owned Ollama 0.40.18 services bound to `127.0.0.1:11434`, with separate empty model directories. Linux reused its previously qualified release binary, SHA-256 `3f64b5190c9c7b58feefdad2846e2f157274586b2ed82b06589bd66d2b256051`. macOS downloaded the official CLI archive, verified its publisher SHA-256 `015261f434d31d7f0781f8ba6b59cc8e1f70ecb562a4e6db44dfdd5e02f7e562` before extraction, then verified the CLI signature. Its executable SHA-256 is `a7064306915e10abe1a5cc4276f0a9495f69f5d7984a80c76f005d21e0871c65`. Both guests returned the expected version. These are prerequisite services outside the candidate and the protected installation. Automatic Ollama installation retains its separate S3 evidence.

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

The completed VS Code sweep reported 115 passing files out of 126. All eleven unsuccessful files reproduced the baseline. Nine matched the original case diagnostics or incomplete process-exit traces. The review frame and presenter replays printed the same passing case lists and reached the same 10-minute timeout before the TAP summary. Both recovery scopes confirmed process closure. Case comparison is retained in `/private/tmp/insrc-frozen-suite.auRO9I/evidence/baseline-matches-current.json`.

All 14 JetBrains Node test files passed. JetBrains Gradle completed 454 tests with three failures and one skip. Both revisions failed the same two project-open MCP registration assertions and the same shared design-review fixture lookup, at the same source locations. The Gradle output is retained in each suite's `jetbrains-gradle.log`.

The first backend batch retained a blocked owner after the bootstrap fixture exceeded the ordinary file budget. The remaining fixture exited after the coordinator returned. The scoped process identities and retained markers are recorded in `evidence/host-bootstrap-reconciliation.json` under the frozen suite root. After positive process closure, the owner moved to the recovery journal and the unset backend tests resumed. All 12 cases passed in a separate bootstrap retry that used the slow profile and its own scratch directory. The retry owner confirmed closure. The original launch job had restarted after exit. The failed job was unloaded, and future invocations of the active jobs unload their own labels instead of restarting the work.

The dev payload case that reached the ordinary timeout passed in the resumed slow-profile batch. The separate dependency suite retry passed all nine cases and confirmed process closure in run `57c64004-9697-4baa-a8ce-b02e812f6de0`. The dependency integration file also reached its ordinary timeout and is running separately under the slow profile. Its original diagnostics remain in the frozen suite records.

The legacy launcher reused verified cached runtime and control files with the network disabled. The isolated case passed in 184 seconds under the slow profile. The ordinary build gate ran the entire bootstrap fixture file and reached its test budget. Test-only commit `4b0612cd2` makes the promotion test run just the offline case with the focused allowance. The registered T5 build gate passed all five integration tests and four acceptance checks. The isolated output is at `/private/tmp/insrc-frozen-suite.auRO9I/evidence/offline-legacy-control-focused.tap`.

On the physical Mac, the second packaged VS Code bundle attempt installed and upgraded the daemon and launched the TUI twice. Its final harness check expected the manager's fresh-install correlation for an upgrade. The two observations and the independently confirmed graceful shutdown of that disposable daemon remain under `/private/tmp/iq-tui.sfa22x/evidence-bundle-vscode-r2`. Both corrected VS Code modes passed with the durable upgrade intent, the exact predecessor and successor, graceful exit receipts and confirmed actor, daemon and transport closure. Their host evidence is under `/private/tmp/iq-tui.sfa22x/evidence-bundle-vscode-r3` and `/private/tmp/iq-tui.sfa22x/evidence-dev-vscode-r3`.

Both physical Mac JetBrains modes passed the same install, upgrade, TUI and closure checks. The four host reports are indexed by SHA-256 under `/private/tmp/iq-tui.sfa22x/desktop-host-smoke.json`. All four local cases in `scripts/__tests__/installer-exact-desktop.test.ts` passed with that evidence. The registered T4 build gate passed both named desktop tests and all four acceptance checks.

## Result

Native receipts, local promotion and the full host batches are pending.
