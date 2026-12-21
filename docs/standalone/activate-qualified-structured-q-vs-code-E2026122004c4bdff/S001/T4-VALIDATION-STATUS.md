# T4 registered validation status

Current code: `440abf528` (with initial staging implementation `69c8d908b`). Registered validation returned `passed: false` on 2026-12-21.

- All four implementation acceptance checks were accepted by the judge after correction.
- Daemon TypeScript check passed.
- All four required integration cases failed before assertions: `unshare: write failed /proc/self/uid_map: Operation not permitted`.
- The same four native cases pass from this host session, including the current-user namespace mapping pattern. This is supporting evidence, not a replacement for registered task validation.
- The daemon and session have different AppArmor labels. No security profile or policy was changed to work around the refusal.
- T4 remains unvalidated; T5–T19 have not started. T1–T3 passed registered validation.

Next operator action proposed: restart the existing installed daemon from this session so it inherits the session's existing native launch context, then retry T4 registered validation. No source installation, production migration or authoring activation is part of that restart. Obtain user confirmation before disrupting the shared daemon. The repository's hard-gate instruction requires stopping and asking when a gate cannot be satisfied; do not skip/replace these integration cases or fabricate a pass.
