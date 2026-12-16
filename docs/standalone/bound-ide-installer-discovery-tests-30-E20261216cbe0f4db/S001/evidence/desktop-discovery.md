# Installer discovery validation

The local JetBrains run compiled the test code, built `installerHostDriverJar`, and passed all eleven selected JUnit cases on 2026-12-16. It used the cached IntelliJ SDK and the repository’s Node 22.22.1 runtime.

```sh
./gradlew --offline --no-daemon --console=plain test \
  --tests '*InstallerHostDiscoveryTest' \
  --tests '*InstallerTerminalTest' \
  --tests '*InstallerUpgradeTest' installerHostDriverJar
```

| JetBrains suite | Passed | Failed | Skipped | SHA-256 of Gradle JUnit report |
| --- | ---: | ---: | ---: | --- |
| `InstallerHostDiscoveryTest` | 4 | 0 | 0 | `c95d56684d27d19b9ce5ea6743efe1f07b566ce8aad7b682399765e17e8aa7ea` |
| `InstallerTerminalTest` | 4 | 0 | 0 | `09709b584bda0af62ad5b8910afc7e29908b215da770e8ae4fe737190b0329bb` |
| `InstallerUpgradeTest` | 3 | 0 | 0 | `89ba2dd24ed8baea0f8106215a1f09f4c8ac55fc8d7ea285dc94ea67a39e2d24` |

The four discovery cases cover cancellation of a queued UI action before it can execute, propagation of a command failure, immediate reporting of installer rejection, and the 30-second deadline shared by offer and terminal discovery. Gradle wrote the reports under `jetbrains-plugin/build/test-results/test`.

Twenty-five focused Node tests passed, including two cases where the timer callback had not yet run when discovery passed its deadline. The runner detected a failed report while the simulated IDE stayed open. A desktop smoke probe used an isolated VS Code profile with `--enable-logging=stderr` and `--logExtensionHostCommunication`. The helpers found the exact synthetic upgrade offer and extracted the `insrc:` error from that real Electron renderer log. Its SHA-256 was `16e7c6d17bdf83a1f77cfbb1de1510c6d59e586fb1d88f45365d677442c4e664`.

A second isolated VS Code smoke probe matched the exact synthetic offer, skipped a newer unrelated notice, and accepted the visible installer offer through the packaged notification commands. Its log SHA-256 was `c40eeb977dcea42a04069824c21f2d91f4e6abf74c06c524f20bdb14eca3104e`.

The two broader packaged archive fixture cases in `scripts/__tests__/installer-exact-desktop.test.ts` failed with `Phase has no matching sentinel and positive owned closure`. Both gave the same result with the desktop driver loaded from pre-change commit `44f46b768`. Native installer qualification on the USB-backed VMs remains pending.
