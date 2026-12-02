# S6 T6 VS Code installer host validation

The combined macOS ARM64 run passed 93 cases across 16 backend and VS Code test files with no failures, skips or cancellations. It used Node 22.22.1 and VS Code 1.148.0. The VS Code process installed the fixture VSIX into isolated profiles. The package verifier matched its target and each installer asset against the staging inputs.

| Check | Observed outcome |
| --- | --- |
| Install from the VS Code terminal | The shared terminal accepted native input, the owner recorded the exact completed operation and selected daemon, and the TUI ran on the same terminal device. The terminal stayed usable afterward. |
| Explicit first-install recovery | The dev fixture interrupted dependency preparation after owner admission. Explicit Retry Install completed cleanup for that operation, allocated a fresh operation, and confirmed readiness through the owner's launch correlation. |
| Startup and upgrade | Both delivery modes returned an exact startup offer. Dismissal opened no terminal. A changed offer failed before terminal consent, and a fresh accepted offer reached the original manager operation. |
| Migration and shutdown | Both fixtures retained hook ID, version and stage and retried the original blocked operation. The dev fixture completed graceful stop. The bundle fixture used confirmed immediate stop on the same live drain and verified shutdown afterward. |

The host driver uses disposable staged deliveries, an Ollama fixture endpoint, and scripted user choices. The installed control, manager, migration and daemon lifecycle paths run against the fixture's private runtime. Published release and macOS/Linux VM qualification remain with S8. Windows remains deferred.

The coordinator recorded run `45fe3318-106a-43f0-b3a4-b089b907ea0e` under `.insrc/tmp/test-harness/runs/`. Its `results.json` shows complete coverage. Its `cleanup.json` confirms closure without interruption, cancellation errors, or evidence errors. The run's actor directory is empty.
