# Distribute the Intel macOS LanceDB binding separately

Research attachment for [Support insrc on Intel macOS](ISSUE.md), `ISSUE-3f2788efc2c14c4a`.

## Proposal

Build the `darwin-x64` Node addon from a pinned LanceDB revision and publish it as a versioned tarball on a release host, such as GitHub Releases. Keep the LanceDB JS package in the insrc payload. For an Intel macOS install, the release descriptor would identify the matching addon by URL, byte count, and SHA-256 under the existing release trust model. The installer would download and verify the addon during staging, place it where the LanceDB loader expects it, then run the private Node runtime probe before activating the release.

Retain the verified addon with its installed release so startup and rollback can use the correct version without downloading it again. If a download or verification fails, leave the current installation active. Apple Silicon and Linux can continue to use their existing dependency paths.

An alternative is to publish the addon under a scope insrc controls and use an npm alias for `@lancedb/lancedb-darwin-x64`. That would simplify source installs. The current packager includes installed production dependencies in the payload, so keeping the addon outside the installer still requires an explicit staging path. [npm package aliases](https://docs.npmjs.com/cli/using-npm/package-spec/) · [LanceDB Intel build discussion](https://github.com/lancedb/lancedb/pull/4765)

## Intel Sequoia proof of concept

- Built the LanceDB `v0.40.0` Node addon as an x86-64 Mach-O binary and loaded it under Node `22.22.1`.
- Created a table, verified a vector search, and reopened the database with both rows intact.
- Passed 134 of 142 project-memory tests with the test binding, compared with 77 of 142 before it was supplied. Six failures involved packaged consumers. In a separate two-test run, a temporary package under the expected npm name loaded successfully and the native-store qualification test passed. The crash-replay test timed out at its `accepted` checkpoint.

## Qualification before release

1. Produce a release-mode addon from the exact source revision and record its toolchain, architecture, and digest. Tie it to the matching LanceDB JS package version.
2. Exercise a clean Intel Sequoia install with the separate download. Verify that the packaged consumer can load LanceDB under the installer’s private Node runtime and that daemon start, status, and stop work.
3. Pass the packaged-consumer and crash-replay tests. Exercise upgrade and rollback with two versions of the addon, and verify that missing or invalid downloads leave the active release usable.
