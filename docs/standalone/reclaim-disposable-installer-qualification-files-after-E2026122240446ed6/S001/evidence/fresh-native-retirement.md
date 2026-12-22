# Native qualification workspace retirement

Both guests ran the exact manual bundle `native-control` scenario against a
fresh candidate sealed locally from `e48821c11bb14a3665e5e444c73a0728ed05ba36`.
They used the candidate's pinned Node 22.22.1 and npm 10.9.4. The source bundle
digest was `09f848923ee915bd7e1a44293e3a488e18434ce1ffa5ba39a337370a00bda618`.
The scenario verified OS lock release on owned fixture exit and atomic
replacement at controlled interruption points.

The candidate kept the independently pinned daemon predecessor at
`0cb2cc7c3f44be880b68a91b0f6198c50c23bbc1`. The first macOS packaging attempt
rejected the matching predecessor and successor VS Code versions. These native
control runs used the publisher's existing configuration for a candidate with no
predecessor IDE archives. IDE upgrades and the rest of the S8 matrix remain
separate qualification work.

## macOS UTM

- Baseline `macos-27.2.1-utm-observed`, native ARM64 on APFS.
- Candidate `446cfc6957ea7048379be96a05e2b6a27d4709adbde3cb845a46ea5a87f8eef4`.
- Coordinator `1508795d-cab4-4048-a530-f3b13571a26e`, exact phase
  `4eecaad3-2274-4f7a-8464-36dc18e8e4cc`.
- The initial supervisor attempt stopped at the Git checkout check before phase
  admission. The supported supervisor retry used the same sealed candidate
  after a fresh successful checkout check. The rebuilt control binary matched
  the sealed binding byte for byte.
- The successful supervisor ran from 18:42:05 to 19:08:50 UTC on 2026-12-22.
  The phase and both selected tests passed, owner closure was confirmed, and
  the retirement marker was bound to phase report SHA-256
  `0c1d0214f0841dc82c787eec5204e109baf4bc10ea4b0d63e0dcbf9aa7b6a008`.
- The runner verified the workspace directory was empty, the protected
  installation sentinel was unchanged, and replay returned the original
  passing outcome.

## Linux OrbStack

- Baseline `ubuntu-22.04.5-orbstack-observed`, native ARM64 on Btrfs.
- Candidate `44323353d99951cc3095dcd9e2ec78432038204a3ed0955ac10b2d1965928f04`.
- Coordinator `0ee05115-4ed2-4245-a1be-eaf341faa8c1`, exact phase
  `ead6ff71-2f8f-4be8-9b60-bd7ae2b37a0c`.
- Linux packaging started at 19:09:17 UTC on 2026-12-22 after macOS finished,
  its evidence was archived, and UTM was confirmed paused. The Linux supervisor
  ran from 19:39:49 to 20:00:58 UTC.
- The phase and both selected tests passed, owner closure was confirmed, and
  the retirement marker was bound to phase report SHA-256
  `5925f9c36ee8a4a1c8c14d49429f93c67203535b79789aab36d913c07a2d038b`.
- The runner verified the workspace directory was empty, the protected
  installation sentinel was unchanged, and replay returned the original
  passing outcome. OrbStack stopped and UTM resumed after Linux closure
  and evidence capture.

## Storage and retained evidence

| Guest | Reserve (KiB) | Free before (KiB) | Free after (KiB) | Net free change (KiB) | Retired entries | Regular-file bytes in inventory |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| macOS UTM | 15,728,640 | 18,880,076 | 18,830,124 | −49,952 | 6,165 | 184,767,384 |
| Linux OrbStack | 8,388,608 | 10,014,696 | 10,289,668 | +274,972 | 6,165 | 193,709,638 |

The before and after measurements are guest volume totals taken immediately
before supervision and after the first successful retirement. The inventory
totals are logical regular-file bytes by path. Both guests met their original
reserves at admission.

The local archive `inplace-e48821c11.hElk3hfX-native` contains the
`mac-primary-evidence.tar`, `mac-outcome-evidence.tar`,
`linux-primary-evidence.tar`, and `linux-outcome-evidence.tar` receipts,
owner journals, workspace inventories, retirement markers, free-space
readings and replay logs. The host verified report and owner-journal digests
against their bound receipts after transfer. The same macOS run separately
verified the evidence for the three original outcomes, confirmed the outcome
files were byte-for-byte unchanged, and preflighted the next legacy phase. See
[legacy replay evidence](legacy-replay.md).
