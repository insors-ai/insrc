<!-- insrc:artifact LLD-f28801d81e17803a-s1 -->

# LLD: STORY-f28801d81e17803a-s1 — Refine scratchpad toolbar and document spacing

## Summary

**Epic:** `refine-scratchpad-toolbar-document-spacing`
**HLD base run:** `wf-1796390039494-7bubsw`
**HLD effective hash:** `b6d8d4d8abc3...`

Make the scratchpad controls clear and compact: a persistent search field with magnifying-glass icon at the top left; current-state lock/unlock and a distinct New dated entry control at the top right; no bottom pencil. Reduce the Markdown editor's horizontal inset to16px at all pane widths. Existing search, lock confirmation, dated-entry insertion and selection-to-chat behavior remain in the same editor. All scratchpad-owned icons are monochrome and follow the active VS Code theme.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [UX](#8-ux)
9. [References](#9-references)

## 1. Epic impact analysis

**Does not apply**: New standalone small presentation Story, with no built sibling Stories.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal

### 3.1 `ScratchEditorPane.openFind`

```typescript
openFind(focusQuery?: boolean): void
```

**Parameters:**
- `focusQuery: boolean` _(optional)_ — Defaults true for Ctrl/Cmd+F, focusing/selecting the query; false when pointer focus or typing activates the persistent field without selecting or overwriting user input.

**Returns:** `void` — Activates the existing pane-local Find session when the editor is ready; no new search engine.

**Preconditions:**
- Preserve current findReady/failed/disposed/deletion admission checks.

**Postconditions:**
- Persistent search field and magnifying-glass icon occupy the toolbar's left region; remove the separate Find launch button and secondary hidden row.
- Capture the existing source focus/anchor and suppress selection Send as before. Input focus opens Find without select-all; the first typed character and native input history are preserved.
- Ctrl/Cmd+F still focuses/selects the query. Escape uses closeFind to stop worker/highlights and restore source focus while retaining this pane's query in the visible field. A separately labelled Clear search action clears the query; inactive count/navigation/help do not occupy a second toolbar row.
- Do not start a search worker or steal editor focus merely because the toolbar is rendered. Search remains available when document editing is locked, but is disabled during initial load, terminal failure or deletion.
- All scratchpad-owned icons (search, lock/unlock, new entry, find navigation/clear and other action icons) are monochrome inline SVGs using currentColor and the active VS Code icon/editor foreground. Icon buttons use transparent default backgrounds and theme toolbar hover/active, disabledForeground, focusBorder and contrastBorder tokens. No colored emoji, hard-coded icon colors or fixed light/dark palette. CSS theme changes apply without reloading. Do not recolor note images, syntax highlighting or user content.

### 3.2 `ScratchFindBar.update`

```typescript
update(state: ScratchFindState): void
```

**Parameters:**
- `state: ScratchFindState` — Existing pane-local closed/empty/searching/ready/no-match/unavailable view state.

**Returns:** `void` — Renders the current Find state inside the persistent search region.

**Preconditions:**
- Keep existing query/IME handling, pointer-navigation eligibility, status announcements and retry behavior.

**Postconditions:**
- The search field stays visible even when Find is closed. Closed state retains its query but hides stale counts/highlights/navigation; readiness and parent admission determine disabled state.
- Search icon is decorative, input has a programmatic label and Search scratchpad placeholder. Query/max-length/literal case-insensitive worker semantics remain unchanged.
- Ready state shows count and previous/next controls; searching/no-match/unavailable feedback remains accessible, with retry only when unavailable. Do not show a verbose always-on help sentence; preserve search-scope description via accessible description or tooltip.
- Retain Enter/Shift+Enter navigation and IME composition protection; Find controls do not mutate Markdown, selection/history or invoke Send.
- All scratchpad-owned icons (search, lock/unlock, new entry, find navigation/clear and other action icons) are monochrome inline SVGs using currentColor and the active VS Code icon/editor foreground. Icon buttons use transparent default backgrounds and theme toolbar hover/active, disabledForeground, focusBorder and contrastBorder tokens. No colored emoji, hard-coded icon colors or fixed light/dark palette. CSS theme changes apply without reloading. Do not recolor note images, syntax highlighting or user content.

### 3.3 `ScratchEditorPane.setLocked`

```typescript
setLocked(value: boolean): void
```

**Parameters:**
- `value: boolean` — Existing host-acknowledged locked state; no new lock preference.

**Returns:** `void` — Updates existing editor editability and controls from authoritative lock state.

**Preconditions:**
- Preserve existing changeLock request/acknowledgment, validation flush, error/timeout and lock persistence.

**Postconditions:**
- Top-right lock control shows a closed padlock when locked/read-only and an open padlock when editing is unlocked; remove the pencil glyph.
- Tooltip names the next action; accessible state and label unambiguously describe lock status. Use a consistent lock-toggle semantic, with pressed state tracking the documented lock state rather than inverting it accidentally.
- Pending changes disable the control and report busy; never flip the displayed state optimistically before host confirmation. Failure retains previous state and existing diagnostics.
- Keep insertion asset actions and recovery/text-editor fallback discoverable in the existing toolbar when eligible; group them with authoring actions without changing their admission rules.
- All scratchpad-owned icons (search, lock/unlock, new entry, find navigation/clear and other action icons) are monochrome inline SVGs using currentColor and the active VS Code icon/editor foreground. Icon buttons use transparent default backgrounds and theme toolbar hover/active, disabledForeground, focusBorder and contrastBorder tokens. No colored emoji, hard-coded icon colors or fixed light/dark palette. CSS theme changes apply without reloading. Do not recolor note images, syntax highlighting or user content.

### 3.4 `ScratchEditorPane.createEntry`

```typescript
createEntry(): Promise<void>
```

**Returns:** `Promise<void>` — Runs the existing guarded new-dated-entry operation from the toolbar.

**Preconditions:**
- Retain dated projection readiness, conflict/busy/composition checks and existing unlock-confirmation/validation path.

**Postconditions:**
- Place exactly one New dated entry control in the toolbar's top-right group, beside lock/unlock. Use a distinct plus/new-entry icon and accessible New dated entry label; remove the lower/center pencil.
- Preserve existing local-date placement and original dates on edited blocks; no changes to model, structure, insertion transaction or undo/redo.
- Toolbar uses a flexible left search region and trailing actions; at narrow splits/zoom no overlap or horizontal document overflow. Optional result adornments may wrap without moving primary actions below the editor.
- Apply16px horizontal ProseMirror padding at every width within the existing shell inset; remove the wide-screen120px gutter. Keep normal list, blockquote and code indentation, block-handle access and selection positioning. Do not modify shared shell styling for other panels.
- All scratchpad-owned icons (search, lock/unlock, new entry, find navigation/clear and other action icons) are monochrome inline SVGs using currentColor and the active VS Code icon/editor foreground. Icon buttons use transparent default backgrounds and theme toolbar hover/active, disabledForeground, focusBorder and contrastBorder tokens. No colored emoji, hard-coded icon colors or fixed light/dark palette. CSS theme changes apply without reloading. Do not recolor note images, syntax highlighting or user content.

## 4. Error paths

**Error cases**

- **Lock request fails, times out or cannot validate pending content.** (recoverable)
  - Detection: Existing lock-transition timeout or host lock/action-error response.
  - Response: Keep previous acknowledged state, existing read-only/editability behavior and diagnostics. Show a busy/disabled lock control while pending; do not falsely show unlocked.
  - User impact: The icon remains truthful and text is retained; retry after the existing failure is resolved.
- **Find worker fails or query is invalid.** (recoverable)
  - Detection: Existing ScratchFindSession unavailable state and query validation.
  - Response: Keep the search field visible, preserve the query and existing accessible error/retry behavior, and prevent stale navigation. Do not fall back to a new engine or alter the document.
  - User impact: User can correct the query or retry without losing note content.
- **New entry is unavailable during invalid/stale dated projection, composition, busy operation, conflict or failed editor initialization.** (recoverable)
  - Detection: Existing updateEntryButton/createEntry guards and editor state.
  - Response: Keep the top-right control disabled/busy as appropriate; retain existing diagnostics and date/source safeguards.
  - User impact: Toolbar position does not bypass insertion or validation barriers.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| First character typed into inactive persistent search field. | Open the existing Find session without select-all or replacing the typed character; forward exactly the query using existing debounced search. |
| Escape with an active search and later reopening. | Stop active search/highlights/worker and restore the prior source focus; retain pane-local query in the still-visible field. Ctrl/Cmd+F reopens and selects it; explicit Clear search empties it. |
| IME composition, Enter/Shift+Enter or native textbox Undo/Redo. | Do not navigate during composition; preserve normal query editing/history and existing explicit navigation rules. |
| Locked note, search input focused or selection Send visible. | Find remains usable read-only; focusing search suppresses Send. Toolbar actions never send automatically. A new dated entry retains its existing explicit unlock-confirmation path. |
| Narrow split,200% zoom, dark/light/high-contrast theme. | Search stays in leading toolbar region and lock/new-entry in trailing region; field can shrink without clipping labels/focus outlines, controls overlap or horizontal document overflow.16px content padding applies at wide and narrow widths. |
| List indentation, code blocks, links/images, long title or collapsed dated group. | Reduce outer editor gutter only. Keep semantic nesting, code scrolling, block handles, collapsible group and selection geometry correct. |

**Invariants to preserve**

- Lock changes remain host-confirmed and use current persistence/validation barriers; existing dated creation and original block dates remain unchanged. [[c2]]
- Find retains literal/case-insensitive semantics, worker bounds, query history, keyboard/IME/native field focus and pane-local ownership. Only presentation/activation plumbing changes. [[c4]]
- Selection-to-chat requires an explicit Send click; search/toolbar controls do not modify the note or send content implicitly. [[c2]]
- No daemon, IPC, storage, second editor view or shared shell redesign. [[c1]]
- Scratchpad-owned icons inherit active VS Code theme colors without recoloring user images or syntax content. [[c7]]

## 5. Test strategy

**Test framework:** `Existing Node built-in/tsx tests and Chromium browser fixtures under the repository-owned coordinator on Node22.22.1+. Build/typecheck the plugin and run targeted Find/lock/dated/layout regression suites. Native VS Code smoke may use an owned isolated test profile if needed; do not claim native qualification from browser mocks. No implementation or runtime validation has occurred at design time.`

**Test levels**

- **integration** — Verify rendered toolbar placement, distinct controls and compact document spacing.
  - Subjects: `ScratchToolbarLayout`
  - Fixtures: `Extend an existing production scratchpad browser fixture or add one focused fixture mounting ScratchEditorPane with actual CSS/Milkdown. Use DOM geometry to verify persistent leading search and trailing lock/new-entry controls, no bottom duplicate, and wide/narrow content inset.`, `Exercise wide desktop and320px split at normal and200% zoom, light/dark/high-contrast themes and long title/list/code content. Verify focus outlines and no horizontal toolbar overlap/overflow. Measure document content gutter independently from intentional list/code indentation.`, `Inspect generated UX companion source and rendered mock against the LLD. Mock verification is design evidence, not a runtime test.`, `Assert monochrome SVG/currentColor for all scratchpad-owned icons; verify computed normal/disabled/hover/focus/high-contrast colors against VS Code theme variables. Change theme variables on a mounted pane and require immediate update without reload. No emoji, hard-coded icon palette or filter that recolors document images.`
- **integration** — Preserve actual Find behavior with a persistent field.
  - Subjects: `ScratchSearchInteractions`
  - Fixtures: `Extend existing scratch-find-pane browser scenarios: clicking/typing in inactive input must preserve first character/caret and native text history; Ctrl/Cmd+F focuses/selects existing query; Enter/Shift+Enter and IME behavior remain.`, `Escape stops active search and restores prior editor/code focus while field/query stay visible; clear action explicitly empties. Cover empty/searching/ready/no-match/unavailable/retry and pane isolation.`, `Keep worker bounds/disposal and query/selection ownership assertions. Field presence alone must not start a worker or steal document focus. Search works while locked and is gated during initialization/failure/deletion.`
- **integration** — Verify existing editing and dated-entry operations through relocated controls.
  - Subjects: `ScratchLockAndDatedActions`
  - Fixtures: `Use host-message/browser seams to delay/reject lock acknowledgment. Assert current-state padlock, accessible label/state, disabled/busy behavior and previous-state retention on error; preserve persistence and lock validation.`, `Click new top-right entry action in locked/unlocked notes. Assert the existing unlock-confirmation barrier, one correct local-dated insertion, original dates retained during edits, exact Undo/Redo and no bottom duplicate.`, `Retain selection-to-chat explicit-click, concurrent edits/conflict, asset-action eligibility and collapse/reveal regressions. Do not weaken assertions beyond intentional presentation/label changes.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `ScratchToolbarLayout`, `ScratchSearchInteractions` |
| `ac2` | `ScratchToolbarLayout`, `ScratchLockAndDatedActions` |
| `ac3` | `ScratchToolbarLayout`, `ScratchLockAndDatedActions` |
| `ac4` | `ScratchToolbarLayout`, `ScratchSearchInteractions`, `ScratchLockAndDatedActions` |

## 6. Migration

**State before:** The installed scratchpad shows a pencil edit-lock action and a Find launcher at the left, a second pencil for New dated entry below the document, and Milkdown's large horizontal gutter at widths above600px. Search is an initially hidden row. Existing lock/search/dated operations are already implemented.

**State after:** One persistent toolbar has a labelled search field/icon on the left and distinct current-state padlock plus New dated entry on the right. The bottom duplicate is removed. Horizontal document padding is16px at all widths within the scratchpad shell. Existing state engines, Markdown and persistence/IPC contracts are unchanged.

**Zero downtime:** no — **Data rewrite:** no

**Steps**

1. After human LLD approval, implement this small standalone Story through the routed build stage, using the existing controls/search and targeted browser tests; no plan is needed for the triage route. — ↩ rollbackable
2. Build/typecheck and run targeted scratchpad browser and relevant protocol/lock/dated regressions under the owned coordinator. Verify generated UX mock and actual runtime UI separately; self-review focus, accessibility, busy/error and responsive behavior. — ↩ rollbackable
3. Present the validated BUILD for human approval. Then package/install the local VS Code extension using the documented owned build process and verify installed bytes. A VS Code window reload activates changed webview code; no daemon restart, data conversion or Marketplace publishing is required by this UX change. — ↩ rollbackable

**Backward compat:** Scratch Markdown bytes and dated structure, original edited block dates, persisted lock preference, existing IPC messages and selection Send remain compatible. Search's closed presentation changes to a visible retained-query field; Escape still closes the session/restores focus, while Clear search explicitly empties the query. Existing UI fixtures/locators should be updated for intentional labels/placement without deleting behavior assertions. The changed icon does not alter edit permission.

## 7. Alternatives considered

### 7.1 a1: One compact persistent toolbar — **CHOSEN**

Reuse the current Find bar inline at the left and move clear lock/new-entry controls to the right.

Compose one scratchpad toolbar with the persistent search field/icon on its left and the current lock and dated-creation operations on its right. Adapt existing Find bar presentation so inactive search keeps the field visible but clears result adornments; preserve current search worker/session semantics. Replace the two ambiguous pencils with current-state lock/unlock and a distinct new-entry icon. Set scratchpad horizontal editor padding to16px at every width, retaining normal list/blockquote indentation.

### 7.2 a2: Search launcher plus separate contextual strip

Keep the existing hidden Find bar and use an icon launcher beside right-aligned actions.

Rearrange the current toolbar and reduce editor padding, but retain a separate collapsible Find row opened by a launcher icon. Replace the lock glyph and move new entry to the toolbar without making the query field persistent.

**Rejected because:** Retains the hidden query and launcher the user asked to replace.

## 8. UX

- [UX mock](./ux-mock.html)
- [UX mock](./ux-mock.html)

## 9. References

- **[[c1]]** `stakeholder` `/home/subho/.insrc/chat-attachments/mwj7juyg-k4b6qg/1-image.png` — "User requests search bar/icon top left, lock/unlock and new dated entry top right, and less left text margin."
- **[[c2]]** `code` `vscode-plugin/src/panels/scratch-editor-webview.ts` — "The current edit pencil invokes changeLock; lower pencil invokes createEntry. setLocked uses acknowledged state and busy barriers; openFind/closeFind own source focus."
- **[[c3]]** `code` `vscode-plugin/src/panels/scratch-editor.css` — "Compact ProseMirror padding applies only within max-width600px; new-entry uses display:block and margin:1rem auto."
- **[[c4]]** `code` `vscode-plugin/src/panels/scratch-find-client.ts` — "open activates retained query, setQuery ignores inactive sessions, close stops worker and retains query. Consume existing engine unchanged."
- **[[c5]]** `analyze-bundle` `design.story s1 scratchpad UI ownership and reuse` — "ScratchEditorPane consumes existing Find bar/client/view and dated modules.28 test-fixture importers; incomplete graph supplemented by direct source reads."
- **[[c6]]** `code` `vscode-plugin/src/panels/__tests__/scratch-find-pane.test.ts` — "Existing browser tests assert query/state, keyboard/IME/focus/native field history, explicit Send, pane isolation, narrow layout and disposal."
- **[[c7]]** `stakeholder` `User clarification — monochrome VS Code theme icons` — "all icons should be monochrome, following current active VS Code theme"
