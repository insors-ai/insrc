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
| `InstallerHostDiscoveryTest` | 3 | 0 | 0 | `58a8884498fff059a1f46087ec6a6d63ddf7a9b5af9f0972eb8a1d1392427ea9` |
| `InstallerTerminalTest` | 4 | 0 | 0 | `1c3edf5da5f25d96b91f024b8a401ca8742e80d605198a2750bf44d62ccc6b92` |
| `InstallerUpgradeTest` | 3 | 0 | 0 | `dceda71de93d537b379d9b1510cb0f705f2dabb67b88b432fda01fabeee972b2` |

The three discovery cases cover cancellation of a queued UI action before it can execute, propagation of a command failure, and the 30-second deadline shared by offer and terminal discovery. Gradle wrote the reports under `jetbrains-plugin/build/test-results/test`.

Sixteen focused Node tests passed. A desktop smoke probe used an isolated VS Code profile and `--enable-logging=stderr`. The helper extracted the synthetic `insrc:` error from the real Electron renderer log. Its SHA-256 was `657eed1593e2b973a8bf81f0cd97f10e2d78c9bf6c82feacb31a5b75fd23566b`.

The two broader packaged archive fixture cases in `scripts/__tests__/installer-exact-desktop.test.ts` failed with `Phase has no matching sentinel and positive owned closure`. Both gave the same result with the desktop driver loaded from pre-change commit `44f46b768`. Native installer qualification on the USB-backed VMs remains pending.
