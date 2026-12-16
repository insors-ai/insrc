# Installer discovery validation

The local JetBrains run compiled the test code, built `installerHostDriverJar`, and passed all fourteen selected JUnit cases on 2026-12-16. It used the cached IntelliJ SDK and the repository’s Node 22.22.1 runtime.

```sh
./gradlew --offline --no-daemon --console=plain test \
  --tests '*InstallerHostDiscoveryTest' \
  --tests '*InstallerTerminalTest' \
  --tests '*InstallerUpgradeTest' installerHostDriverJar
```

| JetBrains suite | Passed | Failed | Skipped | SHA-256 of Gradle JUnit report |
| --- | ---: | ---: | ---: | --- |
| `InstallerHostDiscoveryTest` | 7 | 0 | 0 | `e707a9198b98d874158c028c16bec2c0e883aee5d0978ecb70fd7ffce6058853` |
| `InstallerTerminalTest` | 4 | 0 | 0 | `8712824f7288a8c1ecf26bbee9b63b22a5bf40cece8d0447132a2989a3be723d` |
| `InstallerUpgradeTest` | 3 | 0 | 0 | `85bb40ef7c361565110103e631ff4f6e99360e36d654f63d0a594e16a1bd7861` |

The seven discovery cases cover cancellation of a queued UI action, propagation of a command failure, and the deadline shared by offer and terminal discovery. They also cover rejection warnings, the informational busy response, the terminal-unavailable dialog, and selection of the newly opened installer tab during discovery. The retry paths share one discovery deadline from observing eligibility through opening the installer terminal. Upgrade refresh dispatch, discovery progress writes, and prompt-baseline reads use the same deadline as offer lookup. Gradle wrote the reports under `jetbrains-plugin/build/test-results/test`.

Thirty-seven focused Node tests passed. A deadline exhausted during initial observation prevents the installer command from being dispatched. They cover deadline enforcement when timer callbacks are delayed, a new terminal while the command and renderer log are still pending, and a renderer-log error with its discovery stage and cause. They also cover stalled extension activation, a notification list command that overruns the deadline, UTF-8 request and reply markers split across reads, terminal requests with delayed or missing renderer acknowledgement, and a terminal that closes during handoff. The runner preserved the failed discovery stage and installer notification both while the simulated IDE stayed open and when the editor exited before the watcher read the report. The watcher lets the editor complete normal shutdown after a post-discovery failure. A desktop smoke probe used an isolated VS Code profile with `--enable-logging=stderr` and `--logExtensionHostCommunication`. The helpers found the exact synthetic upgrade offer and extracted the `insrc:` error from that real Electron renderer log. Its SHA-256 was `16e7c6d17bdf83a1f77cfbb1de1510c6d59e586fb1d88f45365d677442c4e664`.

A second isolated VS Code smoke probe matched the exact synthetic offer, skipped a newer unrelated notice, and accepted the visible installer offer through the packaged notification commands. Its log SHA-256 was `c40eeb977dcea42a04069824c21f2d91f4e6abf74c06c524f20bdb14eca3104e`. A replay of the recorded request and reply lines verified the pending offer can be observed while other notifications are shown or dismissed.

The predecessor Detailed Status observation has a 30-second budget. The focused gateway test held the command promise open and verified that observation still returns a timeout and restores the socket observer. The successor check uses the scenario readiness budget. The older desktop fixtures also bound predecessor and connection discovery. The VS Code preflight regression verifies that timeout aborts its pending inspection.

The editor-exit regression uses a failed VS Code report without embedded notifications and checks that the relevant installer notification is read from the renderer log. The renderer-log tests also cover the packaged command’s “The selected insrc installation is current.” response.

An isolated VS Code run used the exact fixture’s discovery and renderer helpers to click the target offer while an older and a newer actionable notification were present. Both unrelated actions remained untouched. Its log SHA-256 was `204d86cb09577893387c66e0a2047adc7ad55edee862de3b5bbda20de6b8c140`. Renderer access uses the disposable upgrade window’s loopback port, allocated by Electron for that run.

A follow-up smoke test used the same offer driver, started a real shell terminal, and checked that the test received VS Code’s open event after terminal creation was requested. The discovery helper returned that acknowledged terminal. Its log SHA-256 was `0829d90769fcdc7873646bcfb4b091e24491128c49caff27844c83fb53660d72`.

A separate pass of the renderer smoke verified that the renderer refused an expired exact offer action before accepting the offer within a valid deadline. The renderer uses its monotonic clock for this decision. Its log SHA-256 was `5357490b87f4debc9e2a6e94c20c2c2991725bd592e2e90d5f20b43fc5c3053e`.

The two broader packaged archive fixture cases in `scripts/__tests__/installer-exact-desktop.test.ts` failed with `Phase has no matching sentinel and positive owned closure`. Both gave the same result with the desktop driver loaded from pre-change commit `44f46b768`. Native installer qualification on the USB-backed VMs remains pending.
