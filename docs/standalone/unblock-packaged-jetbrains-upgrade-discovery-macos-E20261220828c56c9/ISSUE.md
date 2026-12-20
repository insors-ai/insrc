<!-- insrc:artifact ISSUE-828c56c9e43ec666 -->

# Unblock packaged JetBrains upgrade discovery on macOS

## Reproduction

Run the packaged JetBrains dev install and upgrade scenario on the USB-backed ARM64 macOS UTM guest. The 0.5.2 plugin installs the predecessor, displays the TUI, and connects through the ordinary gateway. When the sealed 0.5.3 plugin reopens for upgrade, the fixture reports “JetBrains installer discovery exceeded 30000 ms while waiting for upgrade selection (READY)” before it requests the offer or opens a native terminal. The independent manager inspection reports the same predecessor ready. The fixture was shut down and its lease recovered after the failure. [[c1]]

## Root cause

The exact upgrade fixture starts an additional polling loop that calls the blocking packaged inspector under the shared 30-second discovery deadline. In the same application, the managed startup service runs that packaged inspection to publish the daemon binding that the normal offer flow already uses. The fixture can therefore spend its discovery budget performing duplicate readiness observations, including packaged script verification and a subprocess whose own observation window is 15 seconds. The retained trace establishes that this extra gate failed and does not time its individual operations. [[c2]] [[c3]] [[c4]] [[c5]]

## Fix intent

Use the packaged application's verified observation of the expected predecessor and surface the last observed selection or diagnostic on failure. Preserve the end-to-end 30-second discovery bound and require the packaged notification, real native terminal, live selected-instance proof, consent and existing launch checks. Exercise the ready and wrong-selection paths in focused tests and rerun only the isolated macOS JetBrains native dev case, with authenticated predecessor-to-successor handoff and confirmed graceful teardown. [[c1]] [[c2]] [[c4]] [[c5]]

## Citations

- **[[c1]]** `doc` `docs/standalone/recognize-timestamped-dev-installations-vs-code-E20261213b6b370f4/S001/evidence/macos-native-qualification.md`
- **[[c2]]** `code` `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerHostDriver.kt:287`
- **[[c3]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerControl.kt:14`
- **[[c4]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/ManagedDaemonService.kt:142`
- **[[c5]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerUpgradeService.kt:26`
