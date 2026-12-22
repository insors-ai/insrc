# T4 registered validation status

Current code: `440abf528` (with initial staging implementation `69c8d908b`). Registered validation returned **`passed: true`** on 2026-12-21 after the explicitly authorized restart. The earlier failed runs below remain historical evidence.

- All four implementation acceptance checks were accepted by the judge after correction.
- Daemon TypeScript check passed.
- All four required integration cases failed before assertions: `unshare: write failed /proc/self/uid_map: Operation not permitted`.
- The same four native cases pass from this host session, including the current-user namespace mapping pattern. This is supporting evidence, not a replacement for registered task validation.
- The daemon and session have different AppArmor labels. No security profile or policy was changed to work around the refusal.
- The earlier run left T4 unvalidated. After restart, all four daemon integration cases and the daemon TypeScript check passed; the judge accepted all implementation checks. T1–T4 now have passing registered validation.

The user explicitly authorized the proposed restart. Existing installed daemon shutdown was clean (`forced: false`); new PID1989045 inherited `vscode (unconfined)` and responded to health checks. No source installation, security policy/profile change, production migration or authoring activation occurred. The original namespace tests ran unchanged and passed in the daemon's runner. Test evidence: `/tmp/insrc-validate-output/vscode-plugin_src_chat___tests___qa-generation-stage.test.ts.1797844270646.1989045.tap`; runtime3633ms, TypeScript15341ms. Do not bypass this gate in future launch contexts.
