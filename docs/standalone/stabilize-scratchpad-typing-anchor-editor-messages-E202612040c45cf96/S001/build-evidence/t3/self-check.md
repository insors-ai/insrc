# Task 3 self-check

Extends the existing private recovery owner with immutable version-prefixed base/frame files. V1 filenames and discovery remain compatible. Header and frame names bind URI/origin/epoch and content hashes; closed parsers bind base, codec, pane and contiguous sequences. Changed frames alone are written per edit. Base names are cached, and per-frame base checks read file metadata without serializing or hashing the whole base again.

Shared publication reuses private exclusive/no-follow temporary files, file fsync, atomic rename and directory fsync. Sequence and byte accounting advance only after successful durable publication. Existing corrupt or conflicting immutable targets are retained, never overwritten. Duplicate receipts require the matching file, while IO failure or discovered corruption invalidates the in-memory head. Release waits behind admitted writes and drops memory only. No cancellation is tied to a closed pane.

The original base and all frames remain while later edits exist. Whole-epoch clear requires exact latest coverage and a native-only callback verifying applied source and closed old-epoch ownership; no message claim authorizes cleanup. Task5 must provide that callback and epoch rollover, and wire release on detach. No automatic source application, replay or cleanup is activated here.

Explicit discovery bounds file size and total physical/canonical epoch bytes before collecting frames. UTF8 decoding is fatal. Gaps, malformed/nonregular files, unsupported versions and incompatible fingerprints yield retained diagnostics. An actual bundled pre-change v1 reader discovers and discards its original Markdown record while leaving v2/v3 files untouched.

Three focused files pass in owned run 9440ef60-d461-4710-8fb1-df8073902d31 with confirmed child closure, and strict production host/browser typechecks pass. New tests cover a real 1MiB immutable base, sync-delayed receipts/release, independent origins and store instances, stale/current coverage, duplicate/gap/bounds refusal, open/write/file-sync/rename/directory-sync failure, corrupted/oversized/gapped/symlinked records, unsafe roots and immutable targets, future-version retention, and a manually injected over-budget recovery epoch. Existing v1 recovery and renderer journal tests pass unchanged.

Limits: storage qualification on this host only. Configured-worker replay, native proof ownership, lifecycle UI and production deferred capture remain later tasks; no package installation or native crash-restart qualification is claimed.
