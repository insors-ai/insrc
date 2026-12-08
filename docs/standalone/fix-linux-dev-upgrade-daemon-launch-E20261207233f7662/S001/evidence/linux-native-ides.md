# Linux native IDE dev upgrade validation

Both packaged IDEs completed an install and a dev upgrade on the OrbStack Ubuntu 22.04.5 ARM64 guest. Both runs used candidate seal `f7c82941625ff3281bb4564d709f801976a417b0638ad9226ec2467d6c764152` with Node 22.22.1, npm 10.9.4, and ABI 127. Each IDE installed source commit `3d7866a8090a610a3998488f21fd8754f8dba190`, then upgraded to `a90adf0977c6a89b921eedfb2dd2fca3380414f2`.

| Planned live check | Packaged versions | Exact run | Receipt SHA-256 | Referenced files verified |
| --- | --- | --- | --- | ---: |
| exact Linux VS Code dev successor activates in the native terminal | 0.5.25 → 0.5.26 | `59ea0b4d-d13f-4abf-9320-9af1ac0e7dce` | `771bf6bc8cbd18077a134596af4f6ca6f347db0e9d613523a3d2e56540b472bc` | 33 |
| exact Linux JetBrains dev successor activates in the native terminal | 0.5.3 → 0.5.4 | `334461b5-ef9f-4557-9429-1ccfd15efc8c` | `a5477eeaa9cf4470cc02c4958b302649abb43e48e93681c48587901fd9cf7ae2` | 39 |

The native terminals recorded consent and displayed the installed TUI on both releases. The released manager verified the source and runtime on each transition. The JetBrains driver also witnessed its ordinary gateway reconnect to the ready successor. The VS Code fixture used manager inspection for readiness. Each case captured the predecessor's graceful exit during upgrade and the successor's graceful exit at the final stop. Both supervisors confirmed closure of the owned process groups and transport before the deadline. Both protected installation fingerprints matched before and after. The broker retained distinct `slow-vm` observations for the terminal, manager, lifetime wrapper, and dev preparation on each side of the transition.

## Ordinary VS Code gateway observation

A separate native VS Code session ran the sealed successor VSIX 0.5.26 during manual dev run `68f179c7-6f9e-4e85-b6ff-f39b3349ea5d`. That run used the same Linux candidate, source revisions, and runtime as the VS Code native-terminal case. The observer invoked `insrc.status.detailed` and recorded the ordinary `daemon.status` reply through the production gateway on each side of the upgrade. It forwarded the requests and replies unchanged. The editor extension host remained PID 68017 across both observations.

| Daemon | Instance | Socket inode | Successful request | Observed at UTC |
| --- | --- | ---: | ---: | --- |
| Predecessor | `1dae9d8d-dde3-4dba-a03e-e3a3e01dba82` | 7323564 | 1 | 13:31:26.407 |
| Successor | `b0249470-53e3-4f27-ab7c-69c64e0f4c65` | 7476375 | 350 | 15:00:12.964 |

Both responses came from the same installation socket path. The private identity record and actual socket inode matched before and after each response. The native observer exited successfully. Its result SHA-256 is `2cd3bc019779d50787bc83fe8f99e3e1735e742b99868ef749921c221795a474`. The archive entry `lifetime-admission/linux/broker-timing-vscode-gateway-observation` includes the verified VSIX digest, observer source, replies, and result.

## Terminal and retry evidence

The JetBrains terminal checks used the isolated desktop's original install and upgrade shells on `/dev/pts/1` and `/dev/pts/2`. The operator typed the shell check through each terminal. The driver retained the install marker before it awaited the upgrade marker, and the archive holds screenshots and shell identities for both observations.

Previous VS Code attempts ended during insufficient guest storage and a guest shutdown preceding a host reboot. The first JetBrains dev attempt after the reboot stopped during `npm ci` with a network read timeout, before the predecessor daemon launched. The retry seeded the isolated JetBrains npm cache with 644 tarballs verified against the two immutable lockfiles. The retry ran the packaged installer and source build with those verified cache entries. The failed receipts and their lease recovery records remain in the archive.

The qualification archive indexes the two exact passes under `lifetime-admission/linux/broker-timing-vscode-dev-post-reboot` and `lifetime-admission/linux/broker-timing-jetbrains-dev-network-retry`. The JetBrains terminal observations are under `lifetime-admission/linux/broker-timing-jetbrains-dev-network-retry-shells`. The interruption records include `lifetime-admission/linux/broker-timing-vscode-reboot-interruption` and `lifetime-admission/linux/broker-timing-jetbrains-dev-npm-interruption`.
