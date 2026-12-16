# Installer discovery validation

The local JetBrains run compiled the test code, built `installerHostDriverJar`, and passed all twelve selected JUnit cases on 2026-12-16. It used the cached IntelliJ SDK and the repository’s Node 22.22.1 runtime.

```sh
./gradlew --offline --no-daemon --console=plain test \
  --tests '*InstallerHostDiscoveryTest' \
  --tests '*InstallerTerminalTest' \
  --tests '*InstallerUpgradeTest' installerHostDriverJar
```

| JetBrains suite | Passed | Failed | Skipped | SHA-256 of Gradle JUnit report |
| --- | ---: | ---: | ---: | --- |
| `InstallerHostDiscoveryTest` | 5 | 0 | 0 | `8d3d595ffcae87e8fec6932e84d0eff885145e807c707ee2a74ea66a35714621` |
| `InstallerTerminalTest` | 4 | 0 | 0 | `f1c5ab48ad08208c0b7ad97d283221c674ae8bd8cc9a0a4d04b84dc9d26cb37b` |
| `InstallerUpgradeTest` | 3 | 0 | 0 | `403dc8f3f29f8ed09440ad28042c4b0b287eeaadbfc817d6b996491ec7fe4aae` |

The five discovery cases cover cancellation of a queued UI action before it can execute, propagation of a command failure, immediate reporting of installer rejection, including the informational busy response, and the 30-second deadline shared by offer and terminal discovery. Gradle wrote the reports under `jetbrains-plugin/build/test-results/test`.

Twenty-six focused Node tests passed, including three cases where the timer callback had not yet run when discovery passed its deadline. A log read that finishes after the deadline cannot dispatch the notification action. The runner detected a failed report while the simulated IDE stayed open. A desktop smoke probe used an isolated VS Code profile with `--enable-logging=stderr` and `--logExtensionHostCommunication`. The helpers found the exact synthetic upgrade offer and extracted the `insrc:` error from that real Electron renderer log. Its SHA-256 was `16e7c6d17bdf83a1f77cfbb1de1510c6d59e586fb1d88f45365d677442c4e664`.

A second isolated VS Code smoke probe matched the exact synthetic offer, skipped a newer unrelated notice, and accepted the visible installer offer through the packaged notification commands. Its log SHA-256 was `c40eeb977dcea42a04069824c21f2d91f4e6abf74c06c524f20bdb14eca3104e`.

The two broader packaged archive fixture cases in `scripts/__tests__/installer-exact-desktop.test.ts` failed with `Phase has no matching sentinel and positive owned closure`. Both gave the same result with the desktop driver loaded from pre-change commit `44f46b768`. Native installer qualification on the USB-backed VMs remains pending.
