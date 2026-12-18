# macOS native IDE dev qualification

VS Code passed packaged dev install and upgrade on the ARM64 macOS 27.2.1 UTM guest on 2026-12-18. JetBrains passed packaged dev install and connected to the predecessor through its ordinary gateway. Its upgrade stopped at the 30-second discovery deadline while waiting for the packaged candidate's installation inspection to return `READY`. The upgrade offer and terminal were never reached. The macOS qualification remains incomplete.

Both cases used the six-hour slow-VM supervisor, Node 22.22.1, npm 10.9.4 and Node ABI 127. The sealed candidate digest was `4e00f5842cecd62f7cbbe4bb2a57b0e7362e205e5680f16fa30b7947ef09ed10`. The predecessor source was `0cb2cc7c3f44be880b68a91b0f6198c50c23bbc1`. The successor source was `64572ca779788155f9fe96b77b75bbe26d857115`, a private descendant of `a070e63bc` with only daemon and IDE package version bumps. The predecessor and successor release IDs were `dev-dab1785891b1c37a3c6b8cd588f1ab890e7bbbd758b0efd6` and `dev-0823b35f7cc91bc96793cd14a04ae2e720916494fc6dafa1`.

| IDE | Role | Package | Package SHA-256 | Selected directory | Ready daemon instance |
| --- | --- | --- | --- | --- | --- |
| VS Code | Predecessor | 0.5.24 | `9cf9434266744804312ade1df0602188c3882b260f58bb8c91c84249e2129afe` | `daemon-202612181133` | `6e4ee91a-d7d2-4db3-bec7-02b007da5bc8` |
| VS Code | Successor | 0.5.25 | `0d5e83352c27d62df592211bbd1d1594fee39f81c8554cd17a69b606e01cd7ff` | `daemon-202612181226` | `648b36bb-2ddb-45de-b664-93611a7ef472` |
| JetBrains | Predecessor | 0.5.2 | `6d9ecf994b7811fefc51952b37e9f738fca4182be3f046a45204b663a083ef11` | `daemon-202612181500` | `d70ab103-6221-4a68-9311-a0a6a4e32638` |
| JetBrains | Successor package loaded | 0.5.3 | `438c21a6fa2580d0afa4b59d0dd550bdc45178725033a7a1f467517626a0edcb` | — | — |

| Case | Launch UTC | Outcome observed UTC | OrbStack | UTM | Result |
| --- | --- | --- | --- | --- | --- |
| VS Code | 11:00:47 | 13:59:11 | Stopped at both boundaries | Running at both boundaries | Pass |
| JetBrains | 14:24:26 | 15:32:14 | Stopped at both boundaries | Running at both boundaries | Fail |

VS Code opened the original native terminal and displayed the TUI after consent in both phases. Detailed Status confirmed the distinct instances. The harness sealed the predecessor cutover and final graceful shutdown receipts, confirmed actor and transport closure, and observed matching protection sentinels. I checked the 36 phase evidence hashes and 35 qualification receipt evidence hashes in the archive. The VS Code fixture was removed before JetBrains started.

JetBrains displayed the TUI after consent and connected to the predecessor. The packaged 0.5.3 plugin then loaded, and the fixture timed out during its `upgrade selection (READY)` inspection. The retained manager inspection reported the predecessor ready. The logs do not identify the slow inspection substep. The failed supervisor run confirmed actor and qualification transport closure and left the live predecessor's checkout lease blocked. I used its installed manager to request graceful IPC shutdown for the verified instance, validated the sealed resource-release receipt, confirmed the endpoint and daemon process group had closed, matched all seven actor admission and disposal records, and recovered the matching lease at 15:35:26 UTC. The failure and fixture were retained.

Before the admitted VS Code run, a cold checkout check exceeded the 30-second preflight budget, an initial retry reused an existing cycle marker, and the guest fell below the 15 GiB reserve. I warmed the checkout, used a fresh cycle, and reclaimed an older closed fixture after verifying its archive. The final runs used the existing preflight and discovery budgets.

| Retained evidence | SHA-256 |
| --- | --- |
| `/private/tmp/.insrc/macos-qualification.rNbiqX/mac-vscode-dev-evidence.tar` | `4baeff16e4c3b87042d3bab98769d88b739ba3f09c87a82fcd7466f424196348` |
| `/private/tmp/.insrc/macos-qualification.rNbiqX/mac-jetbrains-dev-failed-evidence.tar` | `fdf3fffb9c4cf796cbe78ac30edf47bc1ae0ba5ac7d35b0f1410e57b91954b5a` |

The same scratch directory retains `vm-states.tsv`, `mac-jetbrains-graceful-recovery.json`, `mac-jetbrains-lease-recovery.json`, and records of preflight retries.
