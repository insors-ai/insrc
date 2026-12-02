<!-- insrc:artifact HLD-2846f076fd5f785f -->

# HLD: linked-scratchpads-vs-code

## Summary

**Tracker:** [insors-ai/insrc#185](https://github.com/insors-ai/insrc/issues/185)

Linked scratchpads retain one Milkdown/Crepe pane backed by the native Markdown document and the private daemon index. Revision12 proposes a narrow pinned dependency fix so the code-block bridge preserves selection anchor/head and direction-only changes, while retaining the configured renderer and controls. Reproducible dependency provenance and complete browser/native qualification precede integration; source authority, failed evidence and performance limits remain.

## Contents

1. [Problem context](#1-problem-context)
2. [Framework summary](#2-framework-summary)
3. [Architecture shape](#3-architecture-shape)
4. [Diagrams](#4-diagrams)
5. [Shared contracts](#5-shared-contracts)
6. [Story boundaries](#6-story-boundaries)
7. [Non-functional targets](#7-non-functional-targets)
8. [Rollout](#8-rollout)
9. [Alternatives considered](#9-alternatives-considered)
10. [UX](#10-ux)
11. [References](#11-references)

## 1. Problem context

> See **DEF-2846f076fd5f785f** § 1. Problem

## 2. Framework summary

The daemon-owned private repository-keyed index remains authoritative for link resolution, backlinks and the title/preview list read-model. Client-side scratchpad editing now uses Milkdown + Crepe inside a VS Code CustomTextEditorProvider on the existing .md TextDocument, replacing the host's built-in vscode.markdown.editor. Insrc owns its selection toolbar and lock state without a native-editor extension API dependency. [[c40]] [[c41]] [[c42]] Under this revision, still-open S003 task10 may also repair the shared configured serializer for the confirmed ordinary text-edge whitespace loss: represent otherwise discarded spaces with standard Markdown character references so accepted drafts reparse to the exact intended text and marks. S001 retains codec ownership. Use one shared configuration for live editor and configured worker; keep fixed engine/client class/host source verifier, exact intent equality and source-span checks intact. Do not trim intent or silently relocate marks, patch vendor internals, rewrite notes on open or alter source/protocol/storage/schema/identity contracts. No blanket normalization or entity substitution inside code, destinations or raw protected syntax. Unsupported shapes stay refused with original and copyable draft retained. Any encoded expansion is subject to the existing final1MiB note/2MiB message bounds, with no truncation or bound waiver. Detailed LLD must define precise coverage, escaping, mark/Unicode/CRLF/code/caption and hostile-input parity checks; prototype success is not build qualification. [[c49]] [[c50]] [[c51]]

S004 empty-body compatibility amendment: still-open S004 task5 may repair the S001-owned shared configured codec and closed source admission solely to preserve focusable empty root paragraphs in nontrivial documents using canonical standalone `<br />`. This intentionally extends the editable source subset only for that exact representation; it is not general HTML support. Preserve truly empty documents, nested paragraph/list/table behavior, exact intended-document equality, source fingerprints/protected spans and both independent verification paths. Use existing public schema configuration in renderer and configured worker; do not add node types, persisted metadata, public IPC, a second editor, vendor patches, implicit Save/Send or rewrite on open. Reject all other HTML, attributes, inline/nested marker uses and noncanonical variants. Detailed S004 LLD/PLAN must define contextual eligibility, raw marker grammar, failure/recovery, source preservation, Unicode/CRLF and final1MiB/2MiB expansion checks, then obtain explicit approval before implementation. Existing S001 ownership and completed-story records remain intact; new codec/runtime changes require affected cross-story, hostile-source, exact source/native Undo/Redo, packaged and both-host full-bound requalification. Prototype parsing success is not acceptance. [[c52]] [[c53]] [[c55]]

S004 readonly code-block focus ownership amendment: still-open S004 Task10 may repair the S001-owned editor integration for the directly traced focus theft in locked code blocks. Native workbench Search must retain focus after its shortcut; background readonly selection synchronization must not call a focus-taking code-block path while another control or native document owns focus. S001 retains rendering, sc1 and native source/proof/history authority. Use only documented public editor/plugin/node-view contracts; preserve correct selection synchronization when the user explicitly returns, in-pad Find/query/Escape focus, IME, keyboard/mouse selection, pane isolation and teardown. Do not access vendor-private state, monkey-patch library prototypes, replace CodeMirror/Milkdown, clear or rewrite native/DOM selections to suppress the symptom, synthesize source edits, or refocus Search after theft. Detailed S004 LLD/PLAN approval and a fixed actual-configured/public-seam feasibility gate precede product changes; if no adequate public seam works, stop for human decision. Retain original11tasks/22groups and all native/diagnostic failures. New runtime changes require affected cross-story/source/native-history/package/rollback/both-host correctness and unchanged full-bound typing/Find/dense qualification. No timing, sample, focus-observation or size waiver and no new service, IPC or persisted metadata. [[c58]] [[c59]]

S004 focus-neutral node-selection amendment (supersedes HLD9's insufficient setSelection-only feasibility approach): still-open S004 Task10 may adapt the S001-owned configured code-block view through its exported typed public contract. Milkdown components7.23.0 exports CodeMirrorBlock and declares selected as a public reactive boolean; installed source uses that value for selected styling and lazy teardown. The proposed adapter may update that authoritative public selected value instead of calling the focus-taking original selectNode. This is an explicit exception to literal original selectNode delegation, preserving selection-display/lifecycle behavior rather than its unwanted focus side effect. It is NOT permission to skip selection rendering, mutate undocumented/private fields, patch methods/prototypes, or replace the renderer or either library. Exact package/type/runtime support must be established before integration; a missing or incompatible exported seam fails closed. [[c61]] [[c62]] [[c63]] [[c64]]

Selection display and synchronization must be focus-neutral in every NodeView callback, including background NodeSelection and lazy callbacks. Preserve the actual current model selection and its direction/range, visible selected/deselected state, native source/proof/history authority, locked/editable behavior and complete draft recovery. Only an existing validated explicit native focus request or genuine pointer/keyboard return may transfer focus; use current selection, never replay cached callback arguments, and clear any exact-pane synchronous focus-only scope in finally. Do not turn a whole-node selection into an inner text selection as a background focus side effect. SetSelection's skipped inactive work must be synchronized correctly on explicit return; node selection display alone must not focus CodeMirror. Preserve standard intentional user selection/editing, IME and cross-editor keyboard movement. [[c64]] [[c65]]

Keep the configured renderer, language/copy/preview controls and settings, normal keybindings/read-only updates, public Find extensions and lazy/folded/preview/caption reveal, one Milkdown/Crepe pane and one native .md TextDocument. S001 retains rendering/sc1/native authority; S002 saved-only list/index and S003 live Find/current request/deadlines remain unchanged. No new shared/public IPC, service, persisted data, format or library upgrade. An owned NodeView or upstream upgrade remains a separate design choice, not a fallback authorized by this revision. [[c66]]

After this HLD and revised S004 LLD/PLAN are separately approved, first freeze a bounded public-state configured-browser and genuine current-native causal fixture. Preserve the original baseline theft, corrected selected-style expectation and reproduced selectNode failure. Prove both selection callbacks, actual model/visible selection on pointer/Tab/Escape/native-command return, rapid and settled native Search transitions, other-field/peer/native-window focus, current-source changes while away, original receivers for delegated callbacks, dom/contentDOM identity, update/type compatibility, startup rebuild, mounted/lazy teardown/rebuild, theme/config/preview behavior and destruction/listener/scope cleanup. If public state/lifecycle/reentry is inadequate, STOP for human/design decision; no CSS-only cosmetic substitute, private fallback, source edit or after-theft refocus. Partial Search success is not full feasibility. [[c61]] [[c67]]

Only after that gate passes may the bounded adapter enter production. Refresh affected Task8 safety, Task9 actual package/portable rollback and pre-cohort freeze, then complete exact-final-runtime floor/current Task10 source/native/history/authoring/actions/lifecycle/Find qualification. Preserve all11task IDs/22groups, historical Task5 ordering exception and every failure; Task10 stays incomplete and Task11 unadmitted until registered validation passes. Task11 retains original40typing samples/133Find rows/full1MiB dense entry/day workloads, original clocks/focus/300ms gap/2MiB messages and unchanged1500ms/500ms/150ms/2s/4ms limits. S003 failed floor1991.5ms/resumed1829.6ms and withheld current evidence remain historical failures, never waived by a design permission.

S004 public selection-ownership amendment (revision11; supersedes HLD10 only where explicitly stated below). The r3 configured-browser handoff passed32of35 aggregate checks but lost the outer selection on explicit return, foreground whole-node selection and reversed range: inner1/1 or4/1 remained correct while outer became text56/56. Baseline theft reproduced, source/document stayed unchanged, and owned children closed. This is failed feasibility, not native qualification or production acceptance. The outer-selection reader and focused CodeMirror bridge are static hypotheses; exact runtime attribution is not yet established. [[c70]] [[c71]] [[c72]]

Still-open Task10 may qualify the following narrow public policies after this HLD and revised S004 LLD/PLAN receive separate human approval. First trace selection-changing transactions through documented public plugin/transaction/CodeMirror extension observation without changing focus, source, scheduling or input. Bind actual runtime/type/package identities and compare an unchanged common causal workload with the original baseline; candidate-only compatibility cases must be reported separately. Do not claim identical workloads when they differ. No private observers, method/prototype patches or vendor edits.

Public selection ownership: the adapter may add NodeView.ignoreMutation even when the original optional callback is absent, solely to prevent duplicate DOM-selection interpretation wholly inside this exact live CodeMirror text surface when its existing documented inner-to-outer transaction bridge owns that selection. Verify both current DOM selection endpoints, CodeMirror contentDOM identity, owning NodeView/nodeDOM and current model ownership through public APIs. Exclude cross-node/cross-editor ranges, detached/stale/unknown owners, controls, captions and composition transitions not proven safe. Do not blanket-ignore selection changes or suppress model/source updates. For nonselection DOM mutations preserve the original callback with its receiver when present; when absent preserve ProseMirror's documented default opaque/contentDOM behavior. Outside the narrow owned-inner-selection case preserve original selection callback/default behavior. LLD must define fallback precisely and test all branches. A missing safe public owner mapping or bridge fails feasibility; it never authorizes swallowing mutations. [[c72]] [[c73]]

Foreground whole-node selection: original selectNode remains forbidden for focus transfer; verified exported selected state remains the display authority. As an explicit exception to the previous blanket display-focus-neutral requirement, when the current model selects this exact code node AND only that same mounted CodeMirror text surface already owns DOM focus, the adapter may synchronously retarget focus to the owning outer editor DOM with preventScroll. It must preserve current NodeSelection/document identity and never call a model-to-inner text handoff. It may not acquire focus from a native window, sibling/peer editor, query, language/menu/copy/preview control, caption or detached/unmounted surface. Background selection display remains strictly focus-neutral. A single-entry exact-view recursion guard must clear in finally and refuse stale/disposed identities; detailed LLD must handle nested transitions without cached replay. This is prevention within the already-focused editor, never after-theft refocusing of Search.

Explicit validated native-command return may synchronize only the current same-owner model TextSelection via public NodeView.setSelection with fresh getPos/nodeDOM/range/source-version checks. Pointer, Tab and in-pad Find Escape retain their genuine current selection and must not replay a cached model/callback range. Whole-node/cross-node selections never become inner text merely to focus. Anchor/head direction is an exact invariant, including reverse user selection and subsequent native commands/Undo. Installed CodeMirrorBlock.forwardUpdate uses sorted from/to; public ownership must be shown compatible with this existing behavior. This amendment does NOT authorize intercepting private forwardUpdate or adding a compensating forced-selection repair loop. If documented public seams cannot preserve direction and all selection kinds, stop for a separately approved owned-NodeView/upstream choice rather than broadening this adapter. [[c74]]

All previous contracts remain except these two explicit extensions (narrow optional ignoreMutation policy and foreground exact-owned-text focus retarget). Preserve original delegated callback receivers/return values, DOM/contentDOM/type compatibility, lazy mount/teardown, settings/theme/preview/caption/language/copy controls and native source/proof/history authority. S001 retains rendering/sc1, S002 saved-only list/index, S003 live Find/current requests and timing limits. No service, public IPC, persisted metadata, source-format change, vendor-private fields, renderer/library replacement, CSS-only selection state, fake inputs or selection clearing.

Use one fixed aggregate configured-browser matrix so independent cases continue after nonstructural assertion failures, with unconditional cleanup; structural failures abort safely and leave remaining cases unverified. Include public transaction-origin traces, exact model kind/anchor/head and visible direction, foreground/background text/node/cross-node ranges, editable/locked states, pointer/Tab/Find Escape/native commands, canonical source updates and Undo while away, control/IME/caption/lazy/folded behavior, update/config/rebuild and balanced teardown. A freshly frozen genuine current-native negative-control comparison and the complete existing compatibility matrix are also mandatory. Keep the original causal input/source/configuration constant across baseline/candidate; disclose separate compatibility stages. Any failed or inconclusive ownership, directional, lifecycle or native check stops retries/integration for human/design decision.

Only a complete feasibility pass permits production wiring; then refresh affected Task8 safety and Task9 actual package/rollback/freeze, followed by exact-final-runtime floor/current Task10 native qualification and registered validation. Original11tasks/22groups and23LLD subject rows remain, with amended PublicViewCompatibilityGate covered under historical Task1 plus current Task10 obligations (no relabeling). Task10 remains failed/incomplete and Task11 unadmitted. Preserve every r1/r2/r3/native/styling/selectNode/diagnostic failure and original Task5 ordering disclosure. Task11 retains40typing samples/133Find rows/full1MiB dense entry/day workloads,300ms gap,2MiB messages and unchanged1500ms/500ms/150ms/2s/4ms limits; S003 failed floor ordinary1991.5ms/resumed1829.6ms and withheld current evidence are not waived.

S004 pinned dependency bridge amendment (revision12; explicit exception to the earlier no-vendor-source-patch rule). The corrected public-ownership-r2 run establishes an actual directional failure: trusted reverse keyboard selection remains inner anchor5/head2 but the outer model records29/32 instead of32/29. Public transaction call-origin traces identify the configured Milkdown7.23.0 forwardUpdate bridge, which derives sorted from/to endpoints and compares sorted outer bounds. The candidate passes the three earlier focus/model-collapse checks and41of42observations, but complete feasibility and native acceptance remain FAILED/unverified. No code/source/history corruption beyond the observed directional mismatch is inferred. [[c76]] [[c77]]

Chosen scope: retain the configured Milkdown/Crepe renderer, public focus adapter, controls/settings, lazy lifecycle and both libraries. Still-open S004Task10 may correct only this bridge through a repository-reviewed source delta applied to an exact provenance-bound dependency input and delivered as an immutable pinned dependency artifact. This expressly permits editing the vendor SOURCE definition of forwardUpdate for this narrow fix; it does not permit calling/replacing/intercepting private methods or fields at runtime, monkey-patching prototypes, filtering away transactions, compensating selection-repair loops, replacing the renderer/NodeView, or weakening exact directional equality. Every other vendor patch/library-change prohibition remains.

Directional semantics: translate the CURRENT inner anchor and head separately to outer document positions and preserve their order when constructing the outer TextSelection. Compare outer anchor/head with the translated current anchor/head, so direction-only changes with identical bounds are synchronized. Preserve existing focus/updating guards, document-change application, position mapping and transaction/source/history behavior; selection-only synchronization must not edit document content or add document-history operations. Do not reduce either selection to sorted bounds, force a node/cross-node selection into text merely to focus, cache/replay stale ranges, or alter Unicode/line-ending/source admission rules. The existing exact-owned-text whole-node retarget and public mutation-ownership policies remain subject to full qualification. Any wider needed bridge or lifecycle change stops for a separately scoped design decision. [[c77]]

Delivery/provenance: the initial source baseline is the currently pinned7.23.0 dependency, not an unverified automatic upgrade. The chosen initial delivery is a reproducible repository-tracked patch transformed into an immutable dependency artifact; detailed LLD must name exact upstream package/source input and integrity, narrow patch, builder/toolchain, output/package identity and checksum, resolver/lock integration and clean-install entrypoints before implementation. Preserve license/notices and record the downstream delta distinctly; never label modified bytes as registry-authenticated upstream bytes. A published upstream fix is a later replacement only after separately qualifying its exact pinned version and unrelated changes; no ready release is claimed here. A fork/source patch does not authorize external publishing, PRs or messages.

All consumers of the code renderer must resolve the same exact patched artifact and dependency identities: configured live editor, direct configured browser/native fixtures, relevant worker builds, production bundler and packaged VSIX. The unpatched artifact is retained only for a deliberately isolated negative-control path. No source-only edit while bundling stale compiled JS, patched test-only copy while shipping unpatched output, mixed duplicate components/CM/PM/Vue identities, or ambient node_modules drift is acceptable. Build preparation must be explicit, deterministic and owned: do not mutate another checkout's shared/symlinked or live node_modules, global CLI installations or already-running builds. Use an owned isolated staging/build input and immutable output, with exact manifest/lock/resolution metadata. Missing patch, wrong input/version, unexpected/multiple matches, stale output, integrity mismatch or inconsistent consumer resolution fails before readiness/bundling/publication. Repeated preparation must verify the expected artifact without double-applying; never silently skip, fuzz-apply or fetch a moving branch. Existing owned build/test coordinator remains authoritative; details may not invent a second unowned build path. [[c78]] [[c79]] [[c80]]

After this HLD and revised S004LLD/PLAN are separately approved, first qualify dependency reproducibility and actual module resolution on clean inputs, then one freshly frozen bounded configured-browser and genuine current-native feasibility cohort. Preserve public-ownership-r1's incorrect-focus result, public-ownership-r2's confirmed directional failure and every older attempt. Common negative-control core must reproduce original focus theft and the original bridge direction failure on immutable unpatched inputs; candidate must show correct current selection and focus. Because dependency bytes necessarily differ, record exact unpatched/patched hashes and the intended source delta; keep user input, document/corpus, remaining configuration, host and observation policy constant. Do NOT claim identical whole bundle bytes across different dependency artifacts or change timing/workload to obtain a passing baseline. Separate candidate-only compatibility scenarios explicitly. If the negative control cannot reproduce or another seam is inadequate, stop rather than select a passing retry.

Required directional regressions include real reverse pointer/keyboard ranges, forward-to-reverse and reverse-to-forward changes at identical bounds, caret movement and layout/focus changes, existing native-command return, Find/Escape, lock changes, canonical external replacement and native Undo/Redo while away. Verify exact inner/outer anchor/head/kind and current source/text mapping, not merely selected characters or collapsed-range equality. Preserve all existing41partial passing observations and the full default/delegation/duplicate-owner/composition/control/caption/fold/preview/theme/lazy/rebuild/scope/cleanup requirements; mocks/type/source inspection supplement actual runtime proof. Test source/doc identity and history for selection-only transitions plus correct document edits under the existing independent proof/native authority. No performance optimization or validator/source-equivalence waiver is included.

Only complete dependency provenance AND full public/browser/current-native feasibility permit product wiring. Then refresh affected Task8cross-story/source/history safety, Task9actual patched VSIX/portable old fallback/rollback and pre-cohort freeze, followed by exact-final-runtime BOTH-host Task10authoring/actions/15-role lifecycle/Find/source/IME/control/native-focus registered validation. Rollback restores a qualified prior dependency/runtime artifact without rewriting Markdown or deleting/reinterpreting drafts; source/proof/recovery remain native-owned. Maintain the downstream patch until a qualified upstream replacement removes it atomically; never silently drop it during an install or upgrade.

S001 retains rendering/sc1/native source/proof/history authority, S002 saved-only index/list and S003 live Find/current request/latency contracts. No service, IPC, persisted entity/metadata, format/schema/codec change, new user control or owned renderer is introduced. Original11tasks/22groups/23LLDsubject rows and historical t1–9outcomes/Task5ordering disclosure remain; the new dependency obligations are open Task10work under its existing two live groups, not a relabeling of historical Task1pass. Task10 remains failed/incomplete and Task11unadmitted until registered validation passes. All original40typing/133Find/full1MiB dense entry/day workloads,300ms gap,2MiB messages and1500ms/500ms/150ms/2s/4mslimits, plus S003failed ordinary1991.5ms/resumed1829.6ms and withheld current evidence, remain unchanged.

## 3. Architecture shape

The existing three layers remain: client editor/host boundary owns document interactions and sc1; daemon index owns sc2; daemon list read-model owns sc3. The Milkdown model drives presentation while the VS Code TextDocument is canonical. Versioned transactions pass through the host bridge; host-origin edits, undo/redo and external changes synchronize back without echo or a second independent undo history. The exact transaction/patch policy is an S001 LLD requirement. This is explicit user-directed backflow; old DEF k3 is not claimed satisfied. [[c40]] [[c42]]

Selection -> display an accessible Send popup is local UI only. Click -> capture selected text and document identity/version -> validate/bound it in the host -> reveal chat and insert without submission. No clipboard, two-view split or automatic agent context. Read-only is insrc-owned; Send remains usable while locked. [[c40]] [[c41]]

Relationships: one URI has one TextDocument per window and may have multiple views. Each view owns transient selection/lock state and subscribes to that document; explicit selection snapshots feed the existing chat route. Daemon graph/index relationships and sc1/sc2/sc3 ownership are unchanged. Prose documents these cardinalities; a sequence companion documents changed interaction order. [[c42]]

Ownership remains one shared configured codec consumed by the editor/observer and configured worker, with independent native source admission. The serializer compatibility repair changes an internal text representation during deliberate edits; it creates no new public boundary. Existing component/sequence/UX definitions remain relevant and are retained. No ERD is needed because no entity relationship changes.

This amendment changes supported source representation only: one eligible root empty paragraph corresponds to one canonical standalone `<br />` source block. It adds no entity, ownership/cardinality or public interface. Existing sequence/component/UX definitions remain applicable and are retained at synthesis; no new ERD is needed. Saved relevance search continues matching literal saved Markdown (so marker characters may match a source query); previews still use the first three physical body lines. Live Find continues matching rendered live document text, where the empty paragraph contributes no literal tag text. Do not silently introduce rendered-text saved indexing or raw-source live Find. [[c54]]

S004 readonly code-block focus ownership amendment: still-open S004 Task10 may repair the S001-owned editor integration for the directly traced focus theft in locked code blocks. Native workbench Search must retain focus after its shortcut; background readonly selection synchronization must not call a focus-taking code-block path while another control or native document owns focus. S001 retains rendering, sc1 and native source/proof/history authority. Use only documented public editor/plugin/node-view contracts; preserve correct selection synchronization when the user explicitly returns, in-pad Find/query/Escape focus, IME, keyboard/mouse selection, pane isolation and teardown. Do not access vendor-private state, monkey-patch library prototypes, replace CodeMirror/Milkdown, clear or rewrite native/DOM selections to suppress the symptom, synthesize source edits, or refocus Search after theft. Detailed S004 LLD/PLAN approval and a fixed actual-configured/public-seam feasibility gate precede product changes; if no adequate public seam works, stop for human decision. Retain original11tasks/22groups and all native/diagnostic failures. New runtime changes require affected cross-story/source/native-history/package/rollback/both-host correctness and unchanged full-bound typing/Find/dense qualification. No timing, sample, focus-observation or size waiver and no new service, IPC or persisted metadata. [[c58]] [[c59]]

Focus ownership is an ephemeral interaction boundary: one native document/control owns focus at a time; background pane/node-view synchronization must not acquire it. The extension-host/native source authority and one-to-many pane ownership remain unchanged. Existing component and UX definitions remain applicable because no component dependency or layout changes. The sequence definition extends the existing Send scenario with an independent proposed workbench-focus handoff.

S004 focus-neutral node-selection amendment (supersedes HLD9's insufficient setSelection-only feasibility approach): still-open S004 Task10 may adapt the S001-owned configured code-block view through its exported typed public contract. Milkdown components7.23.0 exports CodeMirrorBlock and declares selected as a public reactive boolean; installed source uses that value for selected styling and lazy teardown. The proposed adapter may update that authoritative public selected value instead of calling the focus-taking original selectNode. This is an explicit exception to literal original selectNode delegation, preserving selection-display/lifecycle behavior rather than its unwanted focus side effect. It is NOT permission to skip selection rendering, mutate undocumented/private fields, patch methods/prototypes, or replace the renderer or either library. Exact package/type/runtime support must be established before integration; a missing or incompatible exported seam fails closed. [[c61]] [[c62]] [[c63]] [[c64]]

Selection display and synchronization must be focus-neutral in every NodeView callback, including background NodeSelection and lazy callbacks. Preserve the actual current model selection and its direction/range, visible selected/deselected state, native source/proof/history authority, locked/editable behavior and complete draft recovery. Only an existing validated explicit native focus request or genuine pointer/keyboard return may transfer focus; use current selection, never replay cached callback arguments, and clear any exact-pane synchronous focus-only scope in finally. Do not turn a whole-node selection into an inner text selection as a background focus side effect. SetSelection's skipped inactive work must be synchronized correctly on explicit return; node selection display alone must not focus CodeMirror. Preserve standard intentional user selection/editing, IME and cross-editor keyboard movement. [[c64]] [[c65]]

Keep the configured renderer, language/copy/preview controls and settings, normal keybindings/read-only updates, public Find extensions and lazy/folded/preview/caption reveal, one Milkdown/Crepe pane and one native .md TextDocument. S001 retains rendering/sc1/native authority; S002 saved-only list/index and S003 live Find/current request/deadlines remain unchanged. No new shared/public IPC, service, persisted data, format or library upgrade. An owned NodeView or upstream upgrade remains a separate design choice, not a fallback authorized by this revision. [[c66]]

After this HLD and revised S004 LLD/PLAN are separately approved, first freeze a bounded public-state configured-browser and genuine current-native causal fixture. Preserve the original baseline theft, corrected selected-style expectation and reproduced selectNode failure. Prove both selection callbacks, actual model/visible selection on pointer/Tab/Escape/native-command return, rapid and settled native Search transitions, other-field/peer/native-window focus, current-source changes while away, original receivers for delegated callbacks, dom/contentDOM identity, update/type compatibility, startup rebuild, mounted/lazy teardown/rebuild, theme/config/preview behavior and destruction/listener/scope cleanup. If public state/lifecycle/reentry is inadequate, STOP for human/design decision; no CSS-only cosmetic substitute, private fallback, source edit or after-theft refocus. Partial Search success is not full feasibility. [[c61]] [[c67]]

Only after that gate passes may the bounded adapter enter production. Refresh affected Task8 safety, Task9 actual package/portable rollback and pre-cohort freeze, then complete exact-final-runtime floor/current Task10 source/native/history/authoring/actions/lifecycle/Find qualification. Preserve all11task IDs/22groups, historical Task5 ordering exception and every failure; Task10 stays incomplete and Task11 unadmitted until registered validation passes. Task11 retains original40typing samples/133Find rows/full1MiB dense entry/day workloads, original clocks/focus/300ms gap/2MiB messages and unchanged1500ms/500ms/150ms/2s/4ms limits. S003 failed floor1991.5ms/resumed1829.6ms and withheld current evidence remain historical failures, never waived by a design permission.

Relationship impact: each pane owns one ephemeral adapter per EditorView, with one wrapper per configured code NodeView; each wrapper refers to that original instance's exported selected state. Ownership and teardown remain with its EditorView, with no cross-pane shared state. The extension host remains canonical for document changes; selection-display updates have no native edit, proof or persistence authority. Existing component/UX definitions are retained because no new component/service or layout is introduced; the sequence is updated to distinguish display from deliberate focus transfer. No ERD is needed.

Revision11 interaction boundary: per pane, one EditorView owns its transient adapter; each live code NodeView maps to its own optional mounted CodeMirror text surface. Inner-only DOM selection is owned through the existing public bridge; the outer view retains whole-node/cross-node authority. No durable relationship changes. Existing component/UX definitions remain relevant; the sequence is extended for selection ownership. No ERD is needed. The explicit revision11 exceptions supersede only the conflicting HLD10 optional-callback and foreground display-focus rules.

Revision12 build-input relationship: one exact pinned upstream components input plus one reviewed directional patch produces one immutable patched dependency artifact identity. Every production/test renderer consumer resolves that same identity; negative controls explicitly resolve a separate isolated unpatched identity. The adapter still owns one transient registry per EditorView and one entry per configured NodeView; no persistent/source ownership changes. This is a build dependency correction, not a new runtime component/service. The sequence definition will distinguish artifact preparation/verification from normal selection forwarding; existing component and UX definitions remain valid. Prose states build-input ownership/cardinality; no ERD is needed.

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)
- [Component dependencies](./component-dependency.html)

## 5. Shared contracts

### 5.1 sc1: ScratchpadRef

**Owner Story:** `s1`
**Consumed by:** `s2`, `s5`, `s7`, `s8`, `s9`

**Purpose:** The one cross-cutting note-identity primitive every link-, lifecycle-, and citation-facing story needs: a stable reference to a scratchpad that survives rename/move/archive/restore. Owned at s1 (the Epic's root) because s2 — which depends only on s1, not on s7 where identity is semantically 'about' — also needs it for the k2 tie-break.

**Interface sketch (type-level):**

```
interface ScratchpadRef {
  readonly repo: string;     // absolute registered repo path, or the well-known home-dir scope
  readonly stableId: string; // survives rename/move/archive/restore (s7)
}
```

**Assumptions cited:** [[c4]] [[c16]]

### 5.2 sc2: LinkResolutionAndBacklinks

**Owner Story:** `s5`
**Consumed by:** `s6`

**Purpose:** The daemon-backed, private, repository-keyed index k4 requires: qualified link-target identity across note/file/symbol/artifact, its resolution state (resolved/ambiguous/missing/unavailable), and the backlink query s6 reads. Owned by s5 (the authoring story), consumed by s6 (its direct dependent).

**Interface sketch (type-level):**

```
type LinkTargetKind = 'note' | 'file' | 'symbol' | 'artifact';

interface QualifiedLinkTarget {
  readonly kind: LinkTargetKind;
  readonly repo: string;
  readonly ref: string;       // stableId | path#qualifiedName | path | canonicalArtifactId
  readonly version?: string;  // qualified-target syntax version marker
}

type LinkResolutionState =
  | { readonly status: 'resolved'; readonly target: QualifiedLinkTarget }
  | { readonly status: 'ambiguous'; readonly candidates: readonly QualifiedLinkTarget[] }
  | { readonly status: 'missing' }
  | { readonly status: 'unavailable'; readonly reason: string };

interface BacklinkEntry {
  readonly source: ScratchpadRef;
  readonly target: QualifiedLinkTarget;
}

interface BacklinkQuery {
  readonly target: QualifiedLinkTarget;
}

interface BacklinkQueryResult {
  readonly entries: readonly BacklinkEntry[];
}
```

**Assumptions cited:** [[c4]] [[c14]]

### 5.3 sc3: ScratchpadListReadModel

**Owner Story:** `s2`
**Consumed by:** `s10`

**Purpose:** The daemon-served list/preview/title source s2 needs (closing the gap: listScratches() does no content reads today), extended by s10 with a tags field.

**Interface sketch (type-level):**

```
interface ScratchpadListEntry {
  readonly ref: ScratchpadRef;
  readonly title: string;                     // non-lossy, distinct from the id slug
  readonly previewLines: readonly string[];   // first 3 body lines, k2
  readonly mtime: number;
  readonly tags?: readonly string[];          // s10 extension point
}

interface ScratchpadListQuery {
  readonly limit: number;   // 10 (chat menu) or 20 (list panel), k2
  readonly search?: string; // list-panel relevance query, k1
}
```

**Assumptions cited:** [[c1]] [[c16]]

## 6. Story boundaries

### 6.1 Story STORY-2846f076fd5f785f-s1

**Owns:** `sc1`

Milkdown + Crepe hosted in one VS Code CustomTextEditorProvider pane is private to s1. It owns rendering/editing, per-pane lock/pencil controls, explicit selection Send popup, versioned transaction/document synchronization, local asset packaging and TextDocument lifecycle integration. It preserves the .md file and sc1 identity, replaces the old textarea/save protocol atomically and retains browse/new/delete/send/list-refresh behavior. Locked mode keeps selection and Send available; a custom tooltip may be needed because default formatting toolbars can hide when read-only. No s8 attachments, s7 metadata persistence, backlinks or search ranking are implemented here. Scheduling compatibility repair: S003's existing open task10 may repair obsolete, unaccepted configured-renderer validation scheduling in the reused S001 pane modules. This is not an ownership transfer: S001 retains sc1, rendering/editing, the validator proof lifecycle and all native TextDocument/recovery/action authority; the independent native host verifier and its document-owned executor are unchanged. The detailed S003 LLD must specify safe retirement, readiness, epoch fencing, accepted-handoff protection and failure handling before implementation. No shared contract, public IPC, storage representation or additional feature surface is introduced. [[c44]] [[c45]] Under this revision, still-open S003 task10 may also repair the shared configured serializer for the confirmed ordinary text-edge whitespace loss: represent otherwise discarded spaces with standard Markdown character references so accepted drafts reparse to the exact intended text and marks. S001 retains codec ownership. Use one shared configuration for live editor and configured worker; keep fixed engine/client class/host source verifier, exact intent equality and source-span checks intact. Do not trim intent or silently relocate marks, patch vendor internals, rewrite notes on open or alter source/protocol/storage/schema/identity contracts. No blanket normalization or entity substitution inside code, destinations or raw protected syntax. Unsupported shapes stay refused with original and copyable draft retained. Any encoded expansion is subject to the existing final1MiB note/2MiB message bounds, with no truncation or bound waiver. Detailed LLD must define precise coverage, escaping, mark/Unicode/CRLF/code/caption and hostile-input parity checks; prototype success is not build qualification. [[c49]] [[c50]] [[c51]]

S004 empty-body compatibility amendment: still-open S004 task5 may repair the S001-owned shared configured codec and closed source admission solely to preserve focusable empty root paragraphs in nontrivial documents using canonical standalone `<br />`. This intentionally extends the editable source subset only for that exact representation; it is not general HTML support. Preserve truly empty documents, nested paragraph/list/table behavior, exact intended-document equality, source fingerprints/protected spans and both independent verification paths. Use existing public schema configuration in renderer and configured worker; do not add node types, persisted metadata, public IPC, a second editor, vendor patches, implicit Save/Send or rewrite on open. Reject all other HTML, attributes, inline/nested marker uses and noncanonical variants. Detailed S004 LLD/PLAN must define contextual eligibility, raw marker grammar, failure/recovery, source preservation, Unicode/CRLF and final1MiB/2MiB expansion checks, then obtain explicit approval before implementation. Existing S001 ownership and completed-story records remain intact; new codec/runtime changes require affected cross-story, hostile-source, exact source/native Undo/Redo, packaged and both-host full-bound requalification. Prototype parsing success is not acceptance. [[c52]] [[c53]] [[c55]]

S004 readonly code-block focus ownership amendment: still-open S004 Task10 may repair the S001-owned editor integration for the directly traced focus theft in locked code blocks. Native workbench Search must retain focus after its shortcut; background readonly selection synchronization must not call a focus-taking code-block path while another control or native document owns focus. S001 retains rendering, sc1 and native source/proof/history authority. Use only documented public editor/plugin/node-view contracts; preserve correct selection synchronization when the user explicitly returns, in-pad Find/query/Escape focus, IME, keyboard/mouse selection, pane isolation and teardown. Do not access vendor-private state, monkey-patch library prototypes, replace CodeMirror/Milkdown, clear or rewrite native/DOM selections to suppress the symptom, synthesize source edits, or refocus Search after theft. Detailed S004 LLD/PLAN approval and a fixed actual-configured/public-seam feasibility gate precede product changes; if no adequate public seam works, stop for human decision. Retain original11tasks/22groups and all native/diagnostic failures. New runtime changes require affected cross-story/source/native-history/package/rollback/both-host correctness and unchanged full-bound typing/Find/dense qualification. No timing, sample, focus-observation or size waiver and no new service, IPC or persisted metadata. [[c58]] [[c59]]

### 6.2 Story STORY-2846f076fd5f785f-s2

**Owns:** `sc3`
**Depends on:** `sc1`

The chat-menu cap-10 rendering, the list panel's cap-20/3-line-preview/delete UI, and the relevance-ranking algorithm itself (title-first, tie-break via sc1's stableId) are private to s2; sc3 exposes only the read-model shape (title/preview/mtime), not the ranking logic.

### 6.3 Story STORY-2846f076fd5f785f-s3


Find-in-note's match highlighting, wraparound navigation, and collapsed-section reveal operate entirely on the open editor's live text buffer — no cross-story data or contract is produced or consumed. For the still-open task10 only, S003 may implement and qualify the explicitly permitted scheduling and lossless serializer compatibility repairs in reused S001 renderer internals described in the S001 boundary. It does not take ownership of those internals, alter source/proof authority or add a new shared/public contract. Existing tasks1-9 and completed-story records remain historical evidence; the repair needs approved detailed design and full current-runtime requalification. [[c46]] Under this revision, still-open S003 task10 may also repair the shared configured serializer for the confirmed ordinary text-edge whitespace loss: represent otherwise discarded spaces with standard Markdown character references so accepted drafts reparse to the exact intended text and marks. S001 retains codec ownership. Use one shared configuration for live editor and configured worker; keep fixed engine/client class/host source verifier, exact intent equality and source-span checks intact. Do not trim intent or silently relocate marks, patch vendor internals, rewrite notes on open or alter source/protocol/storage/schema/identity contracts. No blanket normalization or entity substitution inside code, destinations or raw protected syntax. Unsupported shapes stay refused with original and copyable draft retained. Any encoded expansion is subject to the existing final1MiB note/2MiB message bounds, with no truncation or bound waiver. Detailed LLD must define precise coverage, escaping, mark/Unicode/CRLF/code/caption and hostile-input parity checks; prototype success is not build qualification. [[c49]] [[c50]] [[c51]]

### 6.4 Story STORY-2846f076fd5f785f-s4


The entry-boundary/timestamp Markdown convention, day-grouping, and the Undated bucket are private to how one note's content renders; no story downstream of s4 in the Epic's dependency graph consumes dated-entry structure, so it is not exposed as a shared contract.

S004 empty-body compatibility amendment: still-open S004 task5 may repair the S001-owned shared configured codec and closed source admission solely to preserve focusable empty root paragraphs in nontrivial documents using canonical standalone `<br />`. This intentionally extends the editable source subset only for that exact representation; it is not general HTML support. Preserve truly empty documents, nested paragraph/list/table behavior, exact intended-document equality, source fingerprints/protected spans and both independent verification paths. Use existing public schema configuration in renderer and configured worker; do not add node types, persisted metadata, public IPC, a second editor, vendor patches, implicit Save/Send or rewrite on open. Reject all other HTML, attributes, inline/nested marker uses and noncanonical variants. Detailed S004 LLD/PLAN must define contextual eligibility, raw marker grammar, failure/recovery, source preservation, Unicode/CRLF and final1MiB/2MiB expansion checks, then obtain explicit approval before implementation. Existing S001 ownership and completed-story records remain intact; new codec/runtime changes require affected cross-story, hostile-source, exact source/native Undo/Redo, packaged and both-host full-bound requalification. Prototype parsing success is not acceptance. [[c52]] [[c53]] [[c55]] User-approved UX remains: edits/appends stay in the original block and preserve its original date/offset; only the single bottom pencil action creates a new block at the top of its correct day. Preserve current t1–t4 passing records and all failed attempts; do not call task5 complete before current implementation/validation.

S004 readonly code-block focus ownership amendment: still-open S004 Task10 may repair the S001-owned editor integration for the directly traced focus theft in locked code blocks. Native workbench Search must retain focus after its shortcut; background readonly selection synchronization must not call a focus-taking code-block path while another control or native document owns focus. S001 retains rendering, sc1 and native source/proof/history authority. Use only documented public editor/plugin/node-view contracts; preserve correct selection synchronization when the user explicitly returns, in-pad Find/query/Escape focus, IME, keyboard/mouse selection, pane isolation and teardown. Do not access vendor-private state, monkey-patch library prototypes, replace CodeMirror/Milkdown, clear or rewrite native/DOM selections to suppress the symptom, synthesize source edits, or refocus Search after theft. Detailed S004 LLD/PLAN approval and a fixed actual-configured/public-seam feasibility gate precede product changes; if no adequate public seam works, stop for human decision. Retain original11tasks/22groups and all native/diagnostic failures. New runtime changes require affected cross-story/source/native-history/package/rollback/both-host correctness and unchanged full-bound typing/Find/dense qualification. No timing, sample, focus-observation or size waiver and no new service, IPC or persisted metadata. [[c58]] [[c59]] Revision11 permits only the bounded public selection-ownership experiment specified in Framework summary under open Task10; revised LLD/PLAN and complete feasibility precede integration. S001 rendering/source authority and all original task/gate identities remain. Revision12 permits only the explicitly bounded immutable dependency-source bridge correction and reproducibility/resolution qualification during open Task10. S001retains renderer/source ownership; no code renderer replacement or general vendor patching.

### 6.5 Story STORY-2846f076fd5f785f-s5

**Owns:** `sc2`
**Depends on:** `sc1`

The link-target picker UI and the qualified-target Markdown syntax (percent-encoded target segments, versioned, per the HLD's resolved open question) are private to s5; sc2 exposes only the resolved-reference and backlink-query shape s6 consumes, not the authoring UI or syntax.

### 6.6 Story STORY-2846f076fd5f785f-s6

**Depends on:** `sc2`

The backlink view's grouping-by-source-note rendering, on the pad and on file/symbol surfaces, is private UI; no story is downstream of s6 in the Epic's graph, so it exposes no further contract.

### 6.7 Story STORY-2846f076fd5f785f-s7

**Depends on:** `sc1`

The archive/restore state machine, the permanent-delete confirmation flow, and the decision of where stable ID/repo-association/archive-state are actually persisted are private to s7; it extends sc1's bare ScratchpadRef with lifecycle state but does not re-expose that lifecycle representation as a further contract, since s8/s9/s10 only need sc1's identity.

### 6.8 Story STORY-2846f076fd5f785f-s8

**Depends on:** `sc1`

The attach-to-turn picker UI, the removable-preview rendering, and revision-pinning for a queued turn are private to s8; it consumes sc1 to cite the note and exposes no further contract, since only s9 depends on s8 and s9's own need (provenance link) is satisfied by sc1 directly.

### 6.9 Story STORY-2846f076fd5f785f-s9

**Depends on:** `sc1`

The promote-to-draft action's brainstorm/ISSUE routing and idempotent-retry handling are private to s9; no story is downstream of s9 in the Epic's graph.

### 6.10 Story STORY-2846f076fd5f785f-s10

**Depends on:** `sc3`

The tag-filter UI and starter-template catalog are private to s10; it extends sc3's list read-model with the tags field but no story is downstream of s10 in the Epic's graph.

## 7. Non-functional targets

- **Performance:** The list panel (s2) must not re-parse every on-disk pad file per render; sc3's read-model is served from the daemon's index instead. Backlink-query latency targets and the note-size cap for sc2's new daemon IPC are explicitly an open PRD decision (DEF §8) to resolve before s2/s5/s6 build. Avoid full reparses/echo loops on selection updates; set a supported note-size/performance budget in S001 LLD. S003 qualification retains full1MiB source and2MiB messages, the300ms trailing typing gap with no continuous-typing maximum wait, <=150ms median trusted-keystroke render and <=1500ms ordinary p95/latest sustained/burst/resumed canonical acknowledgement. Query-to-two-RAF-paint p95<=500ms, mounted navigation p95<=150ms and lazy reveal<=2s remain. A superseded unaccepted renderer validation must not force the latest idle candidate to wait for a full obsolete validation; one live configured executor and one newest candidate bound resource ownership. Only the renderer may opt into safe retirement; native host verification stays independent and unchanged. These are design/qualification requirements, not a performance claim: final current resumed1681.2ms remains failed until corrected and rerun on both required hosts with all40typing samples, all slow/cold/failed attempts, exact resource/source/runtime/tool/corpus hashes and owned cleanup. [[c44]] [[c45]] [[c46]] Updated historical disclosure: S003 completed only by explicit human override; corrected floor ordinary typing p95 was1991.5ms and resumed1829.6ms, with current cohort withheld. Earlier1681.2ms remains historical, not the latest qualified outcome. No S004 compatibility permission clears those failures, changes samples/clocks/hosts/focus, or relaxes the1500ms/4ms/1MiB/2MiB gates. [[c57]]
- **Security:** The home-dir scratchpad store stays outside repo enrollment per k4; the daemon's new index only joins validated target identity (sc1/sc2), never widening default document search or repo registration to the store itself. Bundle editor assets locally under CSP. Validate bridge actions, target URI and version; no arbitrary file paths, command dispatch or cloud calls from document content. Library AI features remain disabled. Native I/O follows accepted VS Code behavior; guarded store operations remain distinct. The only new admissible markup is the exact standalone root empty-paragraph marker under the detailed closed rule. Attribute-bearing tags, scripts, comments, inline/nested variants and other HTML remain refused; no HTML renderer or execution capability is added. [[c52]] [[c53]] A patched artifact must retain provenance/license notices and exact integrity/resolution checks; no moving dependency input, hidden install-time fetch, runtime monkeypatch or shared-live-dependency mutation.
- **Observability:** Log identity/version and operation failures without note text. Surface unsupported syntax and synchronization errors while preserving original content/drafts. Distinguish fake tests from live host evidence. Retain BUILDround19/current-authoring failure, reproduction and all prototype outcomes. Source/codec hashes bind final safety, complete regression, native and full-bound performance requalification on both floor/current versions. Do not select a passing retry and omit a failed attempt. Retain S004 preflight failure and strict-equality safety characterization, prior native/byte-binding failures and all current hashes. Qualification must bind exact current assets/host worker and source, report actual execution versus evidence audit, and confirm owned cleanup. S004 t1–t4 gates are historical passes; changed-runtime evidence must be refreshed, never silently inherited. [[c52]] [[c56]] Preserve Task10 complete-diagnostic-audit failures and passive focus-event caller stack. Correctness diagnostics must use context-fenced non-focus-changing observation; an instrumented passing retry is not proof that the underlying focus defect was fixed. [[c58]] [[c59]] Revision11: retain public-state-r3 32/35failed aggregate, committed source and raw coordinator evidence; public tracing must distinguish observed cause from static inference. Do not retry unchanged failed cohorts or substitute typecheck/partial browser success for native acceptance. Revision12: bind upstream input integrity, patch/builder/output hashes, lock/resolution and actual bundle/VSIX bytes; preserve all baseline/candidate differences and prior failures. Public r2direction attribution is observed; a new dependency fix is proposed, not qualified.
- **Durability:** sc1's stableId must survive rename/move/archive/restore (s7); the daemon index's reconciliation strategy against the home-dir store's actual file state (so it never serves a stale binding indefinitely) is a design.story decision. Never write/normalize merely by opening a file. Unknown syntax, custom links and diagram fences must round-trip or unsafe edits must be refused with the original preserved. Never silently overwrite newer revisions. Validate cross-window conflict, undo/redo, reload and recovery against normal VS Code behavior. Scheduling repair must preserve accepted proof handoffs until exact canonical confirmation or explicit existing revocation; it must never kill an accepted handoff merely to satisfy a latency target, adopt an unverified base, skip fidelity checks or allow retired epochs to publish/accept/confirm. Latest work uses the actual canonical snapshot and a fresh independently verified base after retirement. Any retirement/startup/timeout failure retains staged Markdown and fails closed; native Save/Undo/Redo/autosave/lock/Send, deletion, conflict, reload and interruption/recovery barriers remain. Completed records, original failed qualification and original task/issue identities are not reset by this HLD revision. Exact whitespace is data: repair serialization of the reproduced ordinary trailing-space paragraph without weakening equality or native admission. Marked-edge whitespace or other vendor transformations must be proven lossless or remain safely refused; the text-only prototype is not claimed to cover them. S004 empty-body compatibility amendment: still-open S004 task5 may repair the S001-owned shared configured codec and closed source admission solely to preserve focusable empty root paragraphs in nontrivial documents using canonical standalone `<br />`. This intentionally extends the editable source subset only for that exact representation; it is not general HTML support. Preserve truly empty documents, nested paragraph/list/table behavior, exact intended-document equality, source fingerprints/protected spans and both independent verification paths. Use existing public schema configuration in renderer and configured worker; do not add node types, persisted metadata, public IPC, a second editor, vendor patches, implicit Save/Send or rewrite on open. Reject all other HTML, attributes, inline/nested marker uses and noncanonical variants. Detailed S004 LLD/PLAN must define contextual eligibility, raw marker grammar, failure/recovery, source preservation, Unicode/CRLF and final1MiB/2MiB expansion checks, then obtain explicit approval before implementation. Existing S001 ownership and completed-story records remain intact; new codec/runtime changes require affected cross-story, hostile-source, exact source/native Undo/Redo, packaged and both-host full-bound requalification. Prototype parsing success is not acceptance. [[c52]] [[c53]] [[c55]] Older rich clients may reject this newly supported source and must fall back safely to the existing text editor while preserving bytes; never remove markers or migrate notes automatically. Existing saved-source search/physical previews and live rendered-text Find policies are unchanged. [[c54]] S004 readonly code-block focus ownership amendment: still-open S004 Task10 may repair the S001-owned editor integration for the directly traced focus theft in locked code blocks. Native workbench Search must retain focus after its shortcut; background readonly selection synchronization must not call a focus-taking code-block path while another control or native document owns focus. S001 retains rendering, sc1 and native source/proof/history authority. Use only documented public editor/plugin/node-view contracts; preserve correct selection synchronization when the user explicitly returns, in-pad Find/query/Escape focus, IME, keyboard/mouse selection, pane isolation and teardown. Do not access vendor-private state, monkey-patch library prototypes, replace CodeMirror/Milkdown, clear or rewrite native/DOM selections to suppress the symptom, synthesize source edits, or refocus Search after theft. Detailed S004 LLD/PLAN approval and a fixed actual-configured/public-seam feasibility gate precede product changes; if no adequate public seam works, stop for human decision. Retain original11tasks/22groups and all native/diagnostic failures. New runtime changes require affected cross-story/source/native-history/package/rollback/both-host correctness and unchanged full-bound typing/Find/dense qualification. No timing, sample, focus-observation or size waiver and no new service, IPC or persisted metadata. [[c58]] [[c59]] Dependency rollback changes runtime/build inputs only; preserve exact native Markdown/drafts/history/recovery and existing unsupported-source fallback. A dependency correction cannot normalize notes on open.

## 8. Rollout

**Phase A — Milkdown editor foundation**

**Stories:** `s1`
**Flag:** `insrc.scratchpad.richEditor`

S001 establishes sc1 and the one-pane Milkdown/Crepe CustomTextEditorProvider. Before building, align and reapprove the DEF built-in-editor-only clauses and revised S001 LLD. Qualification of transaction sync, undo, locks, selection Send, assets and Markdown fidelity belongs to this phase.

**Backward compat:** Retain .md files and IDs, existing browse/new/delete and bounded explicit Send insertion. Replace the old document textarea/save channel atomically. Use normal VS Code save/conflict lifecycle. A disabled new rich-editor path opens the file as text with an explicit notice; never silently no-op or preserve the legacy custom document editor.

**Phase B1 — Link authoring + daemon backlink index**

**Stories:** `s5`
**Flag:** `insrc.scratchpad.backlinks`

Isolated from the rest of the P0 slice because s5 alone owns sc2, the Epic’s first new daemon-side persisted index and IPC contract; gating it separately lets the risky code ship behind insrc.scratchpad.backlinks without blocking s2/s3/s4/s7, which carry no daemon-index risk.

**Phase B2 — List, find, dated entries, lifecycle**

**Stories:** `s2`, `s3`, `s4`, `s7`

These four depend only on s1 (not on each other) and can land in parallel once Phase A ships; together with Phase B1's s5, they deliver sc3 (owned by s2) — one of the two contracts Phase C's consumers need. sc2 (owned by s5) ships separately in Phase B1. Split from s5 because none of these four stories touch the new daemon index's risk surface, so they should not sit behind its flag.

**Backward compat:** s2 changes existing, relied-upon behavior: the chat menu cap moves from 5 to 10 and the list panel moves from an unbounded table to a 20-item cap with previews — users with more than 20 existing pads must still be able to reach older ones via search. s7's identity work must not orphan pads created before stable IDs existed. For S003task10, first approve this boundary clarification and its detailed scheduling LLD; then requalify the unchanged full workloads before task11. Do not reset S001/S002 completion or S003 tasks1-9, change issue identities or relax latency/source bounds. Extend the still-open task10 repair only after HLD/LLD/PLAN approval to fix the confirmed ordinary text-edge serializer loss. Keep native dirty-delete, recovery and exact admission semantics, retain task IDs and every failed attempt, then repeat final-source safety/parity/regression/native/performance on both versions before task11. Historical S003 task10 instructions above describe its earlier repair permission; S003 is now completed by explicit override, with failed qualification retained. For S004 empty bodies: approve this specific HLD permission, then refresh/present/approve S004 LLD and PLAN before modifying S001-owned codec/admission. Preserve all existing Story/task identities and t1–t4 outcomes, but refresh affected current-runtime evidence. No on-open migration or marker removal; older rich clients must retain bytes and use their existing unsupported-source text fallback. Saved source search/previews remain literal while live Find sees decoded empty paragraphs. Include canonical marker overhead in unchanged limits and keep terminal native/performance gates last. S004 focus-neutral node-selection amendment: open Task10 may qualify a per-view adapter using the exported typed CodeMirrorBlock.selected state for focus-neutral node styling, alongside bounded text-selection/focus handling. S001 keeps renderer/native authority; other Story contracts remain. This replaces the insufficient setSelection-only approach, not the renderer/libraries. Full permission, scope, public-state/compatibility stop gate, required evidence and unchanged limits are specified in Framework summary. Separately approve revised LLD/PLAN before prototype/integration; preserve11tasks/22groups and all failures, refresh affected safety/package/native evidence and admit Task11 only after Task10 passes. [[c61]] [[c62]] [[c63]] Revision11: separately approve amended HLD/LLD/PLAN, then trace and freeze the public ownership candidate. Narrow ignoreMutation/foreground retarget permissions are conditional on complete aggregate browser and genuine native feasibility. Preserve all failed evidence and11tasks/22groups; production integration, Task8/9 refresh and final both-host Task10 precede unchanged Task11. Revision12: separately approve the narrow HLD source-patch exception, revised LLD and PLAN before preparing any patched dependency. Freeze verified upstream input/patch/builder/immutable output and consumer resolution; preserve all42r2observations and its failed directional result. Complete fixed unpatched/patched negative controls, public/browser/fresh-native feasibility, then bounded integration, Task8/9refresh and final both-host Task10 before unchanged Task11. No shared-live node_modules mutation or runtime monkeypatch.

**Phase C — Backlinks, cited context, and tags**

**Stories:** `s6`, `s8`, `s10`
**Flag:** `insrc.scratchpad.backlinks`

s6 consumes sc2 (owned by s5, Phase B1); s8 consumes sc1 as extended by s7's lifecycle (Phase B2) and needs s5's resolution (Phase B1); s10 consumes sc3 (owned by s2, Phase B2) and s7's lifecycle (Phase B2). All three become buildable together only once Phase B1 and Phase B2's contract owners have shipped.

**Phase D — Promote to workflow draft**

**Stories:** `s9`

s9 depends on s8 (Phase C) for the attach/preview mechanics its promotion flow builds on.

**Ordering rationale:** Phase order follows the Epic’s own dependsOn edges plus the HLD’s contract-ownership placement: s1 is the sole Phase A story because every other story depends on it (directly or transitively) and it owns sc1. Phase B1 isolates s5 (owner of sc2, the new daemon index/IPC) behind its own flag; Phase B2 groups the remaining stories whose only dependency is s1 and which carry no daemon-index risk (s2, owner of sc3; s3; s4; s7). Both B1 and B2 depend only on Phase A and can land in either order relative to each other, but both must precede Phase C. Phase C groups every story whose dependencies are fully satisfied once B1+B2 ship (s6→s5, s8→s5+s7, s10→s2+s7). Phase D is s9 alone, the only story depending on a Phase C story (s8). No phase contains a story whose dependency lands in a later phase.

**Risky bits**

| Area | Why | Mitigation |
| :--- | :--- | :--- |
| Dependency identity and reproducibility | A patch can be present in test/source files while packaging resolves original compiled bytes, or multiple copies can split runtime identity. | Exact authenticated input/patch/builder/output hashes and lock/resolver ownership; one immutable patched artifact across consumers, clean install and actual bundle/VSIX inspection. Fail on stale/mixed/duplicate/unknown bytes before readiness. |
| Directional correctness and retained renderer behavior | r2proves reversed inner5/2maps to outer29/32through sorted vendor bridge; direction-only changes can also be missed at equal bounds. | Preserve current anchor/head and compare anchor/head through the narrow source delta. Prove real reverse pointer/keyboard/equal-bound reversals, source/history/native return and full controls/lazy/IME/focus matrix; no compensating runtime selection loop. |
| Qualification and patch lifecycle | A successful small patch test does not establish native source/history/full-bound acceptance; an upgrade can silently drop the downstream fix. | Retain every failure and immutable unpatched control, stop on inadequate feasibility, refresh safety/actual package/rollback/both-host gates and unchanged workloads. Remove delta only with an explicitly qualified pinned upstream replacement; rollback never rewrites notes/drafts. |

## 9. Alternatives considered

### 9.1 a1: Retain framework with an immutable patched dependency artifact — **CHOSEN**

Keep the daemon index and configured Crepe renderer; correct only the selection bridge in a provenance-bound dependency build.

Retain the complete approved one-pane/native-source/private-index framework and the bounded public focus adapter. Apply a repository-reviewed source patch to the exact pinned Milkdown dependency input, producing an immutable content-identified dependency artifact rather than mutating shared live dependencies or methods at runtime.

Limit the patch to preserving anchor/head and detecting direction-only changes in the existing bridge. Clean install, build, configured workers/fixtures and packaged runtime must resolve the same artifact; all prior compatibility/native/performance gates remain and failures stop integration.

**Pros:**
- Preserves the configured renderer, controls and lazy lifecycle instead of reimplementing them.
- The change directly addresses the traced sorted-endpoint dispatch and can be bound to exact input/patch/output hashes.

**Cons:**
- Introduces a narrowly maintained downstream dependency delta requiring reproducibility and packaging/rollback evidence.
- Direction, source/history and native compatibility remain unqualified until complete frozen tests pass.

**Cost estimate:** L

### 9.2 a2: Retain framework with a qualified upstream release

Adopt a published upstream fix only after verifying exact bridge behavior and version compatibility.

Keep the same complete framework and configured renderer, but consume an immutable upstream release that preserves selection direction and direction-only transitions.

No suitable release is asserted available by this design. A dependency change must be version/integrity pinned, audit unrelated deltas and rerun the same complete qualification before production integration.

**Pros:**
- Avoids carrying the source delta after a suitable upstream release is qualified.
- Retains original component/source ownership and configured controls.

**Cons:**
- A suitable released fix has not been verified; this route may block completion.
- An upgrade may contain unrelated changes requiring broader compatibility assessment.

**Cost estimate:** L

**Rejected because:** Preferred eventual maintenance endpoint if a suitable release is verified; availability and unrelated changes are unqualified.

### 9.3 a3: Retain framework with an owned public code NodeView

Keep the source/index framework but take ownership of the complete code-view bridge.

Preserve daemon/index/native TextDocument architecture while replacing the configured code NodeView with an integration that owns the inner-to-outer selection bridge through public APIs.

This moves renderer/control/lazy lifecycle responsibility into the client and requires an independently complete design and compatibility qualification. It is not an implicit fallback for failed dependency qualification.

**Pros:**
- Makes directional bridge behavior an owned responsibility.
- Allows an explicit selection-kind and lifecycle contract through public APIs.

**Cons:**
- Reimplements substantial configured rendering/control/lazy behavior beyond the traced small defect.
- Requires a larger separately approved ownership change and regression surface.

**Cost estimate:** L

**Rejected because:** Owned NodeView expands control/lifecycle responsibility beyond the traced defect and is not necessary to attempt the narrow dependency repair.

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c1]]** `doc` `docs/reqs/enhanced-scratchpad-prd.html` — "Settled mock UI decisions: menu cap 10; list panel 20 pads newest-first, 3-line previews, per-row delete, in-panel relevance search; pad = built-in Markdown Editor locked with pencil inline-edit; sepa"
- **[[c4]]** `code` `src/db/doc-relations.ts` — "Daemon link extraction targets files only, strips fragments; no symbol/artifact resolution, no backlink projection."
- **[[c14]]** `code` `src/workflow/artifact-ids.ts` — "ArtifactIds is 'the one identity scheme for every artifact' — it already builds and parses every artifact id form (DEF-<h>, LLD-<h>-s1, TASK-<h>-s1-t3, AMD-<h>-2, ...) and RequirementIds does the same"
- **[[c16]]** `code` `vscode-plugin/src/chat/scratch-store.ts` — "ScratchEntry is {id, name, mtime, size} only; listScratches() is pure readdir+stat; it reads no file content. Neither a real title nor body preview text exists today for the list to show."
- **[[c20]]** `code` `vscode-plugin/src/chat/scratch-host.ts`
- **[[c21]]** `code` `vscode-plugin/src/panels/scratch-panels.ts`
- **[[c22]]** `code` `vscode-plugin/src/hosts/specs.ts`
- **[[c23]]** `code` `vscode-plugin/src/hosts/types.ts`
- **[[c24]]** `code` `vscode-plugin/src/extension.ts`
- **[[c25]]** `code` `src/db/entities.ts`
- **[[c26]]** `code` `src/db/relations.ts`
- **[[c27]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c40]]** `stakeholder` `User chat — Milkdown direction selected, 2026-11-27` — "User rejected clipboard/two views, requested embeddable JS Markdown libraries, checked Milkdown and said it looks good. Normal VS Code save behavior accepted; Send requires a click and only inserts in"
- **[[c41]]** `doc` `https://milkdown.dev/docs/api/crepe` — "Crepe has a configurable floating selection toolbar; library controls and plugins are owned by the embedding application. Source confirms editable control and customizable tooltip; no integration/roun"
- **[[c42]]** `doc` `https://code.visualstudio.com/api/extension-guides/custom-editors` — "CustomTextEditorProvider renders an owned webview over a VS Code TextDocument; changes must synchronize to that document."
- **[[c43]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Existing scratchpad controller, store, scratch host, activation and tests provide integration seams. Graph coverage is incomplete and supplemented by direct reads."
- **[[c44]]** `code` `vscode-plugin/src/panels/scratch-idle-validation.ts:15-67` — "One running immutable candidate and the latest typing generation."
- **[[c45]]** `code` `vscode-plugin/src/panels/scratch-validation-client.ts:139-168` — "Superseded work loses candidate publication rights; only explicit revocation also clears an established source proof."
- **[[c46]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json` — "Final foreground floor passes; final foreground current resumed sample39 is1681.2ms."
- **[[c47]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Located ScratchIdleValidation, observeScratchMarkdown, ScratchValidationClient and the browser validator factory; source inspection supplements incomplete usage graph."
- **[[c48]]** `stakeholder` `Current conversation: retain1500ms and design validation-scheduling fix` — "Keep 1.5 s and design a validation-scheduling fix (recommended) - yes"
- **[[c49]]** `stakeholder` `Current conversation: fix task10 native authoring failure` — "so fix the failure"
- **[[c50]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Existing shared configured codec is consumed by editor/observer and fixed configured browser worker; partial reuse, no complete whitespace-preserving serializer. Direct source inspection supplements i"
- **[[c51]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-WHITESPACE-DIAGNOSIS.json` — "Configured codec drops final paragraph space during reparse. Temporary text-handler character-reference prototype preserves the reported paragraph's exact intent; marked-edge and synthetic multiline m"
- **[[c52]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t5/T5-EMPTY-BODY-PREFLIGHT.json` — "Configured serializer omits intended empty paragraph; reparsed document lacks it. Explicit standard break parses to intended empty paragraph but current source admission refuses it."
- **[[c53]]** `code` `vscode-plugin/src/panels/scratch-markdown.ts:157` — "The draft does not preserve the intended editor document."
- **[[c54]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Saved projection retains three physical body lines and folds complete normalized Markdown source for search, not rendered text."
- **[[c55]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Configured codec exports shared schema/codec and exact document intent/proof hooks; consumers include live pane, observer and configured browser worker. Graph import/convention completeness is not est"
- **[[c56]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t4/registered-gate-3.json` — "All Task4 acceptance checks supported by daemon-passed coverage; exact current source/runtime binding and actual native entry/day/document Undo/Redo evidence passed."
- **[[c57]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/BUILD.md` — "Corrected floor ordinary p95 acknowledgement1991.5ms and resumed1829.6ms exceed1500ms; current cohort withheld. Story completed only by explicit user override; failures remain."
- **[[c58]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/complete-diagnostic-audit/SUMMARY.md` — "Task10 remains failed/incomplete; Task11 is not admitted."
- **[[c59]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/complete-diagnostic-audit/current-find-edge-passive-stack-failure.json` — "AssertionError [ERR_ASSERTION]: Native Find edge deadline"
- **[[c60]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Analyzer locates ScratchEditorPane/createScratchCrepe in scratch-editor-webview.ts and registerScratchEditor/focusForCommand in scratch-editor-native.ts."
- **[[c61]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/select-node-failure-r1/FINDING.md`
- **[[c62]]** `code` `vscode-plugin/node_modules/@milkdown/components/lib/code-block/view/node-view.d.ts:17` — "selected: import("vue").Ref<boolean, boolean>;"
- **[[c63]]** `code` `vscode-plugin/node_modules/@milkdown/components/src/code-block/view/node-view.ts:381` — "this.selected.value = true"
- **[[c64]]** `doc` `https://prosemirror.net/docs/ref/#view.NodeView.selectNode` — "Can be used to override the way the node's selected status (as a node selection) is displayed."
- **[[c65]]** `doc` `https://github.com/ProseMirror/website/blob/master/pages/examples/codemirror/index.md`
- **[[c66]]** `code` `vscode-plugin/src/panels/scratch-find-code.ts`
- **[[c67]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/native-causal-r1.json`
- **[[c68]]** `code` `vscode-plugin/node_modules/@milkdown/components/lib/code-block/view/index.d.ts:3` — "export { CodeMirrorBlock };"
- **[[c69]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Whole-client module profile and reuse check found partial scratchpad editor, native and Find implementations, with no clear match for complete focus-neutral behavior."
- **[[c70]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/public-state-r3/FINDING.md`
- **[[c71]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/public-state-r3/candidate-browser-result.json`
- **[[c72]]** `code` `vscode-plugin/node_modules/prosemirror-view/src/domobserver.ts:80`
- **[[c73]]** `code` `vscode-plugin/node_modules/prosemirror-view/src/viewdesc.ts:83` — "Return false if the editor should re-read the selection or re-parse the range around the mutation, true if it can safely be ignored."
- **[[c74]]** `code` `vscode-plugin/node_modules/@milkdown/components/src/code-block/view/node-view.ts:193`
- **[[c75]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Client structural, reuse, import and convention exploration; related slices without a proven complete selection-ownership adapter. Graph coverage incomplete."
- **[[c76]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/public-ownership-r2/FINDING.md`
- **[[c77]]** `code` `vscode-plugin/node_modules/@milkdown/components/src/code-block/view/node-view.ts:193`
- **[[c78]]** `code` `vscode-plugin/package-lock.json`
- **[[c79]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Client structure, existing editor/native/Find/list anchors, import/convention gaps and dependency/manifest locations inspected; no complete direction-preserving fix inferred."
- **[[c80]]** `doc` `docs/testing.md#ownership-and-results`

## Citations

- **[[c1]]** `doc` `docs/reqs/enhanced-scratchpad-prd.html` — "Settled mock UI decisions: menu cap 10; list panel 20 pads newest-first, 3-line previews, per-row delete, in-panel relevance search; pad = built-in Markdown Editor locked with pencil inline-edit; sepa"
- **[[c4]]** `code` `src/db/doc-relations.ts` — "Daemon link extraction targets files only, strips fragments; no symbol/artifact resolution, no backlink projection."
- **[[c14]]** `code` `src/workflow/artifact-ids.ts` — "ArtifactIds is 'the one identity scheme for every artifact' — it already builds and parses every artifact id form (DEF-<h>, LLD-<h>-s1, TASK-<h>-s1-t3, AMD-<h>-2, ...) and RequirementIds does the same"
- **[[c16]]** `code` `vscode-plugin/src/chat/scratch-store.ts` — "ScratchEntry is {id, name, mtime, size} only; listScratches() is pure readdir+stat; it reads no file content. Neither a real title nor body preview text exists today for the list to show."
- **[[c20]]** `code` `vscode-plugin/src/chat/scratch-host.ts`
- **[[c21]]** `code` `vscode-plugin/src/panels/scratch-panels.ts`
- **[[c22]]** `code` `vscode-plugin/src/hosts/specs.ts`
- **[[c23]]** `code` `vscode-plugin/src/hosts/types.ts`
- **[[c24]]** `code` `vscode-plugin/src/extension.ts`
- **[[c25]]** `code` `src/db/entities.ts`
- **[[c26]]** `code` `src/db/relations.ts`
- **[[c27]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c40]]** `stakeholder` `User chat — Milkdown direction selected, 2026-11-27` — "User rejected clipboard/two views, requested embeddable JS Markdown libraries, checked Milkdown and said it looks good. Normal VS Code save behavior accepted; Send requires a click and only inserts in"
- **[[c41]]** `doc` `https://milkdown.dev/docs/api/crepe` — "Crepe has a configurable floating selection toolbar; library controls and plugins are owned by the embedding application. Source confirms editable control and customizable tooltip; no integration/roun"
- **[[c42]]** `doc` `https://code.visualstudio.com/api/extension-guides/custom-editors` — "CustomTextEditorProvider renders an owned webview over a VS Code TextDocument; changes must synchronize to that document."
- **[[c43]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Existing scratchpad controller, store, scratch host, activation and tests provide integration seams. Graph coverage is incomplete and supplemented by direct reads."
- **[[c44]]** `code` `vscode-plugin/src/panels/scratch-idle-validation.ts:15-67` — "One running immutable candidate and the latest typing generation."
- **[[c45]]** `code` `vscode-plugin/src/panels/scratch-validation-client.ts:139-168` — "Superseded work loses candidate publication rights; only explicit revocation also clears an established source proof."
- **[[c46]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-PERFORMANCE.json` — "Final foreground floor passes; final foreground current resumed sample39 is1681.2ms."
- **[[c47]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Located ScratchIdleValidation, observeScratchMarkdown, ScratchValidationClient and the browser validator factory; source inspection supplements incomplete usage graph."
- **[[c48]]** `stakeholder` `Current conversation: retain1500ms and design validation-scheduling fix` — "Keep 1.5 s and design a validation-scheduling fix (recommended) - yes"
- **[[c49]]** `stakeholder` `Current conversation: fix task10 native authoring failure` — "so fix the failure"
- **[[c50]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Existing shared configured codec is consumed by editor/observer and fixed configured browser worker; partial reuse, no complete whitespace-preserving serializer. Direct source inspection supplements i"
- **[[c51]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/qualification/T10-WHITESPACE-DIAGNOSIS.json` — "Configured codec drops final paragraph space during reparse. Temporary text-handler character-reference prototype preserves the reported paragraph's exact intent; marked-edge and synthetic multiline m"
- **[[c52]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t5/T5-EMPTY-BODY-PREFLIGHT.json` — "Configured serializer omits intended empty paragraph; reparsed document lacks it. Explicit standard break parses to intended empty paragraph but current source admission refuses it."
- **[[c53]]** `code` `vscode-plugin/src/panels/scratch-markdown.ts:157` — "The draft does not preserve the intended editor document."
- **[[c54]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Saved projection retains three physical body lines and folds complete normalized Markdown source for search, not rendered text."
- **[[c55]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Configured codec exports shared schema/codec and exact document intent/proof hooks; consumers include live pane, observer and configured browser worker. Graph import/convention completeness is not est"
- **[[c56]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t4/registered-gate-3.json` — "All Task4 acceptance checks supported by daemon-passed coverage; exact current source/runtime binding and actual native entry/day/document Undo/Redo evidence passed."
- **[[c57]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S003/BUILD.md` — "Corrected floor ordinary p95 acknowledgement1991.5ms and resumed1829.6ms exceed1500ms; current cohort withheld. Story completed only by explicit user override; failures remain."
- **[[c58]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/complete-diagnostic-audit/SUMMARY.md` — "Task10 remains failed/incomplete; Task11 is not admitted."
- **[[c59]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/complete-diagnostic-audit/current-find-edge-passive-stack-failure.json` — "AssertionError [ERR_ASSERTION]: Native Find edge deadline"
- **[[c60]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Analyzer locates ScratchEditorPane/createScratchCrepe in scratch-editor-webview.ts and registerScratchEditor/focusForCommand in scratch-editor-native.ts."
- **[[c61]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/select-node-failure-r1/FINDING.md`
- **[[c62]]** `code` `vscode-plugin/node_modules/@milkdown/components/lib/code-block/view/node-view.d.ts:17` — "selected: import("vue").Ref<boolean, boolean>;"
- **[[c63]]** `code` `vscode-plugin/node_modules/@milkdown/components/src/code-block/view/node-view.ts:381` — "this.selected.value = true"
- **[[c64]]** `doc` `https://prosemirror.net/docs/ref/#view.NodeView.selectNode` — "Can be used to override the way the node's selected status (as a node selection) is displayed."
- **[[c65]]** `doc` `https://github.com/ProseMirror/website/blob/master/pages/examples/codemirror/index.md`
- **[[c66]]** `code` `vscode-plugin/src/panels/scratch-find-code.ts`
- **[[c67]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/native-causal-r1.json`
- **[[c68]]** `code` `vscode-plugin/node_modules/@milkdown/components/lib/code-block/view/index.d.ts:3` — "export { CodeMirrorBlock };"
- **[[c69]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Whole-client module profile and reuse check found partial scratchpad editor, native and Find implementations, with no clear match for complete focus-neutral behavior."
- **[[c70]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/public-state-r3/FINDING.md`
- **[[c71]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/public-state-r3/candidate-browser-result.json`
- **[[c72]]** `code` `vscode-plugin/node_modules/prosemirror-view/src/domobserver.ts:80`
- **[[c73]]** `code` `vscode-plugin/node_modules/prosemirror-view/src/viewdesc.ts:83` — "Return false if the editor should re-read the selection or re-parse the range around the mutation, true if it can safely be ignored."
- **[[c74]]** `code` `vscode-plugin/node_modules/@milkdown/components/src/code-block/view/node-view.ts:193`
- **[[c75]]** `prior-artifact` `https://github.com/insors-ai/insrc/blob/47f9a8cc633c20b8fdc00369520917e3d8f15adb/docs/epics/linked-scratchpads-vs-code-E202611162846f076/HLD.md` — "Client structural, reuse, import and convention exploration; related slices without a proven complete selection-ownership adapter. Graph coverage incomplete."
- **[[c76]]** `doc` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S004/qualification/t10/focus-feasibility/public-ownership-r2/FINDING.md`
- **[[c77]]** `code` `vscode-plugin/node_modules/@milkdown/components/src/code-block/view/node-view.ts:193`
- **[[c78]]** `code` `vscode-plugin/package-lock.json`
- **[[c79]]** `analyze-bundle` `s1.analyzeBundles[0]` — "Client structure, existing editor/native/Find/list anchors, import/convention gaps and dependency/manifest locations inspected; no complete direction-preserving fix inferred."
- **[[c80]]** `doc` `docs/testing.md#ownership-and-results`
