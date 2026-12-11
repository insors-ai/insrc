# S1/t1 — self-review correction closure

**Subsequent recovery update:** BUILD r1 received the user's explicit override approval, whose automatic follow-on incorrectly completed S1 and all seventeen tasks. The user then explicitly authorized a one-off LifecycleService recovery. Recovery returned all 23 affected records to draft; S1 LLD r2 and PLAN r1 subsequently received fresh explicit human approval; T2 is now implemented and validated at `142b25aa2`; BUILD r2 accumulates t1/t2 results and remains open until the whole Story is built and validated; no intermediate BUILD approval is required. Read-only simulation confirms t3–t17 still hold completion. The t1 commit, content hashes, logs and eight passing mapped test results are preserved. Only t1 has implementation/validation evidence. See [current status](../DESIGN-STATUS.md) and [recovery evidence](../evidence/s1-completion-recovery-2026-12-06.json). The validation-time account below is retained as history.

2026-12-06. Commit `9089d3f749718ed89f22136f9e9523e4bf2b7f56` implements the admitted t1 contract/codecs task and corrects both findings from [its critical self-review](SELF-REVIEW-T1.md).

**Registered task validation passed. BUILD r1 is pending human approval for t1 only.** Sixteen S1 tasks remain. No native Windows/WSL qualification, enrollment execution, signature verification, production activation or destructive cleanup is claimed.

## SID validation

`src/assets/wsl/wsl-v1.schema.json` now validates canonical decimal authorities and subauthorities in the unsigned 32-bit range, with no leading zeros. Authorities from 2^32 through the 48-bit maximum use `0x` plus exactly twelve hexadecimal digits. The schema accepts one through fifteen subauthorities, including zero and the uint32 maximum, and rejects overflow, invalid lengths/digits/revisions and too many or missing subauthorities. Selection and binding definitions use identical rules; context and enrollment refer to those definitions without separate normalization.

The shared corpus includes 42 SID cases for both direct shapes. A separate Node test uses independent BigInt expectations around every decimal regex range boundary and tests nested contexts/enrollment. Formerly accepted overflow/leading-zero values now refuse; valid hexadecimal authority forms now decode.

## Portable string validation

Patterns use explicit whole-input end assertions instead of ambiguous `$` end anchors. The shared asset now includes 158 self-contained named schema cases: 42 SID cases, 110 string-boundary cases and six shape/role negatives. Each supplies its exact contract name, complete value and expected acceptance result, so other consumers do not need to reconstruct Node test logic.

Trailing/embedded LF, CR and CRLF are rejected where required. Unicode line separators remain accepted data in permissive text and POSIX paths but are refused in restricted identifiers, digests and commit ids. All 158 cases agree in Node/Ajv, the typed decoder and the independent installed Python draft-07 validator (jsonschema 4.19.2). JVM conformance is not claimed; later JVM consumers must execute the same corpus using their actual engine.

`src/assets/wsl/README.md` now explicitly requires selecting the exact named definition rather than validating against the root catalog, retaining raw lexical checks, and running the corpus with each consumer's chosen engine.

## Validation and scope

- Owned coordinator run `c21e70db-a5d1-41dd-810b-cc674401a218`: eight tests passed, no failures/skips, confirmed child cleanup.
- Separate `npx tsc --noEmit`: clean. The registered `insrc_build_step(validate)` independently reran typecheck and all eight mapped cases; its verdict passed all three t1 acceptance checks and confirmed scope.
- `TESTS.md` is the gate-written case record, not an approval artifact. `BUILD.md` records only validated task t1 and the nine-file commit.
- The four shared type files and decoder algorithm remain unchanged from the reviewed HLD-matching implementation; the correction changes the schema, corpus, tests and consumer instructions. Shared fields, ownership relationships and S1 structured diagrams remain aligned, so no governed design revision or diagram regeneration is required.
- The unrelated broad-suite failures are already logged and explicitly excluded by the user. They were neither fixed nor rerun, and the old interrupted run is not relabeled as a pass.

Exact file/artifact hashes, corpus totals and limits are recorded in `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t1-review-fixes-2026-12-06.json`; the gate's actual verdict and named case results are in `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/evidence/s1-t1-fixed-gate-2026-12-06.json`. No push or human BUILD approval was performed.
