# Installer discovery validation

The local JetBrains run compiled the test code, built `installerHostDriverJar`, and passed all ten selected JUnit cases on 2026-12-16. It used the cached IntelliJ SDK and the repository’s Node 22.22.1 runtime.

```sh
./gradlew --offline --no-daemon --console=plain test \
  --tests '*InstallerHostDiscoveryTest' \
  --tests '*InstallerTerminalTest' \
  --tests '*InstallerUpgradeTest' installerHostDriverJar
```

| JetBrains suite | Passed | Failed | Skipped | SHA-256 of Gradle JUnit report |
| --- | ---: | ---: | ---: | --- |
| `InstallerHostDiscoveryTest` | 3 | 0 | 0 | `d48c99a4687236033e435b7219a21d1787435dcae28df60a8fba8438c71007c0` |
| `InstallerTerminalTest` | 4 | 0 | 0 | `63b192f7f0960622bce349439a2fe11c0baf312ced2e8a9d0b5a23dcad1ab5a5` |
| `InstallerUpgradeTest` | 3 | 0 | 0 | `d95e47156f1038ec813d53de5aac33f8b21ffd5bd289ab32fc6b458dd68057b8` |

The three discovery cases cover cancellation of a queued UI action before it can execute, propagation of a command failure, and the 30-second deadline shared by offer and terminal discovery. Gradle wrote the reports under `jetbrains-plugin/build/test-results/test`.

Twenty-three focused Node tests passed. The runner detected a failed report while the simulated IDE stayed open. A desktop smoke probe used an isolated VS Code profile with `--enable-logging=stderr` and `--logExtensionHostCommunication`. The helpers found the exact synthetic upgrade offer and extracted the `insrc:` error from that real Electron renderer log. Its SHA-256 was `16e7c6d17bdf83a1f77cfbb1de1510c6d59e586fb1d88f45365d677442c4e664`.

The two broader packaged archive fixture cases in `scripts/__tests__/installer-exact-desktop.test.ts` failed with `Phase has no matching sentinel and positive owned closure`. Both gave the same result with the desktop driver loaded from pre-change commit `44f46b768`. Native installer qualification on the USB-backed VMs remains pending.
