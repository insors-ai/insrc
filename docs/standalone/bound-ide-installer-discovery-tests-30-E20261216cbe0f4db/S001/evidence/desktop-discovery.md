# Installer discovery validation

The local JetBrains run compiled the test code, built `installerHostDriverJar`, and passed all thirteen selected JUnit cases on 2026-12-16. It used the cached IntelliJ SDK and the repository’s Node 22.22.1 runtime.

```sh
./gradlew --offline --no-daemon --console=plain test \
  --tests '*InstallerHostDiscoveryTest' \
  --tests '*InstallerTerminalTest' \
  --tests '*InstallerUpgradeTest' installerHostDriverJar
```

| JetBrains suite | Passed | Failed | Skipped | SHA-256 of Gradle JUnit report |
| --- | ---: | ---: | ---: | --- |
| `InstallerHostDiscoveryTest` | 6 | 0 | 0 | `ecbeb0e37efd4ece576528103cb4ca6170f2fc37a1e08690a405d55e2253ba20` |
| `InstallerTerminalTest` | 4 | 0 | 0 | `3e8cf447d75d3707adbe9f545b6dc2a4493ad30c8387f03a2c8932ccadf8de81` |
| `InstallerUpgradeTest` | 3 | 0 | 0 | `1d2fa98a25dbf8fa178ee146995d115d76867287621277426995f33418704f54` |

The six discovery cases cover cancellation of a queued UI action, propagation of a command failure, and the deadline shared by offer and terminal discovery. They also cover rejection warnings, the informational busy response, and the terminal-unavailable dialog. The retry paths share one discovery deadline from observing eligibility through opening the installer terminal. Gradle wrote the reports under `jetbrains-plugin/build/test-results/test`.

Thirty focused Node tests passed. They cover deadline enforcement when timer callbacks are delayed, a new terminal while the command and renderer log are still pending, and a renderer-log error with its discovery stage and cause. They also cover stalled extension activation, a notification list command that overruns the deadline, and UTF-8 request and reply markers split across reads. The runner detected a failed report and included its installer notification while the simulated IDE stayed open. A desktop smoke probe used an isolated VS Code profile with `--enable-logging=stderr` and `--logExtensionHostCommunication`. The helpers found the exact synthetic upgrade offer and extracted the `insrc:` error from that real Electron renderer log. Its SHA-256 was `16e7c6d17bdf83a1f77cfbb1de1510c6d59e586fb1d88f45365d677442c4e664`.

A second isolated VS Code smoke probe matched the exact synthetic offer, skipped a newer unrelated notice, and accepted the visible installer offer through the packaged notification commands. Its log SHA-256 was `c40eeb977dcea42a04069824c21f2d91f4e6abf74c06c524f20bdb14eca3104e`. A replay of the recorded request and reply lines verified that the observer recovers the original pending offer once the unrelated notice closes.

The predecessor Detailed Status observation has a 30-second budget. The focused gateway test held the command promise open and verified that observation still returns a timeout and restores the socket observer. The successor check uses the scenario readiness budget.

An isolated VS Code run with an older actionable notification confirmed that the notification list accepts the observed exact upgrade offer and leaves the older action untouched. The probe used the same discovery helper and separate workbench commands as the exact fixture. Its log SHA-256 was `27f92d4f57907ea0d77bdee3e1c481be7468169a5fc9966008aacd53998db955`.

The two broader packaged archive fixture cases in `scripts/__tests__/installer-exact-desktop.test.ts` failed with `Phase has no matching sentinel and positive owned closure`. Both gave the same result with the desktop driver loaded from pre-change commit `44f46b768`. Native installer qualification on the USB-backed VMs remains pending.
