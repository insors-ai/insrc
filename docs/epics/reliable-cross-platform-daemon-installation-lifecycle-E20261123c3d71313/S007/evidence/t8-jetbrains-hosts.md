# S7 T8 JetBrains host validation

The test installs the target-matched plugin ZIP and a separate test driver into disposable IntelliJ IDEA profiles. It uses the SDK's bundled Java runtime and boot classpath from `product-info.json`. The runtime validates the packaged script, its exact target, and the shared control digests. Release and runtime bytes are staged locally for this fixture. Published downloads and full VM release qualification remain in S8.

## Observed macOS ARM64 evidence

The bundle fixture ran on IntelliJ IDEA Community 2024.2, build 242.20224.300. A Ctrl+C cancellation opened no TUI. A successful install launched the selected release's TUI on the same terminal device and left the original shell usable. The managed gateway reached the selected alternate fixture home while a legacy fixture socket was listening. The first IDE closed the test project and then exited with restart `ccda941e-17fb-4069-b19d-a370def40da9` in its graceful quiescing phase. The original owner completed the same restart and published a new ready incarnation before the second IDE opened. On reopen, the driver observed the matching result and a transient upgrade lookup failure followed by the exact replacement offer.

The dev host run passed. The owner recorded an interrupted first install, and the IDE's Retry Install performed cleanup and reached readiness under the fresh operation `eeb97e19-9edb-4cbf-bb2f-7f489dd1f520`. The original terminal hosted the TUI and retained its interactive shell. Restart `920c4e9b-f26e-4e5e-98b2-e9589190f18f` completed after project close and IDE exit, and the second process observed it without replay. A transient lookup failed before publishing the exact dev offer. The accepted upgrade blocked at the fixture migration, and Retry Migration recovered `6e1f7d01-0a35-4a1f-a6d1-dad560fd1d14`. The same home then completed graceful stop, a fresh start, and a final stop. Native immediate proof was present. The dev run exercised graceful completion and verified that the fixture daemons, IDE profiles, and files were cleaned up.

The refreshed bundle host run passed. Restart `ee7d903b-0fe4-468d-b24f-8491148ce556` completed after the original IDE exited. Startup retried a transient offer error, and the accepted offer named `fixture-b`. Retry Migration completed original operation `e221f98b-4862-4921-8ae4-8be2732435a7`. The separately confirmed immediate override joined graceful drain `f14495f1-8456-4025-8ce2-900326b5715e`. The driver declined the first confirmation, verified that the same drain remained active, accepted the second, observed the owner record the stopped result, and then verified a fresh start and final stop. The test runner confirmed fixture cleanup and no ordinary gateway calls to the listening legacy fixture.

## Linux ARM64 host

After the USB disk was reconnected, OrbStack booted `insrc-s3-ollama-arm64` from `/Volumes/VM DISK/OrbStack`. The guest ran Ubuntu 22.04.5 LTS on ARM64. The backend built with Node 22.22.1 and npm 10.9.4. The test used the checksum-verified Linux ARM64 IntelliJ IDEA Community 2024.2 distribution, build 242.20224.300, with its bundled JetBrains Runtime. It compiled the plugin offline against that SDK and ran as the unprivileged guest account on a private Xvfb display.

The first launch failed during fixture creation because the guest mounted `/tmp` as tmpfs and the installer rejected it as a control filesystem. The retry used a private `TMPDIR` on the guest's Btrfs root volume. The fixture kept the shipped filesystem checks and lifecycle deadlines.

Runtime staging took about 11½ minutes on the USB-backed volume. The initial Linux bundle run reached its 12-minute test wrapper deadline during plugin packaging. The package was built and verified, but the minimal guest also lacked `unzip`. The repeat used a private copy of `unzip` from Ubuntu's package archive and a 30-minute outer scenario deadline on Linux. The packaging and IDE process bounds and the shipped installer operation limits stayed at their original values.

The next bundle run loaded both plugins and stopped at IntelliJ's first-run agreement dialog before the project driver could start. A JVM thread dump identified the dialog in the IDE bootstrap. The Linux fixture now supplies a synthetic test document to its disposable JVM. No agreement state is recorded in the guest's normal IDE settings.

Concurrent bundle and dev retries each reached the 10-minute runtime acquisition limit before opening IntelliJ. The serial retry admitted the existing `slow-vm` profile in the Node test process for runtime staging. IntelliJ cleared the agreement screen and then stalled in first-run settings import because the isolated user's `.config/JetBrains` directory was absent. The fixture now creates that empty directory before startup.

The repeat copied the sealed, already staged Node runtime into each new fixture home. The test verified the seed and resolved each copy through the normal pinned runtime verifier. The packaged IDE and its Terminal-launched installer and daemon used the normal production policy.

The bundle scenario passed in 5 minutes 29 seconds. Ctrl+C cancelled the first install with no TUI. A fresh installation then started `fixture-a`, opened the TUI on the same terminal device, and left the shell usable. The ordinary gateway reconnected to the managed home while the legacy socket was listening. Restart `843800d3-1d90-45f7-b4ca-6f4eac4c99fc` completed after the first IDE exited and was observed after reopening. A transient startup lookup failure preceded the exact `fixture-b` offer. Retry Migration completed the same blocked operation, `b801068a-2816-4800-b964-f4181661e64d`, and the driver verified graceful stop, fresh start, and a final stop. The owner exposed no immediate-stop proof on this target, and the runner confirmed cleanup.

The dev scenario passed in 6 minutes 7 seconds. The interrupted first install opened no TUI. Retry Install cleaned up and completed a fresh operation, `3d31798c-094b-4e5d-9750-ce69086123b2`, with the TUI on the original terminal and the shell usable afterward. Restart `0e0c5c5e-40a6-48c8-92d7-8496a09bd787` completed across project close and IDE exit. Startup retried a transient lookup before offering the exact dev candidate `dev-2e750a2320aa599b68659859aa0fda76aa2750aff2814dc4`. Retry Migration recovered operation `8551cbdc-79b7-4bb6-a06f-c126d15fca8b`. The driver verified graceful stop, fresh start, final stop, and no immediate-stop proof. Both successful runs confirmed closure of the disposable IDE profiles and daemon leases, with zero ordinary gateway reads at the legacy fixture. The raw TAP logs are in the guest's `~/s7-linux-host/evidence/jetbrains-linux-{bundle,dev}.log`.

After both runs, the guest had no fixture daemon, IDE, display, or test runner processes. OrbStack confirmed the guest was stopped. Earlier failed fixture homes were retained on the USB disk for diagnosis.

## Fixture recovery and cleanup

Launching the Gradle-transformed macOS native IDE executable failed signature validation on its extracted `Info.plist`. The fixture now starts the same SDK using its packaged Java runtime and boot metadata. The first reload check also exposed an early fixture cleanup that stopped the IDE process group after the IDE exited. The fixture now retains its group handle while the admitted owner finishes and verifies lease release before final cleanup. Failed fixture homes remain available as diagnostic evidence.

## Test commands

```bash
node --import tsx --test src/installer/__tests__/jetbrains-host-installer.test.ts
```

For a Linux IDE with a graphical display, set `INSRC_JETBRAINS_TEST_HOME` to the local IntelliJ IDEA distribution root. Use a `TMPDIR` on an installer-supported local filesystem and put `unzip` on `PATH`. To reuse a sealed runtime from a prior Linux ARM64 fixture, set `INSRC_JETBRAINS_TEST_RUNTIME_HOME` to that fixture's installation home. The controller, application homes, project, and IDE settings all belong to the disposable fixture.

## Full-suite findings

The scoped JetBrains installer sweep passed all 21 cases. It covers both archive formats, ordinary IPC with Terminal disabled, installer control, startup coordination, alternate-home client rebinding, terminal behavior, exact offers, and lifecycle operations.

The first full JetBrains sweep ran 452 tests. Three lifecycle fixture tests required the Node executable that the focused bridge supplied. The fixture now resolves Node from the development PATH when the bridge override is absent. The corrected sweep recorded 448 passed, three failed, and one skipped. Two `ProjectOpenWiringTest` assertions expected `node` for the legacy registration even though the branch already used `/bin/bash` before S7. `ArtifactContentTest` used a design-review fixture path absent from the same pre-S7 tree.

| Backend run | Coverage | Outcome |
| --- | --- | --- |
| `eb115f6c-fe8d-4fa3-9e30-cd1399f81bee` | 586 of 1,459 files recorded, 35 non-passing | `duckdb-pool.test.ts` timed out after its assertions had reported. A fixture import cleanup during the run also triggered the source-drift guard. |
| `2cdc0985-654a-4b76-804d-f1f5f75f01cc` | One file recorded | `duckdb-pool.test.ts` passed the isolated recheck with a 30-second file budget. |
| `043214c1-d3e1-4434-963a-70a90138986b` | 357 of 1,459 files recorded, 15 non-passing | On unchanged source, `feedback-wiring.test.ts` reported both cases passing but did not exit within its ten-minute file budget. The harness stopped admitting files and cancelled the remaining active reader. |

The backend harness reported zero retained actors, cancellation errors, or evidence errors for all three runs. Each run's `results.json` and per-file logs are in `.insrc/tmp/test-harness/runs/<run-id>/`. The macOS and Linux host scenarios passed. T8 remains open for the incomplete backend sweep and the three full JetBrains failures.

## Checks after the critical review

The Node 22.22.1 typecheck and all ten focused test entries passed. The regressions cover an open Connections panel reloading the registry across daemon restart, retirement of a stale MCP registration while preserving unrelated entries, a repeat presentation after an upgrade handoff fails, and capped diagnostics that remain readable after the observer closes. The diagnostic check verified that a new observer left the active spool in place and removed it after the manager streams closed. The committed sequence and component diagrams now describe the POSIX flow and their HTML rendered in Chromium.

The packaged macOS ARM64 host rerun passed both modes in 8 minutes 22 seconds. Bundle restart `fd5b6b50-dc53-48ad-8d58-782f44d7cc80` and dev restart `4c4a819e-9a7a-4f97-9af9-037602085ee5` each completed across IDE exit and were reconciled after reopening with the capped writer in use. Both scenarios verified native Terminal handoff, the exact upgrade and migration retry, and final cleanup. The bundle scenario also verified the separately confirmed immediate override. The Linux host and full-suite results above are from before the review fixes.

## Validation of `75230aa68`

The post-fix Linux ARM64 backend built from the committed tree with Node 22.22.1. Both packaged IntelliJ scenarios passed in the USB-backed OrbStack guest. The bundle run took 7 minutes 18 seconds and reconciled restart `94a77280-a173-46c6-a67c-eeea39b9a2ff`. The dev run took 6 minutes 4 seconds and reconciled restart `50b98c98-85fa-426e-8264-e28dc771cf66`. Both completed migration retry, verified graceful stop and fresh start, and left no fixture daemons, IDEs, or sockets. The guest was stopped afterward. Guest TAP logs are in `~/s7-linux-host/evidence/review-75230aa68/`.

The full JetBrains suite ran 454 tests with 450 passes, three failures, and one skip. The failures repeated the two legacy `ProjectOpenWiringTest` assertions that expected `node` instead of `/bin/bash` and the `ArtifactContentTest` case whose historical design-review fixture is absent. The skipped case was `S7LiveRenderTest`. The Gradle log and XML reports are under `/tmp/insrc-s7-final-validation.BSnTD245/`.

The full backend run `0cfc3ec2-feed-4665-bd98-295f5d63667a` selected 1,459 files. `pipeline-outcome.test.ts` reached the ten-minute file limit, and the coordinator interrupted `schema-migrations.test.ts` before closing the run. The previously timed-out `feedback-wiring.test.ts` passed. The next run repeated the interrupted file successfully and continued from the remaining selection.

| Backend run | Recorded files | Outcome |
| --- | ---: | --- |
| `0cfc3ec2-feed-4665-bd98-295f5d63667a` | 355 | 340 passed, 13 failed, one timed out, and one interrupted. Cleanup confirmed by the coordinator. |
| `3f217f75-cc0d-4c49-a1db-60c71b4f8bfb` | 50 | 44 passed, four failed, `draft-test-routes.test.ts` timed out after two passing assertions, and `driver-field-audit.test.ts` was interrupted. The search guard and filter fixtures failed to observe the full index in progress. Cleanup confirmed by the coordinator. |
| `91a9924c-288d-4883-aef3-c3cb4d612967` | 29 | 27 passed and two failed in the recorded results, including the Oracle listener's missing `FREEPDB1` service. Stopping the relaunch supervisor also interrupted this coordinator. The Redis and MongoDB probe process then exited. The remaining driver-audit test group was confirmed from its open run log and stopped. The matching checkout lease was recovered after both groups had exited. |

Across the three runs, the backend recorded 432 distinct file outcomes after excluding interrupted readers that had no final result. Of those, 411 passed, 19 failed, and two timed out. At that point, 1,027 files still lacked a final coordinator result. Per-file output is retained under `.insrc/tmp/test-harness/runs/<run-id>/`.

The `s7/t8` gate recorded all six named integration subjects passing. Its own macOS bundle and dev host run exited successfully, along with archive parity, the Terminal-disabled gateway, and client rebinding. The MCP client's five-minute wait expired while the daemon continued to run the cases. The daemon wrote the completed record to [TESTS.md](../TESTS.md#t8), where the full-suite smoke result keeps T8 failed. The backend test lease was cleared and the gate's disposable IDE profiles were closed.

## Batched backend completion on `8d9ce9169`

The 1,027 outstanding files were run in 27 batches on the macOS ARM64 host using Node 22.22.1. Ordinary files used the coordinator's ten-minute limit. Installer files used the documented 40-minute limit. An installer timeout interrupted one reader and prevented 14 more files from starting. The final batch recovered all 15 file outcomes. Five Gradle bridge files that had been grouped with the shared tests were rechecked serially. The serial results are the recorded outcomes for those files.

| Selection | Passed | Failed | Timed out | Total |
| --- | ---: | ---: | ---: | ---: |
| Outstanding files | 963 | 59 | 5 | 1,027 |
| Entire backend selection, including the earlier three runs | 1,374 | 78 | 7 | 1,459 |

| Timed-out file from the batches | Last evidence | Coordinator run |
| --- | --- | --- |
| `driver-field-audit.test.ts` | The connection source inventory disagreed with its baseline. The file stayed open after its cases reported. | `34cce446-97e0-4b7e-96c6-9d9fe7942e87` |
| `session-resources.test.ts` | Ten cases passed. The file stayed open without a final TAP summary. | `ea76c915-b160-493e-973e-7b00e72ccd6f` |
| `worker-stores.test.ts` | The worker could not resolve `src/config/store.js`. The coordinator timed out while waiting for the file to close. | `75605dbc-f9eb-47ca-8980-aa4beb4a8687` |
| `ollama-recovery.test.ts` | Seventeen cases reported passing before the 40-minute file limit. | `555ad417-ff03-4418-95b4-f36a2a97250c` |
| `journal-recovery-durable.test.ts` | All five cases reported passing. The file stayed open without a final TAP summary. | `b771a255-ab17-4e7b-b3c9-75d8aed8d8f4` |

The packaged macOS VS Code and JetBrains host tests passed. The serial Gradle recheck (`2b0ed69e-382b-4265-819b-e74a3cff0752`) recorded four passing files and one compatibility fixture failure. The fixture expected 13 `UnixSocketDaemonRpcParseTest` cases, and JUnit reported 14 with zero failures. The qualification budget fixture also failed because it omitted `lifecycle.shutdownMs`, and the production peers fixture failed because it omitted `inspectImmediate`.

The batch ledger and consolidated failure list are in `/tmp/insrc-s7-remaining-batches.Ee4WJSa9/final-results.json` and `/tmp/insrc-s7-remaining-batches.Ee4WJSa9/non-passing.md`. The coordinator confirmed cleanup for each batch and the serial recheck. All selected files now have a recorded outcome. The backend sweep and T8 validation remain failed.

The user approved closing S7 with an explicit override for the failed T8 full-suite result. On 2026-12-04 the workflow recorded the override on `BUILD-c3d71313f34bce71-s7` and completed `STORY-c3d71313f34bce71-s7`. T8's recorded test result remains failed.
