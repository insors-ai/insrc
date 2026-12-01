# Chat storage and replay verification

The implementation candidate is `925b58370`. This follow-up verifies the existing chat source against the approved [design](LLD.md) and [plan](PLAN.md). The build and test records contain the gate results. No chat source changes were needed.

## Automated checks

- Ran 260 focused tests across the merged store, project-local store, file store and extension wiring. All passed. The gate separately checked the mapped routing, legacy compatibility, interrupted replay, lock contention, ownership and promotion-read cases.
- Verified that the scoped chat source and test files matched the candidate when running the follow-up checks. The shared branch advanced for other work during verification, so the test record's checkout commit can differ by task.

## Packaged VS Code smoke test

Built the extension from a Git archive of the candidate with its manifest regenerated from that checkout's settings catalog. Installed the VSIX in a private VS Code 1.148.0 profile, with a private display and filesystem namespace. Extension version 0.5.24. VSIX SHA-256 `9d1745bf3e70d2c8f73cb9587d04c201a94490d82469d67f7823f6058cffd3f7`.

Generated the aged `.ndjson` and `.err.log` with the candidate's session-output writer. The age sweep deleted both in a separate copy with an empty keep set. The packaged extension kept both files and the aged attachment byte-for-byte in both workspaces.

1. Seeded a retained chat in workspace A with aged output and an aged attachment. Opened B first, while A's ID was absent from the registry. Both assets kept their original contents and B did not register A's ID.
2. Made B's workspace-local directory fail verification with a Git-tracked head. Submitted a message through the packaged chat webview. Its head and transcript appeared in B's private fallback. The tracked sentinel stayed unchanged and no new workspace-local session files or sidecars appeared.
3. Verified the visible history menus in both windows. B showed only B's submitted chat. A showed only A's retained chat. That chat's output and attachment still had their original contents.

The smoke used a local provider stub to exercise saving without a live model. The recorder saved per-window assertions and packaging output in the temporary smoke workspace.
