# S8 T4 packaged VS Code host

Controlled macOS ARM64 run `1fae39c9-443a-408c-9466-9521eebd1ec7` passed
all six cases with VS Code 1.149.0. It installed VSIX versions 0.5.24 and
0.5.25 into the same disposable profile for each mode. Each running extension
verified the installed shared script and exact selected IPC endpoint. Both
first installs entered the TUI on the original native terminal and left its
shell usable.

| Mode | Initial VSIX SHA-256 | Updated VSIX SHA-256 | Exact restart retained across editor exit |
| --- | --- | --- | --- |
| Bundle | `fd59d2638e18d9fee3f394894175bc779e0344c1a136312441e1f3b7854cfc29` | `ce54b8105756ee54849498c0c39b8b996d1f0d16fbf72e8d200422dd0f0bd424` | `718fa2cf-4948-4402-b558-53bc0e122766` |
| Dev | `3922ac76ad25b2fc3bba143686221ed2bd96124eea8c8362ad3b32f77d503830` | `ed8a75a6f2832a57193697b82dea781745ad0229dac1388431f8c07f9729db07` | `0afbb02e-a573-44ef-9575-37ab78254e6c` |

Both package versions contained the same verified fixture installer script,
SHA-256 `0f272415eb07bacd55b09160d4900abdfc2429c7b7666591cb7ea661c3a44885`.
The independent restart owner stayed active with its lease held after the editor
process exited. The updated extension reopened the profile, reconnected to the
new daemon instance for that same operation, and prompted for the exact upgrade.
Decline left the selected release, instance and last operation identical and
opened no terminal. The fixtures retained stale-offer and blocked migration
diagnostics. Explicit acceptance and retry reached the exact upgraded daemon.
Dev also verified interrupted first-install recovery and graceful stop. Bundle
verified native immediate override during the same graceful stop operation.

The initial run `d5ce54ab-4685-444b-912a-65d2a08d6ac3` reached same-terminal TUI
and graceful quiescence, then the editor wrapper timed out waiting for Electron's
inherited pipes. Both surrounding control and terminal files passed. The process
runner now confirms editor exit before owner reconciliation and retains the
fixture handles for final cleanup. Both test runs confirmed owned-group closure.

The passing TAP log retains package identities, endpoint addresses, operation
and hook diagnostics, and the selected release evidence. It is at
`.insrc/tmp/test-harness/runs/1fae39c9-443a-408c-9466-9521eebd1ec7/0-src_installer___tests___vscode-host-installer.test.ts.log`
with SHA-256 `ea088eca4fee887054af226c61ccf71ed8dc228ff56f3858faea4cfdc8fc5a85`.
These VSIX builds contain controlled fixture assets. T6 owns exact candidate
packages and guest qualification.

## Visible output and diagnostic reopening recheck

Owned run `3d6e315d-5ab3-4196-998c-a9d32a693d24` passed all six cases again.
The disposable VS Code driver captured the TUI output from the actual native
terminal output event for the original `Terminal` object in each mode. The
fixture printed `Insrc fixture TUI ready for <exact selected release>` after
readiness and independently verified the same device as the original shell.

The updated editor then exited with a blocked migration. A third editor
process reused the same updated package and same profile. Its activation
status displayed the original operation ID, `migration-hook-failed`, and
`graph-format v1 (run)` for bundle operation
`c6f8f8b2-f77b-4181-a669-e7c7b3cf047f` and dev operation
`49f7c2da-ee95-4e3a-8211-eab2eb0dca5b`. Both reopened editors retried the
same operation, observed a new exact daemon instance, and reconnected before
the final stop. The replay confirmed owned-group closure. Its TAP log records
the package digests and the rendered diagnostic with SHA-256
`7ba8abb9e19996843f15c2d03364506ba3e8fcc1fd963b189a7eb6902de0e117`.
