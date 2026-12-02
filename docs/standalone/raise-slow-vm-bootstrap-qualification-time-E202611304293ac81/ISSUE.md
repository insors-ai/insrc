<!-- insrc:artifact ISSUE-4293ac813c837915 -->

# Raise slow-VM bootstrap qualification time limits

## Reproduction

Run native runtime foundation qualification in an isolated USB-backed macOS ARM64 UTM guest with the trusted slow-VM profile. In run 371f076c-2f73-4402-b976-1d36b78a7734, live acquisition, protected publication recovery, and offline reuse passed. The real bootstrap publication case reached its 2,400,000 ms timeout before the qualification reached application validation. The cancellation case passed and the managed home was disposed. [[c1]]

## Root cause

The native bootstrap test gets its slow-VM case timeout from the coordinator file allowance, set to 40 minutes in the fixed policy. The native qualifier runs two bootstrap cases in the same retained child command, so its per-command ceiling must cover their combined allowances plus overhead. The evidence identifies the expired test clock. It does not establish how much longer the publication case needs. [[c1]] [[c2]] [[c3]] [[c4]]

## Fix intent

For UTM and OrbStack native qualification, give slow-profile test files and bootstrap cases an 80-minute allowance, and give the containing native command three hours. Preserve normal timing, explicit short clock overrides, whole-run work and cleanup bounds, and Windows qualification status. Validate policy selection and propagation, then verify the longer budget in an isolated UTM run. This is a follow-up to the existing qualification budget issue and unblocks the runtime foundation's T10 macOS gate. [[c1]] [[c2]] [[c4]] [[c5]]

## Citations

- **[[c1]]** `doc` `docs/standalone/complete-shared-external-node-runtime-foundation-E20261126446ae695/S001/evidence/plan4-build-t10-recovery/macos-serial-audit.json`
- **[[c2]]** `code` `src/installer/operation-time-budgets.mjs:12-14`
- **[[c3]]** `code` `src/installer/__tests__/bootstrap.test.ts:22`
- **[[c4]]** `code` `scripts/qualify-runtime-foundation.mjs:197-204`
- **[[c5]]** `prior-artifact` `ISSUE-a5d5b2bb021655d0`
