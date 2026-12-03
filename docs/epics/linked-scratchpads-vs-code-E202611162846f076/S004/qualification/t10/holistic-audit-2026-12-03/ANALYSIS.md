# Task10 diagnosis and complete recovery plan

Task10 has accumulated a focus integration repair, a dependency correction and a large native qualification obligation. Its repeated stops have several causes: separate real library defects, unreliable input setup, incomplete failure attribution, and compatibility scenarios added after narrower experiments. A passing small probe has repeatedly been followed by another newly written probe. The complete acceptance contract already exists in PLAN7, but it has not been converted into one executable coverage ledger before candidate changes.

The latest three failed observations do not establish new Undo or IME defects in the adapter. A single passive diagnostic capture shows unintended setup clicks changed source and sent composition input to the wrong surface. It also exposes an editability mismatch that needs a real production-path test. The existing dependency patch and public adapter should remain unchanged until the complete corrected qualification model identifies a genuine runtime violation.

This is analysis under the existing open Task10, not a revised approved HLD/LLD/PLAN, a build pass or permission to integrate. The canonical checkout still has the earlier production runtime; the dependency candidate and its evidence are isolated in `/home/subho/.insrc/scratchpad-s004-dependency-build` at commits `e8b760d36` and `a762a07b8` before this audit. Earlier Task8/9 and native passes remain historical for that runtime.

## Why the iterations have not converged

| Cause | Evidence | Consequence |
| --- | --- | --- |
| The original focus problem crosses several mechanisms | Native Search tracing identifies original `setSelection`; a later probe identifies original `selectNode`; passive PM tracing identifies DOM-reader selection changes; the directional probe identifies sorted `from/to` in the CM bridge. | Guarding one callback could not establish the behavior of the whole integration. These are distinct mechanisms, rather than one method requiring repeated tuning. |
| The transition matrix was implemented incrementally | Current inner selection was added after a DOM-focus correction; background NodeSelection after styling; direction after model preservation; source/history/controls/composition after the 50-observation core. | Each locally passing experiment exposed a previously unexercised obligation. More tests are needed, but their inventory must precede the next semantic change. |
| Test setup was treated as successful when a selector existed | Earlier reverse-key input targeted the outer editor. The latest broad fixture clicked language controls while attempting CM setup and code input. | Trusted input was delivered, but to a different target than the oracle assumed. |
| Failure predicates did not record their operands | The latest Undo check combined source equality and focus ownership; composition combined text, focus and completion. | Reports could not distinguish focus loss, source corruption, stale expectations and input that never reached CM. |
| The broad fixture differs from the production pane | It creates bare configured Crepe instances with default PM history; the production pane removes history and installs native source/proof/Find/dated integrations. | A library-contract failure cannot automatically be called a production native Undo failure. |
| Qualification and implementation are mixed inside Task10 | The approved task now includes immutable artifact delivery, feasibility, product integration, forward Task8/9 refresh and final native qualification. | A task still labelled M obscures the remaining work. Keep its tracked ID, but report separate work packages and exit criteria. |

The early diagnostic observer also needed correction to avoid altering focus. That history is retained in `../complete-diagnostic-audit/SUMMARY.md`. The current context-fenced passive observer is useful existing infrastructure; it should be used consistently rather than rebuilt for each case.

## What the latest failures actually mean

Diagnostic evidence: `DIAGNOSIS.json`, the full `browser-result.json`, the original and instrumented fixture sources, and `diagnostic-run/`. The one diagnostic coordinator completed with all owned children closed. Its temporary controller is archived here and removed from the live test directory; it is not a permanent regression that expects known failure. Its test passing means collection succeeded while the underlying acceptance result remained false. It did not change the adapter, package, input sequence or acceptance predicates.

### Undo restored the correct pre-edit source

The declared initial note had a `text` code fence. During setup, recorded trusted pointer targets were `language-button` and `language-list-item`; the first behavioral snapshots already contained a `Liquid` fence and one PM history event. The fixture then replaced the document with the declared `text` source plus the intended body change.

Undo restored the actual pre-replacement document exactly, including `Liquid`, and the external input retained focus. The assertion instead compared the result to a snapshot captured before those unintended setup edits. `DIAGNOSIS.json` independently confirms both source equality with the actual pre-edit checkpoint and external focus preservation.

This is a contaminated setup and stale oracle. There is a separate authority mismatch: this fixture invokes PM history commands, whereas production removes that plugin and obtains canonical snapshots from VS Code's native Undo/Redo. Both problems must be corrected in qualification; neither justifies a product history repair based on this failure.

### The intended composition never reached CodeMirror

The language picker remained open. At the attempted CM click, the recorded pointer target was `list-wrapper`. The active element afterward was the outer ProseMirror editor; `cmHasFocus` was false. No composition events were recorded. Both PM and CM were writable at that point, so the evidence does not support blaming an editor that remained locked after unlock for this failed input.

The driver finds the requested selector but chooses a generic point near the element's upper-left corner. It does not verify that the hit-tested element belongs to that surface or that focus reached the intended editor before injecting input. An overlay can intercept a perfectly real mouse event. The resulting inner/outer selection mismatch is also inconclusive: the test assumes foreground CM synchronization despite CM never acquiring focus.

The exact intended single insertion remains the correct oracle once the intended input target is established. Do not relax it, force an editor focus after the failure, or count the old attempt as composition coverage.

### Lock state is a separate integration gap

At the locked checkpoint, the diagnostic recorded outer `pmEditable=false`, `crepeReadonly=true`, but `cmReadonly=false`. That is an observed mismatch in the low-level two-editor fixture. It is not yet a reproduced production source-admission bypass or proof of an adapter-induced regression.

Installed source provides a concrete mechanism to inspect: Crepe `setReadonly` changes the PM editable prop, while CodeMirrorBlock synchronizes its readonly facet inside `update(node)`. A prop change is not sufficient proof that each mounted NodeView received that update. Production has additional plugins, decorations and observer behavior, so their effect must be measured rather than assumed.

Qualification must cover lock/unlock without a source or selection change, initially locked mount, mount after unlock, offscreen teardown/remount, and focus held by code, a control or another pane. It must separately assert UI editability, rejection of unwanted source changes and unchanged native history. Source validation cannot stand in for a correctly locked editor UI.

## The integration contract that must be explicit

| State or action | Authority | Required behavior |
| --- | --- | --- |
| Saved/canonical bytes, version, digest and Undo history | VS Code TextDocument and existing host controller | Renderer edits retain validation/flush/ack barriers; native history returns through canonical snapshots. |
| Current renderer document and selection kind/anchor/head | Current PM state | Background updates preserve external focus. Canonical replacement uses the resulting current model; do not replay a cached caret. |
| Genuine code pointer/keyboard selection | Exact focused, current CM instance | Current inner selection maps to PM with direction and source preserved. A user-chosen selection is not overwritten by an old handoff. |
| Explicit native command return | Exact live pane/document/version/sequence and validated synchronous scope | Transfer focus only after eligibility checks; synchronize the current model selection to its unique current code owner; clear authority in finally. |
| Search, caption, language/query controls, peer pane or native window | Actual foreground owner | Passive background synchronization cannot take focus. Native form controls retain their own editing history. |
| Code selection display | Existing exported selected Ref, following current model selection | Styling does not acquire focus or change selection. Skipping the original focus-taking callback must preserve lazy lifecycle behavior. |
| Lock and busy/failure state | Existing pane/controller policy, reflected by both editors | Every mounted or newly mounted CM has matching effective editability. Lock, creation, pending work and failure cannot leave a writable inner island. |
| Lifetime and source identity | Current pane, view, NodeView, dynamic position and source match | Stale, duplicate, detached, rebuilding or disposed owners do not acquire command authority. Unknown ownership cannot silently choose a different implementation. |

The current adapter checks source/CM identity in `codeOwner` for some policies, while explicit command handoff checks a different subset of owner properties. This is a contract consistency risk to close with shared fresh eligibility checks and negative tests. It is not runtime proof that a stale handoff occurred. Every path needs the same declared invariants, with route-specific permission to focus.

## Complete remaining coverage

This ledger groups the existing approved obligations; it creates no new task IDs or named test groups. A row marked partial cannot become complete from a passing assertion in another row.

| Coverage area | Current evidence | Still required |
| --- | --- | --- |
| Authenticated artifact, exact TS/ESM delta, reproducibility, lock and clean install | Passed in the isolated candidate; two identical packs and independent install | Preserve receipts and reverify changed consumers. Do not rebuild the unchanged immutable patch repeatedly. |
| Components/PM/CM/Vue identities, package drift rejection, bundled outputs and notices | Admission tests passed, including backend-only independence | Exercise final prepublish/package paths and verify the actual VSIX excludes build inputs/test hooks. |
| Original focus theft and directional negative controls | Three-way browser and fresh native causal cores passed as expected controls | Retain controls in the final configured feasibility run; any input/configuration change is disclosed. |
| Current direction, same-bounds reversal, real backward key/drag | Downstream core passed all 50 observations; source invariant and bounded lifecycle balance passed | Qualify native return, history, lock and canonical-update interactions with these selections. |
| External field, peer editor, NodeSelection and cross-node range | Bounded direct checks passed, including a two-editor probe | Cover multiple code blocks, real native panes/windows, cross-editor ranges and exact reentry after changes while away. |
| Native command, history, source and proof | Older production passes; new native core exercises Search rather than full history/source edits | Actual production-equivalent pane with native Undo/Redo/Save/autosave and canonical updates, retaining source/proof barriers. |
| Input delivery and event provenance | Core directional stage has a focus precheck; broad fixture does not | Central hit-testing, exact owner/focus/editability and trusted event/commit checks for every applicable stage. |
| IME and form controls | Query IME has bounded native evidence; latest code IME attempt did not reach CM | Actual code composition begin/update/commit/cancel; query/language/caption/copy/preview control cases and local textbox history. |
| Lock propagation | A mismatch is observed in the low-level fixture | Product-equivalent lock matrix and an upstream comparison if it reproduces; distinguish existing library behavior from candidate effects. |
| Policy branches and invalid owners | Some denied/throw/disposed/default paths passed; duplicate rejection is implemented | Explicit missing/duplicate/stale owner, composition, foreign root/document, source mismatch, optional callback and receiver/default/delegation cases. |
| Lazy/config/theme/folding/preview lifecycle | Selected retention, teardown/remount and CM2/2 balance passed in the core | Full config/theme/preview/fold reconstruction, multiple blocks, registry/listener/scope/CM balances and failure cleanup. |
| Native Search and Find return | Fresh current native core passes six settled locked/editable prose/code/query routes | Rapid transitions, Escape/return, sibling/peer/native-window owners and canonical/history changes while away, without focus-mutating observations. |
| Dated creation, guard and grouped Find | Earlier Task9 production evidence | Fresh candidate and then final-runtime empty/title-only/legacy/existing-day, history, hidden content, caption/lazy/folded reveal and accessibility cases. |
| Product installation and current safety | Public adapter is fixture-only; dependency pin is isolated | Integrate only after complete feasibility; refresh affected Task8 safety and Task9 actual package/portable rollback/runtime freeze. |
| Final supported hosts | Historical floor1.141.0/current1.148.0 passes and a new bounded current core | Exact final-runtime authoring/actions and all 15 lifecycle roles on both hosts, plus every Task10 live group and registered verdict. |
| Timing and story closure | Task11 is unadmitted; S003 inherited failures remain | Admit Task11 only after Task10 passes. Preserve original 40 typing samples/133 Find rows, full 1MiB dense corpora and all clocks/limits. |

## Consolidated fix set

### Repair the qualification infrastructure together

1. Add one shared input contract to the existing owned CDP driver. Resolve the intended pane and actual text/control geometry; inspect the hit-tested target; verify the deepest active element, document ownership and editability before text/IME input. A selector match or a trusted event alone is insufficient. Establish the intended state using real user actions, never hidden DOM removal or after-theft refocusing. Observe event trust, composition lifecycle and final commit independently.
2. Separate setup and measured transitions. Wait for the actual lazy lifecycle state, then verify exact source, language attrs, model selection and history/checkpoint identity before the case starts. Setup source changes fail the precondition rather than becoming unexplained product failures. Each independent case starts from a declared state; one failed interaction cannot contaminate later oracles.
3. Replace combined booleans with named source, focus, selection, editability and history checks that retain actual and expected values. Capture all independent observations; structural failures mark dependent cases unverified. Assert exact code input, not mere substring presence. An event that never reached CM is an input precondition failure, not an IME implementation verdict.
4. Split the library contract fixture from production-equivalent qualification. Keep useful direct PM/CM API tests explicitly labelled. Use the actual pane initialization, removed PM history, source/proof/worker flow, Find and dated plugins for integration. Use real VS Code native history for native acceptance. Prevent fixture-only global hooks or source-replacement instrumentation from shipping.

### Complete one integration contract before another semantic patch

5. Define and exercise the authority table across current selection shapes, foreground owners, pane eligibility and lazy lifetimes. Test both legal actions and forbidden transfers. Reconcile the current adapter's different eligibility subsets before production integration. Keep original callback availability/delegation except the explicitly approved exceptions.
6. Resolve the observed lock mismatch in the production-equivalent path, with passive state capture and an upstream control if needed. If it is a fixture omission, correct the fixture. If existing product integration fails, propose its bounded repair under the existing task's governance. If a wider dependency delta is needed, obtain the corresponding design decision and use a new immutable artifact identity; never overwrite `7.23.0-insrc.1` or widen it silently.
7. Freeze the complete browser/native compatibility inventory and diagnostic policy before the next candidate run. Retain the validated three-way causal controls, then execute every applicable ledger row. Do not introduce a new broad category only after the previous category passes. A genuinely new mechanism is recorded and attributed before choosing a correction.

### Qualify one final runtime

8. After complete feasibility passes, wire the adapter once before readiness. Refresh affected Task8 safety, package the actual Task9 VSIX, verify consumer identities and exclusion/notices, qualify portable rollback, and freeze the resulting runtime.
9. Run all Task10 groups on both supported hosts against those exact bytes: authoring/actions, 15-role lifecycle, native history/proof/lock/recovery/IME/Send, dated behavior, grouped/caption/lazy/folded Find, and rapid/settled native focus routes. Reconcile source, output, package and cleanup receipts with the ledger and obtain the registered Task10 result.
10. Only then proceed to unchanged Task11 performance qualification and final human build approval. S003 timing failures and all historical failed attempts remain visible. No current performance pass is inferred from a focus correction. Preserve the 1MiB source and 2MiB bridge limits, 300ms idle validation, <=4ms projection slices, <=150ms median render, <=1500ms acknowledgement limits, <=500ms Find p95, <=150ms mounted navigation p95 and total lazy reveal <=2s.

These are work packages inside the existing Task10 sequence, not a proposal for more issues or renamed tasks. The next implementation batch should address items1–6 cohesively under the applicable approved scope, rather than patching the dependency again based on the misleading latest probe. Any genuinely wider product/dependency change needs its concrete governed design decision first.

## Completion reporting

Report each coverage row as passed for an exact runtime, failed with an attributed mechanism, or unverified with a specific missing case. Keep fixture setup failures separate. Report which historical results remain usable and which final-runtime rows must be rerun after integration. Stop presenting a growing small-probe assertion count as a measure of proximity to Task10 completion.

The completion boundary is fixed: complete configured feasibility, integrated product, refreshed safety/package/rollback, both-host native acceptance and registered Task10 pass. Human gates remain; Task11 performance and story approval follow afterward. There is no evidence here requiring an immediate renderer rewrite, abandonment of Milkdown or a new issue while Task10 is open.

## Source and evidence references

- Approved scope: `S004/PLAN.md` sections2.8–2.11 and `S004/LLD.md` focus/immutable artifact amendments. Existing11tasks,22groups and23subjects remain.
- Production initialization/history removal: `vscode-plugin/src/panels/scratch-editor-webview.ts:427` and`:463`.
- Lock propagation entry: `scratch-editor-webview.ts:302`; canonical replacement`:409`; focus request`:373`; native form control key routing`:705`.
- Native focus/version/sequence barrier: `scratch-editor-native.ts:132`; native Undo/Redo routing`:309`.
- Direct fixture history/oracle/lock/composition: `__tests__/fixtures/scratch-code-focus-transitions-browser.ts:33–68`.
- Input coordinates and event delivery: `__tests__/fixtures/scratch-native-cdp.ts:97–104` and`:129–133`; broad controller stages `scratch-code-focus-transitions.test.ts:20–25`.
- Public adapter owner checks and explicit transfer: `__tests__/fixtures/scratch-code-focus-candidate.ts:44–70` and`:129–152`.
- Installed pinned source: Crepe `src/core/builder.ts:152`; components `src/code-block/view/node-view.ts:193` and`:335–361`. These are the verified installed versions, not claims about every upstream release.
- Failure lineage: `../focus-feasibility/` selected-node, public-state, ownership-trace and public-ownership findings; passing bounded cores `../dependency-artifact-r1/`; retained broad failures `../dependency-transitions-r1/`.
- Canonical graph analysis reported incomplete coverage and excludes the isolated candidate. Every behavioral conclusion above comes from direct source and retained runtime evidence, not from a presumed complete call graph.
