# S8 T5 packaged JetBrains host

Controlled macOS ARM64 run `c86b427a-25d3-47df-b2c2-7f62b18ff8ad` passed both
delivery modes in 9 minutes 22 seconds with IntelliJ IDEA 2024.2, build
242.20224.300, and a fixture driver compiled with Java 21. Each run loaded
plugin ZIP 0.5.2, then replaced it with 0.5.3 in the same isolated IDE
profile. Before each launch, the package verifier checked the ZIP's shared
installer resources. The running driver checked the loaded plugin version,
the verified script digest and the exact selected daemon endpoint.

| Mode | Initial ZIP SHA-256 | Updated ZIP SHA-256 | Shared script SHA-256 |
| --- | --- | --- | --- |
| Bundle | `f4c3de2b49c0012b3c5e10c9edac54a6df16fc53127ea27f856c71a1511ce19e` | `ffc1674936ede0317ef8fa779e5a98c8991dc1f5c0da74cacd1f11234297bd2a` | `4cece36245b269b4d16c0eaf2127afeca5c47cfde1bd55b1b701c81117d60663` |
| Dev | `d874997dc34eaf5aa29a25d93dd689e249cb61a8fc295562efec95ca748ef3cd` | `4c9a7fdf2879ae52c8106dbca088b968938a27f36a8c260f6369fed50aaeb7e8` | `91d0be7704d912f65ab4bdb50adcecf4c713f4e91be4c047006915672e01a690` |

The driver read the TUI output from the original native terminal widget and
verified the same PTY device and retained shell. The admitted restart stayed
active after project closure and IDE exit. The updated plugin reconnected to
the same restart operation with the new exact daemon instance. It prompted
for explicit consent for a candidate. Dismissal left the incumbent release,
ready instance, and last operation identical and opened no terminal. A later
exact offer required acceptance in the IDE and in the shared terminal.

The accepted upgrade stopped at a migration test fixture interruption. The
driver closed the project and IDE again. When reopened, the plugin retained
the operation, `migration-hook-failed`, and `graph-format@1 (run)` diagnostic.
Bundle retried `9c34ba9a-a453-4c63-b300-56da2c1326b6` and dev retried
`50737ba3-8ace-4e96-8e80-613d59181b6a`. Both reconnected to the upgraded daemon
and verified fresh start and final graceful stop. Bundle also exercised the
separately confirmed immediate action. Legacy fixture reads remained zero.

The coordinator confirmed owned-group closure. Exact endpoint paths,
package hashes, diagnostic text and operation IDs are in
`.insrc/tmp/test-harness/runs/c86b427a-25d3-47df-b2c2-7f62b18ff8ad/0-src_installer___tests___jetbrains-host-installer.test.ts.log`
with SHA-256 `ec8c0ca280c80344ba08cc067a9e8f5a0262d559971e697965fd02cff6a47fcb`.
These ZIPs include disposable fixture assets. Exact guest and release
qualification remains with T6.
