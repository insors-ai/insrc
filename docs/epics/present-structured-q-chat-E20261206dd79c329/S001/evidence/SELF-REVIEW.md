# S001 builder self-review and qualification

S001 implements the provider-neutral Q&A foundation described by HLD revision 3, LLD revision 2 and PLAN revision 1. The qualified source commit is `f118ff40741971779ed37ba50aafd418e44788de`. Exact document revision hashes, 33 source/test/driver hashes, build stages, test logs and cleanup evidence are retained in [qualification.json](./qualification.json).

The final owned run is `58f0064c-2acb-4439-937d-0d0cf34e343f`, using Node **22.22.1** on Linux x64. It passed **779/779 tests across 20 files**, with zero failures, cancellations, skips or TODOs. The canonical backend build, extension host/webview typechecks and canonical extension bundle completed successfully. The coordinator recorded confirmed registered-child closure with no interruption, cancellation errors or evidence errors.

## Contract and implementation checks

| Surface | Checks performed | Evidence |
| --- | --- | --- |
| Fixed wire dialect (`sc1`) | Reviewed the closed TypeBox fragments and inferred readonly types; checked all four question modes, answer/outcome variants, unknown fields/versions and explicit optional `undefined` behavior. The negative type fixture runs the real strict TypeScript compiler. | `chat-qa-schema.test.ts` |
| Semantic validation | Checked the full 20-case required/optional × question-type × allowed-feedback matrix, including valid boolean/multiple alternatives, optional single/multiple outcomes, invalid provided optional answers and incomplete drafts. Checked duplicate identities, feedback compatibility, required/optional answers, boolean `false`, alternatives, comments, derived omissions, deterministic ordering and preservation of source text. Exact UTF-8 field/aggregate limits and Unicode boundaries are tested. | `chat-qa-validation.test.ts` |
| Memory reference (`sc2`) | Checked trusted scope/producer proof, activation only after terminal/exit verification, incomplete drafts, revision/view conflicts, immutable resolution, same-id retries, defensive snapshots and constrained delivery transitions. This binding performs no disk or provider operation. | `chat-qa-state.test.ts` |
| Incremental decoder (`sc5`) | Checked exact top-level fences, ordinary backtick/tilde fences, quoted/list examples, CRLF and surrogate splits, malformed/truncated bodies, byte limits, bounded long-line carry, discard recovery and one retained request fingerprint. Every split of the reference envelopes is compared through checkpoint restore. | `qa-envelope-decoder.test.ts` |
| Provider mapping and defaults | Reviewed all assistant-text paths and tool/permission exclusions. Tested all 20 request configurations individually and as a mixed group across Claude blocks, Codex deltas/completions and Vibe blocks, item replay, independent identical prose, fixed example/trailing schema instructions and unchanged production defaults. | `qa-adapter.test.ts`, existing adapter/correlation/UTF-8 suites |
| Checkpoint transport | Checked cursor pairing through adapter callbacks, atomic live saves, file round trips, observer budgets, refusal recovery and foreground handoff. Tests reattach while the provider remains alive, including after an observed terminal; native evidence and departure are checked before finalization. | Named checkpoint tests in `qa-adapter.test.ts` and `chat-panel.test.ts` |
| Import/build boundary | Built the actual extension and separately bundled the shared facade for a browser target. Its only repository source inputs are the four pure Q&A modules; no external imports remain in that probe. | `bundleProbe` and `prepared` in the machine evidence |
| Legacy integration | Ran selected chat-panel, lifecycle, session storage/output, marker, stream-contract, permission queue and chat queue store/worker/runner suites. | All 20 files and per-file counts in the machine evidence |

The cumulative production diff and the S001 type/schema, state, decoder, provider and host call sites were inspected. Production run constructors do not set the authoring capability. Candidate/diagnostic events are inert in the existing marker/render flow. No Q&A widget, editable persistent QA head, new disk mutation contract, queue admission cutover, provider continuation or workflow approval shortcut was added.

The existing session/request ownership model is unchanged: the memory reference enforces at most one unresolved group per session and preserves historical records; actual durable head/lease provisioning belongs to later stories. Optional parser metadata uses existing session persistence. The approved design already describes these relationships and their sequence; the implementation adds no new domain relationship or UX layout requiring companion regeneration. Existing companion links/source were checked; no new visual rendering qualification is claimed.

## Findings corrected during the build

| Finding | Final correction and regression |
| --- | --- |
| Feedback literals widened to `string` during schema construction. | Literal tuple inference and a failing-when-widened compiler fixture keep the public union exact. |
| ASCII field limits could report `invalid-shape` before semantic byte checks. | Structural size failures now return `size-limit`; ASCII and multibyte cases assert diagnostic codes. |
| A caller could label consumed parser state with an earlier cursor. | The decoder tracks consumed source positions and requires exact checkpoint export/restore pairing. |
| Source bookkeeping exhaustion could lose buffered prose. | Pending prose is flushed without treating the budget boundary as candidate EOF or scanning rejected text as legacy actions. |
| Corrupt observer state could restart Q&A on source recovery. | A persisted refusal survives recovery; missing/corrupt state never becomes fresh authoring mode. |
| Observer budget rewinds could repeat an EOF-closed candidate. | Lexical carry rewinds with its cursor while the emitted fingerprint remains monotonic. |
| Foreground reattach could use stale live state after the observer advanced or refused Q&A. | Accounted observer checkpoints and monotonic ledgers are reconciled before following. Live-provider tests verify no repeated candidate, refusal bypass, prose replay or duplicate terminal row. |
| A rejected native frame could partially consume parser/replay state. | Q&A and legacy selection state roll back together when mapping that frame throws. |
| A later request could reuse a historical resolution id. | Resolve checks session history before committing a new terminal. Completed/blocked historical records, collision refusal without mutation, fresh ids and original-record retries are covered. |
| A valid exact-256-KiB request failed envelope decoding because the closing-fence newline counted as payload. | Parser retains at most two bytes of framing carry, removes exactly the final LF/CRLF before checking the raw JSON limit, and retains canonical validation. Exact-limit LF/CRLF, EOF/line closes, split/restore and over-limit/recovery cases pass. |

The first t7 gate rejected missing acceptance coverage despite green executed tests: provider fixtures covered only boolean requests and semantic tests did not exercise every required/optional and feedback combination. The full 20-case semantic matrix and 21 payloads per provider now cover those gaps.

A subsequent count comparison exposed incomplete reports under Node 22 forced exit in two unchanged legacy suites. Their direct unforced runs completed all cases. Earlier all-forced qualification counts (758 and 714) are superseded and are not accepted as complete coverage. The final run completes 19 suites normally, retains forced exit only for chat-panel, and independently checks every explicitly declared top-level test title in all 20 logs. That run reported 777 passing tests, including all 90 merged-store and 50 file-store cases. The current run adds two regression cases for the subsequent critical self-review fixes and reports 779 passing tests. No runtime behavior or canonical harness code was changed for this correction.

No unresolved S001 implementation blocker was identified in the final self-review. This is builder self-review and validation evidence; no removed automated design/code-review endpoint was invoked.

## Limits and reproducibility

- Provider protocol behavior is fixture-proven, with a real local Node subprocess exercising file/cursor plumbing. Installed Claude/Codex/Vibe sessions, OAuth, actual native tool exposure and continuation delivery were not qualified. Those are S004 work.
- No widget rendering, user interaction, webview CSP execution or editor performance claim is made. The browser probe establishes import boundaries only. S002–S004 own the remaining UI, durable state and serial-delivery behavior.
- An additional unforced aggregate run during t6 reached 473 passing cases with no assertion failures, but its chat-panel file exceeded the 120-second exit bound. That was not a passing run. Final qualification uses `--test-force-exit` only for chat-panel; the other 19 files complete normally. Every literal top-level test title is independently checked against its TAP log. Registered coordinator-child closure is confirmed, but natural handle disposal inside chat-panel is not established.
- This is a selected development qualification, not a repository-wide green claim or managed-release/native-target enablement.
- Canonical asset synchronization refreshed two generated installer-bootstrap lines. That unrelated asset was clean before qualification and was restored to its pre-run bytes; no installer or VSIX release qualification is claimed.

Reproduce with Node 22.22.1 first on `PATH`:

```sh
node docs/epics/present-structured-q-chat-E20261206dd79c329/S001/evidence/qualify-s001.mjs
```

The driver reuses the canonical build stages and owned test coordinator, verifies complete TAP counts and source/output stability, and writes a new `qualification.json`. Set `INSRC_QA_SOURCE_COMMIT` to the exact starting commit to include that optional reference; file fingerprints remain the source-of-truth evidence.
