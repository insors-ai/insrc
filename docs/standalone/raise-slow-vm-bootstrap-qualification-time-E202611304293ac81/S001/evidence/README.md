# Slow-VM bootstrap timing validation

The corrected source is `e49e298ffdf23dd9cf29394e69333310d869c159`. The trusted slow profile allows 80 minutes
per coordinator test file and bootstrap case, with three hours for the
enclosing native command. Its whole-run work and cleanup caps, normal profile,
manager and runtime budgets, and explicit deadline overrides retain their
existing values.

The host ran the existing policy, coordinator scope, production deadline and
CI containment checks on Node 22.22.1. All 13 cases passed across four files.
The owned coordinator closed and released its lease. The host and guest used
the same build-input fingerprint.

UTM macOS ARM64 ran the two real bootstrap cases selected by the native
qualifier. The retained harness used the new three-hour child ceiling and the
guest used the trusted slow profile. Both cases passed. Publication, helper
exit and fresh manager-lock acquisition took 39 minutes 28 seconds.
Cancellation took 41 seconds. This successful replay landed just under the
former per-case timeout. The original foreground SSH and guest supervisor
exited zero, all 10 coordinator command identities reconciled, and the guest
was stopped after confirmed cleanup.

[UTM audit](utm-bootstrap-audit.json) pins the source, fingerprints, selected
budgets, TAP counts and durations. The raw archives preserve the input
selection, source build output fingerprints, TAP and original owner closure.
This issue validation covers bootstrap timing. The runtime foundation's full
T10 native qualification remains a separate check.

[Source scope](source-scope.json) records the approved range base, the exact
three changed build inputs and matching host and guest fingerprints. The
local `AGENTS.md` and `CLAUDE.md` edits predate this issue. They are absent
from the committed story range, the harness build inputs, and the detached
UTM checkout. The first gate passed its tests and typecheck and asked for
this scope evidence.

The registered build passed typecheck, both daemon-run timing test files and
scope validation after the source proof was recorded. See the
[registered result](registered-result.json). The temporary repo command
settings were restored.
