# macOS JetBrains discovery rerun

The packaged JetBrains dev install passed on ARM64 macOS 27.2.1 in UTM on 2026-12-20. The patched test fixture then reached the 30-second upgrade deadline with the plugin's startup state reporting `installer-observation-timeout`. JetBrains did not offer the upgrade or open its native terminal. The packaged upgrade remains unqualified.

The publisher sealed candidate `49502993c11f9cf7686da9adec3a510785c0204dd2c1c11fab4393d4534ec692` with Node 22.22.1, npm 10.9.4 and ABI 127. The predecessor source was `0cb2cc7c3f44be880b68a91b0f6198c50c23bbc1`. The successor `784343184a123dcbf50abe59fcf0bd52ab42805c` includes fixture fix `1b1ed8ed9` and the private qualification package version bumps.

| Role | JetBrains plugin | Package SHA-256 |
| --- | --- | --- |
| Predecessor | 0.5.2 | `6d9ecf994b7811fefc51952b37e9f738fca4182be3f046a45204b663a083ef11` |
| Successor package loaded | 0.5.3 | `cd25b1301932d7cd8667e3465bfe5866ea540cf8aa6c4ab7d32a3581b413d1f5` |

The native case started at 08:39:45 UTC and the host observed failure at 09:47:27 UTC. OrbStack was stopped at both boundaries and during the run. The predecessor `dev-99a4b725ac4ee4ecbb94fdfc74ab8723acd0cfa527cb7638` displayed its TUI after consent and the plugin connected to instance `eeaede98-2436-4150-a915-75123a0f07c0` through its ordinary gateway.

The successor launch reported `status=null, release=null, diagnostic=installer-observation-timeout` while waiting for `upgrade selection (READY)`. The diagnostic comes from the JetBrains installer's child observation timeout, which defaults to 15 seconds. After IDEA exited and while the same predecessor was still running, a read-only invocation of the sealed shell inspection completed in 8.534 seconds and direct installed-manager inspection in 1.803 seconds. Both returned the exact ready instance. These warm measurements do not identify the slow substep during IDE startup. The shell's packaged discovery verifies the selected installation before invoking the installed manager, which runs its own selected-control and runtime verification.

The harness closed its actors and private qualification transport and retained the blocked checkout lease because the predecessor remained running. At 09:49:57 UTC the installed manager confirmed graceful shutdown. I verified the sealed resource-release receipt `5afd1927d6c3297b9120f658d0b496f9bb3f7c051f477cf4aad3214abaf928d3`, absence of the daemon socket and exact process group, all seven harness child records, and recovery of the matching lease.

The first publisher attempt hit the 40-minute runtime acquisition limit on USB-backed scratch. The retry used a private 2 GiB APFS RAM volume for publisher scratch while keeping the checkout and release outputs on USB. The installer scenario used the regular USB-backed guest filesystem and the existing slow-VM profile. I moved the closed prior JetBrains fixture to a verified host archive before reclaiming its guest space.

The native archive SHA-256 is `5200acaf02a5fe2b8c1524c1639f2df8c9425f08df3c70d9870f8618bcd25148`. All 26 phase evidence hashes and 25 qualification receipt evidence hashes matched. The archive, VM state log, read-only timing probes and cleanup records are retained in `/Users/subhagho/work/projects/insors/.insrc-qualification-archives/jetbrains-macos-20261220`.
