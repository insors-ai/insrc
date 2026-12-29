# macOS exact installer timing qualification

The isolated manual bundle install and upgrade passed on the SSD-backed UTM guest on 2026-12-29. The guest ran macOS 27.2.1 on native ARM64 with Node 22.22.1 and npm 10.9.4. The Linux guest was stopped during this run.

| Evidence binding | Value |
| --- | --- |
| Scenario | `install-upgrade / bundle / manual` |
| Run | `699fd1af-e024-4b43-8197-d2b0e1b3a226` |
| Installation | `qualification-699fd1af` |
| Sealed candidate SHA-256 | `2fada077d7c10c64df73da6652f094d95b32761f742d4f9fba875d1fabab9276` |
| Target baseline | `darwin-arm64 / macos-27.2.1-utm-observed` |
| Admitted native phase | 07:20:03 to 07:52:17 UTC |

| Endpoint | Sealed release | Source commit | Operation | Daemon instance | PID | Effective profile | Verification | Shutdown |
| --- | --- | --- | --- | --- | ---: | --- | ---: | ---: |
| Predecessor | `qualification-timing-before` | `6949e5fa4d39188882fc8193812c8121c063d53c` | `initial-install` | `4f6723a3-119f-41ce-80b9-0524ed942f30` | 8826 | `slow-vm` | 480,000 ms | 480,000 ms |
| Successor | `qualification-timing-after` | `1c8c444dfc4ee0326eeb873405db104a4a0dfa95` | `selected-upgrade` | `87f9d063-1919-4b69-a1bb-da5b9f4bdc3d` | 9815 | `slow-vm` | 480,000 ms | 480,000 ms |

The installed manager inspected both daemons while they were live. Its release, instance, and operation IDs matched the process-local observations in `exact-private-child-timing.json`. The upgrade shutdown receipt bound to the predecessor instance and the final graceful stop receipt bound to the successor instance. Both receipts confirmed resource ownership release.

The supervisor returned exit code 0. The phase confirmed closure of the daemon, owned actors, and private transport. The retirement journal confirmed disposal of the test installation. The protected installation sentinel was identical before and after the run. The evidence audit verified 28 receipt references against their recorded sizes and SHA-256 digests and validated the owner closure and retirement records.

The [native evidence archive](</Volumes/VM SSD/Qualification/macos-exact-timing.2NeLFmNC/native-evidence.tar>) contains the sealed inventory, native phase and owner receipts, both installed manager inspections, shutdown records, timing evidence, and retirement journal. The archive SHA-256 is `8701b0b1f49856e8c381ac0ee28b3b11b925146f9aafbefb9c3c83427c9eb871`. Historical candidate records retain their original attribution.
