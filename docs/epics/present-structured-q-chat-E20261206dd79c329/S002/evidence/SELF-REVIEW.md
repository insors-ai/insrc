# S002 critical self-review

Epic impact: s1 supplies sc1/sc2/sc5, schema/canonicalization/validation, immutable memory state, optional decoder/checkpoint plumbing and inert candidates. S002 consumes those contracts without changing their four shared source files or enabling production admission. The final qualification driver checks their hashes against S001's approved qualification and reruns its 20 affected files alongside S002 and the existing protocol, registry and shell regressions.

## Scope and authority

Reviewed the complete protocol, controller, client, renderer and shell/registry diff against the approved HLD, S002 LLD revision 3 and PLAN. Inspected S001 BUILD/TESTS/qualification and shared contracts, not just task verdicts. Source and approved artifact hashes, revisions and document hashes are recorded by `qualify-s002.mjs` in `qualification.json`.

The host owns authority: complete target identity and view generation, closed bounded wire parsing, serialized CAS writes, committed receipts, and immutable terminal outcomes. The client owns only local sequences, inactive mode buffers and an explicit terminal intent. The private injected port exposes read/mutate; the controller never admits a request, updates delivery, grants tools or calls a provider. Production constructors supply no memory binding. The default shell remains byte-identical under its existing snapshot test. Candidate events alone cannot mount a widget.

No persistent domain relationship is added. Each active view owns one private client/controller binding; the controller reads and mutates the injected sc2 record; browser commands flow through the existing Envelope-v1 channel. Restore/disposal invalidates that view before rebinding. S001's request/question/answer and terminal/delivery ownership remains unchanged. The approved sequence and UX companions remain relevant; no new ERD is needed.

## Findings corrected before final handoff

| Severity | Finding and correction | Verification |
| --- | --- | --- |
| Medium | Alternative validation focused a hidden selection control. Focus now follows the visible active mode. | Renderer case for visible alternative error; actual Chrome alternative Submit. |
| High | Failed/never-settling reads, writes and posts could leave an unreported wait or overlap an unknown write. Trusted initial snapshots, bounded notification/post waits and a retained serial tail report uncertainty without inventing cancellation or success. | Controller failure/ownership/flood cases; actual delayed/failing memory tests. |
| High | Acknowledgements and definitive refusals could erase newer text or retain an obsolete failed command. Captured sequences govern clearing; edits after a known refusal make a fresh command. A newer correction already present when an older draft is refused also proceeds with a fresh edit id, preserving a frozen Submit intent where applicable. Uncertain writes still retry the identical command. | Renderer delayed/lost/foreign/revision and correction-before/after-refusal regressions. |
| High | Cached acknowledgement behind a newer authoritative revision could discard a waiting Reject/Cancel. Non-answer intents now settle that draft and resolve at the newer revision, fencing unsent drafts. | Both decline kinds across draft refusal and advanced-revision acknowledgement. |
| Medium | Comments typed before a selection disappeared on repaint. Their local buffer now survives; unsaved comment-only text is labelled local and cannot silently disappear through Submit. Alternative mode buffers remain local and only the active value is serialized. | Renderer comment-before-choice and alternative-toggle tests; native alternative round trip. |
| High | The shell silently dropped an oversized owned draft/terminal frame, leaving the client waiting for an acknowledgement that could never arrive. The shell now sends a bounded owned refusal through the controller without copying the oversized answer or executing a valid inner action inside an invalid envelope. | Real Chrome oversized draft correction, Reject/Cancel after refusal, corrected oversized terminal feedback, and unknown outer-field no-write regression. |
| Medium | Browser qualification initially proved stored terminal kinds but did not inspect all terminal summaries or failed-save text retention. Tests now assert actual DOM content, disabled/hidden controls, retained text, explicit reload, and resistance to post-terminal native and stale actions. | Required native browser interaction case. |
| Medium | Legacy integration coverage initially proved only card rendering. It now clicks/ confirms real legacy selections and permissions and verifies synthesized continuation/adapter delivery. | Existing shell in Chrome, with and without Q&A injection, plus legacy regressions. |
| Medium | Browser teardown could start queued CDP requests after close. Closed-state fences now prevent new calls and timers; cleanup owns the launched browser/profile and awaits its closure. | All browser files finish without forced completion. |

No unresolved material in-scope finding remains after these corrections. The authoritative final build/test result is `qualification.json`; the handoff requires its pass result, closed-owner cleanup, exact source bindings, and current approved upstream artifacts.

## Acceptance evidence

| LLD criterion | Substantive coverage |
| --- | --- |
| ac1 | Renderer tests construct all 20 configurations and check no default answers, ordering, single/group layout, native payloads, feedback modes and bounded coalescing. Delayed ack tests retain tab and question overlays. |
| ac2 | Shared validation plus controller tests preserve false and optional omissions, refuse invalid complete outcomes without writes, and permit partial drafts. Real Chrome checks first invalid question/alternative focus, failed-save text retention and oversized correction. |
| ac3 | Client tests freeze final answers and flush sequential drafts before one terminal command. Exact retries, changed-payload/id reuse, stale/foreign replies, historical resolution identity and uncertain writes are checked without provider dispatch. |
| ac4 | Both decline kinds bypass invalid/incomplete answers and fence refused/unsent drafts. Closing, blur, Escape, textarea Enter and view disposal do not resolve. Real Chrome verifies all three immutable summaries and stale-action resistance. |
| ac5 | Trusted Chrome keyboard/pointer/IME interactions exercise the actual nonce shell, memory controller and renderer. Three VS Code token palettes at 360/1100px retain named monochrome actions and bounded layout. Actual page CSP blocks runtime compilation; script-like text remains text. Raw timing qualification covers 100 edits/40 tab transitions after warmup at exactly 256 KiB/32 questions, with actual port acknowledgements. |

## Qualification and visual checks

The driver reuses the canonical owned build/test coordinator unchanged. It runs backend compilation, tools/native/model/assets build stages, extension host and webview typechecks, the canonical extension bundle and an esbuild probe that permits only the client and renderer as browser runtime imports. Ajv, the shared facade, Node, daemon, provider and filesystem code must not enter that browser probe.

Every selected file must report positive, complete, passing TAP counts with zero failed/cancelled/skipped/todo cases. Every literal top-level test title must appear, independently of totals. All files run normally except the pre-existing chat-panel fixture's disclosed forced-exit requirement. The coordinator separately records child closure; forced completion does not prove that fixture's natural handle disposal. This is affected-surface qualification, not a repository-wide all-tests claim.

Reviewed the generated UX/sequence source and retained design render evidence; source links remain alongside the approved LLD. Inspected native high-contrast narrow/top and light/dark wide/footer screenshots for actual tab layout, text wrapping, visible focus, compact spacing, placeholder legibility and monochrome actions. Twelve screenshots cover three palettes and two widths at top/footer. `browser-layouts.json` records all layout checks and the enforced nonce CSP probe. Final browser and timing evidence must match the frozen source hashes; the qualification driver verifies this after rerunning the cases.

Timing definitions, raw samples, nearest-rank p95 calculation, warmup, bounds, CPU/RAM/OS, Node, Chrome and installed VS Code version metadata remain in the performance JSON files. The healthy acknowledgement budget measures actual memory mutation start to the matching browser-received acknowledgement, not a synthesized zero-delay mock. Held and failed writes are separately measured and excluded from the healthy latency budget.

## Limits and handoff

- This story qualifies an explicitly injected memory binding in the actual chat shell under local Chrome. The installed VS Code GUI and restart/disk durability are not qualified.
- Native provider continuation, durable QA head, admission, queue barrier/cutover and agent delivery remain S003/S004 work. No production command, setting or provider registration enables Q&A here.
- Status says “Saved in this session” or “Outcome recorded — waiting for delivery”; it does not claim disk persistence or an agent send.
- An uncertain in-flight write is not assumed cancelled by a UI timeout. Retained text and retry remain available; authoritative reload stays disabled until the outstanding result is settled. This prevents a late unknown write from racing a destructive local reload.
- Timing is measured on the recorded reference machine, not a universal hardware guarantee. It excludes LLM time, filesystem storage latency and native-provider delivery.
- Automated design/code review endpoints are unavailable. This self-review, validation evidence and explicit human BUILD approval remain separate gates.
