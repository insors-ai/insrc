<!-- insrc:artifact LLD-37ba4df2d254b5ee-s1 -->

# LLD: STORY-37ba4df2d254b5ee-s1 — Add session-local prompt history with ArrowUp/ArrowDown recall in the chat prompt

## Summary

**Epic:** `add-session-local-prompt-history-arrowup`
**HLD base run:** `wf-1795939181731-ej1svl`
**HLD effective hash:** `8e98fc590abc...`

Rev 2 of the chat-webview prompt history. The composer keeps an in-memory promptHist array (pushed in doSubmit) and a histPos cursor that is the whole state machine: histPos === promptHist.length is idle, histPos < length is recalling. An EMPTY prompt plus ArrowUp enters recall at the newest entry; while recalling, unmodified ArrowUp/ArrowDown keep navigating (clamped) even though the box shows the recalled text; ArrowDown past the newest empties the box and returns to idle. Any real edit — the box input event, or the two programmatic insertion paths (insert-into-input, ctrl+Enter setRangeText) — exits to idle. Every accepted session-restored resets the history and clears the composer only when it held history-derived text; a separately authored draft is preserved. Nothing is persisted or sent to the host.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [References](#9-references)

## 1. Epic impact analysis

**Does not apply**: Standalone story; no other Story of this Epic has an approved BUILD.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal

### 3.1 `doSubmit (webview shell, vscode-plugin/src/chat/chat-panel.ts:2818)`

```typescript
function doSubmit(): void — posts {type:"submit-turn", text} and clears #insrc-input; now also captures history
```

**Returns:** `void` — side effects: submit-turn post, promptHist push, histPos reset to idle, box clear

**Preconditions:**
- box.value.trim() non-empty, or attachment chips present (existing guard)

**Postconditions:**
- when the submitted text trims non-empty: appended to promptHist unless identical to the last entry; histPos=promptHist.length (idle); box.value cleared

### 3.2 `box keydown handler (#insrc-input, vscode-plugin/src/chat/chat-panel.ts:2822)`

```typescript
box.addEventListener("keydown", e => void) — extended with an unmodified-arrow recall branch driven by histPos state
```

**Parameters:**
- `e: KeyboardEvent` — Enter submits (existing); ArrowUp/ArrowDown recall history when the recall branch applies: not composing (isComposing/keyCode 229), no ctrl/meta/alt, no shift (shift+arrows keeps default selection)

**Returns:** `void` — preventDefault only when a recall step is actually taken

**Preconditions:**
- idle: box.value is empty AND promptHist non-empty AND ArrowUp — enters recall; recalling: ArrowUp/ArrowDown navigate; idle ArrowDown or any arrow in a non-empty idle box: default behavior (no preventDefault)

**Postconditions:**
- recalling ArrowUp: histPos=max(0,histPos-1), box.value=promptHist[histPos], caret at end; recalling ArrowDown: histPos=min(length,histPos+1); if histPos===length then box.value is emptied (idle) else box.value=promptHist[histPos], caret at end; boundaries clamp — no wrap

### 3.3 `box input listener (new, #insrc-input)`

```typescript
box.addEventListener("input", () => void) — exits recall on any real user edit (typing, paste, cut, execCommand insertText)
```

**Parameters:**
- `e: InputEvent` — edit detection that keydown cannot see; modifier-only key presses do not fire input and must not exit recall

**Returns:** `void` — sets histPos=promptHist.length (idle)

**Preconditions:**
- any input event on the box

**Postconditions:**
- histPos=promptHist.length — the composer content is now user-authored, arrows return to default until the box is emptied and ArrowUp is pressed again

### 3.4 `insert-into-input handler (webview shell, vscode-plugin/src/chat/chat-panel.ts:2804-2807)`

```typescript
message handler writing box.value programmatically (scratchpad Send-to-chat) — extended to exit recall
```

**Parameters:**
- `m: insert-into-input payload { text }` — programmatic insertion fires no input event, so it resets recall explicitly

**Returns:** `void` — side effects: splice/append text as today, then histPos=promptHist.length

**Preconditions:**
- m.type is insert-into-input with string text

**Postconditions:**
- box.value mutated as today; histPos=promptHist.length (idle)

### 3.5 `ctrl/cmd+Enter newline branch (webview shell, vscode-plugin/src/chat/chat-panel.ts:2823)`

```typescript
keydown ctrl/cmd+Enter — execCommand insertText newline with setRangeText fallback; setRangeText fires no input event, so the branch exits recall explicitly
```

**Parameters:**
- `e: KeyboardEvent` — newline insertion is a programmatic composer mutation

**Returns:** `void` — newline inserted as today; histPos=promptHist.length

**Preconditions:**
- Enter with ctrlKey or metaKey

**Postconditions:**
- newline present; histPos=promptHist.length (idle)

### 3.6 `session-restored message handler (webview shell, vscode-plugin/src/chat/chat-panel.ts:2773)`

```typescript
else if(m.type==="session-restored"){ ... } — extended to reset history state and conditionally clear the composer
```

**Parameters:**
- `m: session-restored payload` — accepted restore (passes the viewGeneration guard) resets prompt history; stale/rejected restores return early and change nothing

**Returns:** `void` — side effects only

**Preconditions:**
- viewGeneration guard passes (existing early returns unchanged)

**Postconditions:**
- promptHist=[]; if the composer was recalling (histPos<old length) then box.value is cleared — history-derived text never survives into the new session; a separately authored draft (idle) is left exactly as today; histPos=0

## 4. Data model changes

### 4.1 `promptHist (new webview state)` — new

string[] of submitted prompts for the active session, submission order, most recent last; consecutive duplicates skipped; non-empty trimmed text only; in-memory webview var; never serialized, never posted.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:2818`
- `vscode-plugin/src/chat/chat-panel.ts:2822`
- `vscode-plugin/src/chat/chat-panel.ts:2773`

### 4.2 `histPos (new webview state)` — new

integer cursor into promptHist; histPos===promptHist.length means idle, histPos<length means recalling and promptHist[histPos] is what the composer shows; entry from empty box sets histPos=length-1; exits set histPos=length; reset to 0 with the array on accepted session-restored. Replaces rev 1 histIdx+savedDraft (entry requires an empty box, so the entry draft is always empty and ArrowDown past newest just clears the box).

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:2822`
- `vscode-plugin/src/chat/chat-panel.ts:2818`
- `vscode-plugin/src/chat/chat-panel.ts:2804-2807`
- `vscode-plugin/src/chat/chat-panel.ts:2773`

## 5. Error paths

**Error cases**

- **ArrowUp in an empty box with empty history** (recoverable)
  - Detection: recall entry checks promptHist.length>0 before entering recall
  - Response: No state change, no preventDefault — default textarea behavior (no-op in an empty box)
  - User impact: None on a fresh session
- **Arrow key pressed during IME composition** (recoverable)
  - Detection: e.isComposing || e.keyCode===229 guard (same as the Enter path)
  - Response: Recall branch skipped entirely; candidate-window navigation untouched
  - User impact: IME users unaffected
- **Modified arrows (ctrl/meta/alt+Arrow, shift+Arrow)** (recoverable)
  - Detection: the recall branch requires no ctrlKey/metaKey/altKey and no shiftKey
  - Response: Not intercepted, no preventDefault — ctrl+arrow word-jump and shift+arrow selection keep default behavior
  - User impact: Standard text-editing shortcuts keep working inside a recalled prompt
- **Attachment-only submit (blank box + chips)** (recoverable)
  - Detection: doSubmit existing guard allows it; the would-be history entry is the empty box text
  - Response: Only push when the text trims non-empty; attachments are not prompt history
  - User impact: History holds prompts only
- **Session switch while a recalled prompt is visible in the composer** (recoverable)
  - Detection: accepted session-restored records wasRecalling = histPos < promptHist.length before resetting
  - Response: promptHist=[] and histPos=0 always; box.value cleared only when wasRecalling — history-derived text never enters the new session
  - User impact: No stale prompt from the previous chat is visible or submittable after a switch
- **Stale session-restored (older viewGeneration) arrives after a newer one** (recoverable)
  - Detection: existing viewGeneration guard returns early before any state change
  - Response: No history reset, no composer change — the guard runs before the reset code
  - User impact: Out-of-order restores cannot wipe or resurrect history

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Empty box, ArrowUp, ArrowUp, ArrowDown, ArrowDown in sequence (box never cleared by the user) | Recalls newest, then second-newest, then newest again, then past-newest clears the box to empty idle — continuous navigation without any clearing between keys (review finding 1 test) |
| Recalling, then a printable key / paste (input event) | input listener sets histPos=length (idle); the box keeps the edited text; next ArrowUp in the now-non-empty box is default (no recall) until the box is emptied |
| Recalling, then a modifier-only key (Shift alone, Control alone) | No input event fires; histPos unchanged — recall continues; next ArrowDown still navigates |
| Recalling, then insert-into-input message (scratchpad Send-to-chat) | Text spliced as today AND histPos=length — the programmatic write exits recall explicitly (no input event fires) |
| Recalling, then ctrl+Enter (setRangeText fallback path) | Newline appended as today AND histPos=length — explicit exit in the branch |
| Same prompt submitted twice in a row | Stored once (consecutive-duplicate skip) |
| ArrowUp at the oldest entry (histPos=0) | Clamped — box keeps showing the oldest entry, no wrap to newest |
| ArrowDown at idle (empty box, never recalled) | Default behavior, no preventDefault, histPos stays at length |
| Accepted session-restored for the SAME session in the same webview | History resets (consistent rule: every accepted restore resets); if the composer was idle with a user-authored draft, the draft is preserved exactly as today (session-restored never touched box.value) |
| Multi-line or very long prompt recalled | box.value set verbatim, caret at end (selectionStart=selectionEnd=value.length) |

**Invariants to preserve**

- Enter submission unchanged: plain Enter posts submit-turn exactly once and clears the box; ctrl/cmd+Enter still inserts a newline (now also exiting recall) [[c1]]
- Host protocol untouched: no new message types, submit-turn payload unchanged, nothing about history is posted [[c1]]
- insert-into-input splice/append semantics unchanged — only histPos reset is added [[c2]]
- session-restored behavior for the transcript, pager, running state, and a user-authored draft is unchanged; only history state and a recalling composer are reset [[c3]]
- Popup menus keep their own arrow handling (chatMenuKey); the box recall branch lives on the box listener only [[c3]]
- SHELL_BASELINE sha256 pin moves in the same commit as the shell change [[c4]]

## 6. Test strategy

**Test framework:** `node:test via tsx on pinned Node 22.22.1 — behavior tests execute the real rendered shell with the runShell fake-DOM harness in vscode-plugin/src/chat/__tests__/chat-shell.test.ts (shell.msg delivers host messages incl. session-restored and insert-into-input; keydown/input listeners dispatched on the #insrc-input stub via shell.el; posted messages read from shell.sent); source-level pins in vscode-plugin/src/chat/__tests__/chat-panel.test.ts with SHELL_BASELINE sha256 moved in the same commit.`

**Test levels**

- **unit** — shell source assertions: box keydown has the unmodified-arrow recall branch gated on histPos state and empty-box entry; input listener resets histPos; insert-into-input and ctrl+Enter paths reset histPos; doSubmit pushes history; session-restored resets history and conditionally clears the composer; SHELL_BASELINE recomputed in the same commit
  - Subjects: `renderShellFor(SHELL_BASELINE.nonce)`, `box keydown recall source`, `box input listener source`, `doSubmit source`, `session-restored source`, `SHELL_BASELINE pin`
- **integration** — runShell executed behavior: submit two/three prompts via Enter, then drive ArrowUp/ArrowUp/ArrowDown/ArrowDown on the empty box and assert the exact box.value sequence incl. caret-at-end and final empty; edit mid-recall exits recall; modifier-only key does not; insert-into-input during recall exits recall; session-restored while a recalled prompt is visible clears the box and history; same-session restore with an authored draft preserves the draft; stale viewGeneration restore changes nothing; submit-turn posts unchanged
  - Subjects: `runShell executed prompt-history recall state machine`, `session-restored resets prompt history and recalling composer only`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `submit three prompts, ArrowUp/ArrowUp/ArrowDown/ArrowDown on the empty box reproduces them newest-first then back, ending empty (continuous navigation, review finding 1); duplicate submit stored once; attachment-only blank submit not stored` |
| `ac2` | `caret at end after each recall; oldest boundary clamps without wrap; idle ArrowDown and arrows in a non-empty idle box are default (not prevented); shift/ctrl/meta/alt arrows not intercepted; IME composing skips recall` |
| `ac3` | `input event mid-recall exits recall (next ArrowUp in non-empty box is default); modifier-only key keeps recall; insert-into-input during recall splices text and exits recall; ctrl+Enter newline exits recall` |
| `ac4` | `session-restored while recalling clears box and resets history (switch with recalled text visible); accepted same-session restore resets history but preserves an authored draft; stale viewGeneration restore changes nothing; shell.sent shows submit-turn posts unchanged and nothing about history is posted; SHELL_BASELINE pin passes with the recomputed hash in the same commit` |

## 7. Migration

**State before:** No prompt history: doSubmit posts submit-turn and clears the box; the box keydown handles Enter only; session-restored never touches box.value, so an authored draft survives session switches. No persisted prompt state anywhere (s1 c1-c4).

**State after:** Webview keeps promptHist[] + histPos (idle/recalling cursor): doSubmit captures non-empty submits; unmodified ArrowUp/ArrowDown on the empty box / while recalling navigate with clamped boundaries; input event and the two programmatic insertion paths exit recall; accepted session-restored resets history and clears a recalling composer only. Still nothing persisted; protocol unchanged.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add promptHist and histPos webview vars — pure addition — ↩ rollbackable
2. doSubmit: push non-empty submitted text (skip consecutive duplicates), set histPos idle — submit path otherwise unchanged — ↩ rollbackable
3. box keydown: add the histPos-driven unmodified-arrow recall branch (empty-box entry, clamped navigation, ArrowDown past newest clears box); Enter handling untouched — ↩ rollbackable
4. Add box input listener exiting recall; add explicit histPos reset in insert-into-input and the ctrl+Enter setRangeText path — ↩ rollbackable
5. session-restored: reset promptHist/histPos on every accepted restore; clear box.value only when it was recalling — ↩ rollbackable
6. Move SHELL_BASELINE pin to the recomputed hash in the same commit with a reason comment — ↩ rollbackable

**Backward compat:** Fully backward compatible: no public API, protocol message, persisted schema, or on-disk format changes; session-restored still preserves an authored draft. Removing the new listeners/vars restores prior behavior exactly (each step rollbackable).

## 8. Alternatives considered

### 8.1 a1: Idle/recalling state machine, histPos cursor (rev-2 minimal) — **CHOSEN**

Two webview states: idle (histPos === promptHist.length) and recalling (histPos < length). Empty box + ArrowUp enters recall at the newest entry; while recalling, unmodified ArrowUp/ArrowDown move histPos (clamped) and rewrite the box; ArrowDown past the newest sets the box empty and returns to idle; any real edit (input event, or the two programmatic insertion paths) exits to idle.

Webview vars promptHist[] and histPos (init 0/length = idle). doSubmit pushes the submitted non-empty text (consecutive-duplicate skip) and sets histPos=promptHist.length. Box keydown: intercept only e.key ArrowUp/ArrowDown with no ctrl/meta/alt, not composing, no shift (shift+arrows keeps selection default): in idle, ArrowUp with an empty box and non-empty history enters recall (histPos=length-1, box=promptHist[histPos], caret end, preventDefault); ArrowDown in idle is default. In recalling, ArrowUp decrements histPos (clamp 0) and shows promptHist[histPos]; ArrowDown increments, and at histPos===length clears box.value and returns to idle; both preventDefault. An input listener on the box exits recall (histPos=length); the insert-into-input handler and the ctrl+Enter setRangeText path also set histPos=length explicitly. session-restored (accepted) resets promptHist=[], histPos=0, and clears box.value only if it was recalling (box held history-derived text); a user-authored draft is untouched.

### 8.2 a2: Bash-style recall with saved draft, entry from any box content

Like a1 but ArrowUp enters recall even with a non-empty draft, saving that draft and restoring it on ArrowDown past newest.

a1 plus a savedDraft string captured on entry from a non-empty box; ArrowDown past newest restores savedDraft instead of clearing.

**Rejected because:** Adds unrequested entry-from-nonempty-box semantics and a savedDraft state with extra session-switch disambiguation edges.

### 8.3 a3: Empty-box gate on every keypress (rev-1 shape)

Arrows recall only while box.value is empty — the first ArrowUp fills the box, so navigation stops after one step.

Gate each arrow keydown on box.value==="".

**Rejected because:** The rev-1 empty-box gate the review rejected: continuous navigation impossible (HIGH), keydown-only reset misses programmatic edits and cancels on modifier-only keys.

### 8.4 a4: Persist history via vs.setState or host store

a1 with history mirrored into webview state or the host session store.

Serialize promptHist on mutation; reload restores it; host variant adds a session-restored payload field.

**Rejected because:** Persists history across reloads or to the host — violates the explicit not-persisted, webview-local session scope.

## 9. References

- **[[c1]]** `code` `vscode-plugin/src/chat/chat-panel.ts:2810-2829` — "const box=document.getElementById("insrc-input"); function doSubmit(){if(!box.value.trim()...)return;...vs.postMessage({v:1,payload:{type:"submit-turn",text:box.value}});box.value="";...} box.addEvent"
- **[[c2]]** `code` `vscode-plugin/src/chat/chat-panel.ts:2804-2807` — "else if(m.type==="insert-into-input"){...box.value=box.value.slice(0,s)+v+box.value.slice(e);...box.selectionStart=box.selectionEnd=s+v.length;...box.focus();}"
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-panel.ts:2773-2786` — "else if(m.type==="session-restored"){if(typeof m.viewGeneration==="number"){if(m.viewGeneration<=viewGen)return;viewGen=m.viewGeneration;}else if(viewGen>0)return;cur=m.sessionId||"";t.textContent="";"
- **[[c4]]** `code` `vscode-plugin/src/chat/__tests__/chat-shell.test.ts:40-136` — "export function runShell(opts...): Shell { ... runInNewContext(script, context); ... const msg = (payload) => { for (const l of listeners) l({ data: { v: 1, payload } }); }; ... }"
