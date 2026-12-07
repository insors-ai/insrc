<!-- insrc:artifact BUILD-1d8d3c283e67856d-s1 -->

# Build (standalone trivial) — Story s1

**Size class:** trivial  ·  **Standalone:** yes  ·  **Created:** 2026-12-07T11:50:10.584Z  ·  **Updated:** 2026-12-07T12:04:09.474Z

**Commit:** 5e9d60982

## Scope

Implement approved ISSUE-1d8d3c283e67856d: make the fixed authenticated WSL bootstrap operate through compiled native orchestration under unchanged default/Restricted Windows policy. Preserve observe-v1, signature/asset authentication, explicit context, bounds and owned closure; no script-text or policy bypass, application admission, enrollment or daemon lifecycle changes.

## Summary

Replaced PowerShell runspace orchestration with compiled fixed observe-v1 orchestration in the authenticated native root. Real signed preflight passed under unchanged default policy (6227ms), explicit Restricted (648ms) and warm mode (703ms); a blocking authentication fixture refused within 10783ms. Tampered bytes, invalid signatures, wrong role/lane and mismatched context refused; both fixture roots closed and all policy scopes remained Undefined. All 32 focused source cases passed with confirmed cleanup. Native observations and signature were independently checked through strict Node decoders/OpenSSL. Evidence: docs/standalone/run-authenticated-wsl-bootstrap-under-default-E202612071d8d3c28/evidence/native-default-policy-proof.json and evidence/source-validation.json. Final release/owned-runtime qualification and cumulative S1 BUILD approval remain outside this correction.

## Tasks validated

- ✓ `s1`

**Tests:** [TESTS.md](TESTS.md) — what the gate ran for each Task, and what each test case did.

## Changes

- `.insrc/artifacts/ISSUE-1d8d3c283e67856d.json` — **insrc-build** (2026-12-07T12:04:09.474Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/DESIGN-STATUS.md` — **insrc-build** (2026-12-07T12:04:09.474Z)
- `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/T5-IMPLEMENTATION.md` — **insrc-build** (2026-12-07T12:04:09.474Z)
- `docs/standalone/run-authenticated-wsl-bootstrap-under-default-E202612071d8d3c28/IMPLEMENTATION.md` — **insrc-build** (2026-12-07T12:04:09.474Z)
- `docs/standalone/run-authenticated-wsl-bootstrap-under-default-E202612071d8d3c28/ISSUE.md` — **insrc-build** (2026-12-07T12:04:09.474Z)
- `docs/standalone/run-authenticated-wsl-bootstrap-under-default-E202612071d8d3c28/evidence/native-default-policy-proof.json` — **insrc-build** (2026-12-07T12:04:09.474Z)
- `docs/standalone/run-authenticated-wsl-bootstrap-under-default-E202612071d8d3c28/evidence/source-validation.json` — **insrc-build** (2026-12-07T12:04:09.474Z)
- `scripts/__tests__/fixtures/wsl-host-signed-fixture.ps1` — **insrc-build** (2026-12-07T12:04:09.474Z)
- `scripts/__tests__/fixtures/wsl-preflight-signed.py` — **insrc-build** (2026-12-07T12:04:09.474Z)
- `src/native/wsl-environment/README.md` — **insrc-build** (2026-12-07T12:04:09.474Z)
- `src/native/wsl-environment/bootstrap.cs` — **insrc-build** (2026-12-07T12:04:09.474Z)
