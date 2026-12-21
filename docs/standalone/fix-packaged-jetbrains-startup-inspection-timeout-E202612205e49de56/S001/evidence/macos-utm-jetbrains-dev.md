# macOS UTM packaged JetBrains dev qualification

The native harness passed the packaged dev install and upgrade in the isolated ARM64 macOS 27.2.1 UTM guest. The test opened the exact successor offer and its native terminal within the shared 30-second deadline. The successor showed its TUI in that terminal and became ready through the ordinary JetBrains gateway. The harness confirmed graceful exits and resource closure. The initial T3 workflow gate failed on the predecessor identity requirement in revision 1 of the plan. Revision 2 accepts the fresh-predecessor scenario exercised in this run.

## Sealed inputs

Candidate `9cd554454e8b9cad3344a4731ad1a02c907e37dfc85cc8e838821d396a1bddaa` used Node 22.22.1, npm 10.9.4 and ABI 127. The runtime archive SHA-256 was `679ad4966339e4ef4900f57996714864e4211b898825bb840c3086c419fbcef2`.

| Role | Source | JetBrains version | Package SHA-256 |
| --- | --- | --- | --- |
| Predecessor | `0cb2cc7c3f44be880b68a91b0f6198c50c23bbc1` | 0.5.2 | `6d9ecf994b7811fefc51952b37e9f738fca4182be3f046a45204b663a083ef11` |
| Successor | `307e1d38e495891a73164e6350d8ee15898b0377` | 0.5.3 | `9eaca2763f23198a425b5ab8ecd2a8acb9750db8b71b59b7e4e1a8308e056b2d` |

The predecessor package is byte-identical to the prior run. The frozen successor adds the same five private qualification version bumps to `94f82b4d5`, which contains the bounded verifier and the test driver's timing capture. The 16 related JetBrains cases passed again after recompiling the timed driver.

The guest used USB-backed APFS and the existing `slow-vm` profile. UTM was running and OrbStack was stopped at all recorded samples from staging through teardown. The qualification recorded 20,468,912,128 guest bytes available before install and 12,844,191,744 bytes after the final stop. The external disk had 11,054,956,544 bytes available at the native launch boundary and 6,741,381,120 bytes at the end. I archived the previous closed fixture before freeing its 4 GiB in the guest. Only publisher scratch used a private 2 GiB RAM volume, which was ejected after sealing. The guest rejected the first Git transfer because its prerequisite was absent. I rebuilt the transfer from the confirmed common commit and retained the same successor source and case.

## Native results

The supervisor ran from 07:29:54 to 09:20:22 UTC on 2026-12-21 and exited 0. The phase used run `6bcc642e-4879-4dbd-8d39-c534cb166a2b`. The installer sessions took approximately 63m 33s for the predecessor and 40m 54s for the upgrade, including preparation and build. The final graceful stop took 49.5 seconds.

| Native desktop milestone | Predecessor install | Successor upgrade |
| --- | ---: | ---: |
| Startup selection | 0.124 s | 14.073 s |
| Exact upgrade offer | | 23.517 s |
| Original installer terminal captured | 1.928 s | 27.808 s |

The durations are cumulative from the host driver's discovery start. The upgrade used the new packaged inspector with the manager installed from predecessor source `0cb2cc7c3f44be880b68a91b0f6198c50c23bbc1`. The inspector produced the verified READY state under the plugin's shipped 15-second subprocess limit. The driver's startup selection duration measures when its own observation completed. The original failed run reached 30 seconds without a selection and recorded `installer-observation-timeout`.

Warm probes after graceful stop used the packaged successor script, verified from its JetBrains JAR, and the exact selected manager. They returned `stopped` for the successor in 11.998 seconds and 2.400 seconds, respectively. The prior warm stopped probes on the predecessor took 8.742 and 1.780 seconds. Those measurements came from different selected managers and VM loads. The native startup and terminal deadlines determine this qualification result.

The predecessor reached READY as `9b464d16-1608-4bd0-991d-b55886746dd9` in `daemon-202612210802`. The successor reached READY as `c9f33ff5-512a-4955-b27e-6135a5f8fee4` in `daemon-202612210836`. Both packaged desktop reports recorded consent, TUI display and ordinary gateway connection. The symlink selected the successor. The retirement record for the predecessor directory was still `pending` at the final observation, and that directory remained present.

The upgrade and final-stop receipts set `resourceOwnershipReleased` to true for their respective exact instances. Their SHA-256 digests are `e28d6b02928253a7c4f596e898b519c418de709b2ec2b2ff21566e8f0ef100b9` and `055e3fb1460369dc51299bc7663c0a284798449ec8aabe1ff4625fa844813a38`. The supervisor and phase reports confirmed daemon, actor and private delivery transport closure. The protected-host sentinel matched and the guest had no active checkout lease or fixture daemon socket.

All 42 phase and 41 exact receipt evidence references matched their lengths and SHA-256 digests. The native evidence archive digest is `537a56e65e27552e96b2996582d1e6cd48ff36e642a4575c274b3af8fbc149a8`. The archive, package plan, VM and storage observations, closure checks, and warm timing logs are retained in `/Users/subhagho/work/projects/insors/.insrc-qualification-archives/jetbrains-macos-20261221`.

## T3 workflow disposition

The approved plan requires the installed predecessor from the failed run. I archived and removed its closed `ide20-jb` fixture to reclaim space, then ran the fresh install-and-upgrade scenario under `ide21-jb`. That setup preserved the sealed package, source commit and byte-identical `manager.mjs` with SHA-256 `7cac553f89a6500e86a62a2448ade11961ca5b80875ff338ff90d71e880e8fe8`. It produced a different managed release, directory identity and native control binary. The prior directory inode is gone, and restoring its stored files would create a different inode.

| Failed-run predecessor | Passing-run predecessor |
| --- | --- |
| `daemon-202612200909`, inode `8169343` | `daemon-202612210802`, inode `8403208` |
| Inventory `e10993fdd602c8394e4f45dd594f01ccafd17ee76422ecfb79207dbbec3304a3` | Inventory `2f803894d876fa9f2ba1439f6528501da8357c1b960393344756d1852eb6a6e9` |
| Native control `d45eb8ee44ef3f587dc8c8bc2fee122d86cff7af0921faa2f06075faf3ed2b56` | Native control `ba14ede3e3237eb13ca50cdf00ab4d70151a9e0c0645b12f2a8c4625360fbe4f` |

The first workflow verdict confirmed the recorded inputs and timings and failed the predecessor identity check under revision 1.

## Evidence against approved plan revision 2

Revision 2 of `PLAN-5e49de56a1b71e1f-s1`, approved on 2026-12-21, allows a fresh installation of the same sealed predecessor package and source commit. The archive recheck confirmed that the predecessor package digest and source commit match the approved pins. The fresh predecessor's release, directory, inventory and native control digests are recorded above. The exact live instance observed in the predecessor terminal matches the predecessor graceful-exit receipt. The distinct successor observed through the gateway matches the final-stop receipt. The independently sealed archive, 42 phase references and 41 exact receipt references were reverified for this submission. The archived run supplies the native qualification evidence for the revised gate.
