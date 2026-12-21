# S1 T17 post-merge evidence

The source candidate for these runs is `47b5d7fa5559cd520a84870412a6be95c362f412`.

- Linux built the candidate and passed all 130 selected native, packaging and WSL regression cases with zero skips. [Linux build](linux-build.log) · [TAP](linux-native.tap)
- The affected Windows controller check removed one required result from an isolated copy of the previous 70-case export. The controller refused confirmation even with matching updated export digests. [Probe](required-result-omission.ps1) · [Result](local-omission.json)
- Windows cold-built the exact candidate with the owned runtime and measured 185 artifacts and 682 packages with no unavailable entries. The candidate was enrolled and the update to the live Windows profile was recorded. [Cold build](windows-cold-build.json) · [Inventory](windows-candidate-inventory.json.gz) · [Enrollment](windows-enrollment.json) · [Profile comparison](windows-profile-comparison.json)
- Sequence 26 produced no final receipt. C: reported zero free bytes. After reclaiming closed caches, the DiskPart request returned canceled. [Run result](windows-sequence26-result.json) · [Free space](windows-disk-exhaustion.json) · [Cache recovery](windows-cache-recovery.json) · [Compaction result](windows-compaction-result.json)
- The initial macOS run with the pinned Node archive recorded 40 passes and one shell test failure, with zero skips and confirmed process cleanup. The candidate archive SHA-256 is `cfb35038f9254e0dd04983cb5b31a06502e8e2c9f3216bc6239d6fee9643ac6e`. [macOS run](macos-qualified/run.log) · [Results](macos-qualified/results.json) · [Cleanup](macos-qualified/cleanup.json)
- An isolated macOS rerun reproduced the same fresh-install failure. The installer subprocess returned a null exit status where the test expected zero. The other three cases passed and coordinator cleanup was confirmed. [Isolated results](macos-shell-retry/results.json) · [Cleanup](macos-shell-retry/cleanup.json)
