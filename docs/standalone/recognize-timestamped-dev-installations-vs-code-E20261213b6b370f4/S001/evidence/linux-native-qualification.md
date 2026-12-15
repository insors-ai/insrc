# Linux native IDE dev qualification

Both packaged dev install and upgrade scenarios passed on Ubuntu 22.04 ARM64 in OrbStack on 2026-12-15. Each IDE opened the shared installer in its native terminal and connected to the predecessor, then connected to a distinct successor instance after upgrade. Each final graceful shutdown returned a sealed exit receipt with resource ownership released. Both supervisors confirmed actor, daemon and transport closure. The protected installation sentinel matched before and after each scenario.

The sealed Linux candidate digest was `6b6b4b3085116b43bec1efbbf2c738a37e62e679167099e0b187c1b21fcb30fe`. Both runs used Node 22.22.1, npm 10.9.4 and Node ABI 127. The predecessor source was `0cb2cc7c3f44be880b68a91b0f6198c50c23bbc1`. The successor source was `14fa0ae7a1fda0b6dac45adccf727da5c4e2655e`, a private descendant with distinct daemon and IDE package versions.

| IDE | Role | Package version | Package SHA-256 | Selected directory | Ready daemon instance |
| --- | --- | --- | --- | --- | --- |
| VS Code | Predecessor | 0.5.24 | `a0211ccf2f64f4084e21592c7ffe761079e1945d64896385d8754b7c4931f459` | `daemon-202612150616` | `dab1ad14-4022-4df7-b237-2f6061fc27bc` |
| VS Code | Successor | 0.5.25 | `be743e6918c28acbdb3d263cee142b18a7d718d7b443cf028d9f31c2f25f0ef0` | `daemon-202612150638` | `44b36713-845a-4960-9fb2-1630017764ee` |
| JetBrains | Predecessor | 0.5.2 | `c59a5ac68e13933cec3216912b7332d9af9e8e3b08440164b388e78af4c86e3f` | `daemon-202612150720` | `e9d8ebcb-00c3-4f3e-80a2-6bb931fbb8b2` |
| JetBrains | Successor | 0.5.3 | `c0f510bcdae4effb65638786056b31d4a008dca224bab1f4d71995f6931d3cac` | `daemon-202612150734` | `07ebe296-d038-4d08-953e-fc0911d78cbb` |

The predecessor and successor release IDs were `dev-8d4fc9b58655ed67cc51c98027ae200179affc597bb38d35` and `dev-9a1f9128ed629f02237b83f1419fd4c8496a2a143b095e95`, respectively. VS Code verified both through Detailed Status. JetBrains verified both through its ordinary managed gateway.

| Case | Start UTC | Closure observed UTC | OrbStack | UTM | Result |
| --- | --- | --- | --- | --- | --- |
| VS Code | 05:56:18 | 06:57:00 | Running at both boundaries | Paused at both boundaries | Pass |
| JetBrains | 06:58:00 | 07:45:46 | Running at both boundaries | Paused at both boundaries | Pass |

The JetBrains case started after VS Code closure was verified. The final guest check found both exit codes at zero, both disposable workspaces removed, the shared harness lease released and the private display closed. The host observer returned a nonzero aggregate status even though both guest cases exited zero. I checked the individual exits, sealed phase receipts and graceful shutdown receipts directly.

The initial VS Code attempt failed when `npm ci` reported a registry read timeout during intermittent OrbStack guest stalls. I retained that attempt and verified closure before retrying. The successful cases used a private copy of the guest npm cache with the same lockfiles and sealed packages. I widened the VS Code terminal so the fixture could observe the TUI header. After the TUI exited in JetBrains, I reissued the shell probe in the original terminal for each phase and observed its successful execution.

| Retained evidence | SHA-256 |
| --- | --- |
| `/private/tmp/.insrc/ide-native.G5HKl2/linux-cached-vscode-dev-evidence.tar` | `8687a8c7755c0998fa32fcd91c61c7a45ec150a079eaa50a8a9174986d156a91` |
| `/private/tmp/.insrc/ide-native.G5HKl2/linux-cached-jetbrains-dev-evidence.tar` | `8271142f9efe8fea81a544faf83604c7a7471e000ec62c3e3096426fc4ca697d` |

The scratch directory also retains `vm-states.tsv`, the initial timeout logs and recovery proof, and the terminal observations.
