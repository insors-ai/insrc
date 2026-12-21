# Packaged installer discovery regressions

Source `cef983e6d` on macOS ARM64. The host used the pinned Node 22.22.1 and npm 10.9.4.

```sh
npm test -- --concurrency=2 src/installer/__tests__/canonical-installer-discovery.test.ts src/installer/__tests__/runtime-install.test.ts
```

| Backend suite | Passed | Evidence |
| --- | ---: | --- |
| Canonical installer discovery | 7 | Verified bundle and dev selection against the exact daemon, malformed or cancelled inspector I/O, and live drain proof through the installed control path. |
| Runtime publication | 12 | Verified durable protection, offline reuse, and retention of root and verifier close uncertainty. |

Coordinator run `167c5a96-6c63-4368-b0c4-f2edb79cde61` exited 0. It confirmed closure in its default `legacy` mode with no cancellation or evidence errors and released the checkout lease. The run has both complete TAP logs and 11 child close journal entries. The canonical file took 237 seconds and the runtime file took 509 seconds while run in parallel.

```sh
cd jetbrains-plugin
./gradlew --offline --no-daemon test --rerun --tests '*InstallerHostDiscoveryTest' --tests '*InstallerTerminalTest' --tests '*InstallerUpgradeTest' installerHostDriverJar --rerun
```

Gradle 8.10.2 with JDK 21 completed the build and exited 0. JUnit reported 9 discovery, 4 terminal and 3 upgrade passes with zero failures, errors or skips. The driver JAR was rebuilt with SHA-256 `385706e458813bf3b3184c1e8409e9b577147a6f1e37f485e46faf83007c9e0c`. The installed controller still applies its 15-second inspection limit. The host driver shares one 30-second deadline across startup selection, successor offer and new terminal capture. Neither path changed in `cef983e6d`.

The full backend logs, coordinator results, Gradle log, JUnit XML and driver digest are retained in `/Users/subhagho/work/projects/insors/.insrc-qualification-archives/jetbrains-macos-20261221`.

The first workflow review pointed out that the existing dev case checked selection under the compatibility layout. The added POSIX case independently proves `ready` for a `daemon-YYYYMMddHHmm` installation with the selected alias, a private prepared version binding and the exact live daemon identity. The same case replaces the returned instance with a foreign one and requires `uncertain`. It passed in coordinator run `d54369fc-4dc2-4345-8eb6-f08f1c5769c2`, which confirmed closure and released the checkout lease. The test-only change does not affect the packaged product or invalidate the earlier runtime and JetBrains results.

```sh
npm test -- --test-name-pattern='canonical POSIX discovery binds readiness to the selected timestamped dev version' src/installer/__tests__/canonical-installer-discovery.test.ts
```
