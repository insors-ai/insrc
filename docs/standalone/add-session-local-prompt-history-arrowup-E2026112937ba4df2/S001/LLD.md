<!-- insrc:artifact LLD-37ba4df2d254b5ee-s1 -->

# LLD: STORY-37ba4df2d254b5ee-s1 — Add session-local prompt history with ArrowUp/ArrowDown recall in the chat prompt

## Summary

**Epic:** `add-session-local-prompt-history-arrowup`
**HLD base run:** `wf-1795931073646-34uug4`
**HLD effective hash:** `37ba4df2d254...`

The chat webview keeps a per-session prompt history: every submitted prompt is pushed onto an in-memory array when doSubmit posts submit-turn, and while the prompt box is empty, ArrowUp/ArrowDown walk that array (oldestward/newestward, most-recent-first) writing the recalled text into the box; ArrowDown past the newest restores the draft that was in the box before recall began. The array resets when a session-restored message switches the active session, so history never leaks across sessions, and nothing is written to disk or to the host.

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
function doSubmit(): void — posts {type:"submit-turn", text} and clears #insrc-input
```

**Returns:** `void` — no return; side effects are the submit-turn post, history capture, and box clear

**Preconditions:**
- box.value.trim() is non-empty, or attachment chips are present (existing guard)

**Postconditions:**
- the submitted text is appended to promptHist (unless identical to the last entry), histIdx resets to the newest position, box.value is cleared

### 3.2 `box keydown handler (#insrc-input, vscode-plugin/src/chat/chat-panel.ts:2822)`

```typescript
box.addEventListener("keydown", e => void) — extended with an ArrowUp/ArrowDown branch
```

**Parameters:**
- `e: KeyboardEvent` — key dispatch: Enter submits (existing); ArrowUp/ArrowDown recall history only when box.value is empty

**Returns:** `void` — preventDefault on handled arrows so the caret does not move

**Preconditions:**
- box.value is the empty string for the recall branch; non-empty box keeps default textarea arrow behavior

**Postconditions:**
- ArrowUp: histIdx moves one step older (clamped at 0), box shows promptHist[histIdx] with caret at end; first ArrowUp saves the current draft; ArrowDown: histIdx moves one step newer, past the newest restores the saved draft and clears it; any other key resets histIdx to the newest position

### 3.3 `session-restored message handler (webview shell, vscode-plugin/src/chat/chat-panel.ts:2773)`

```typescript
else if(m.type==="session-restored"){ ... cur=m.sessionId ... } — extended to reset prompt history
```

**Parameters:**
- `m: session-restored payload` — sets the active session; now also resets promptHist and histIdx

**Returns:** `void` — side effect only

**Preconditions:**
- viewGeneration guard passes (existing)

**Postconditions:**
- promptHist=[] and histIdx=-1 whenever a session-restored arrives, so history is local to the active session and a webview reload starts empty

## 4. Data model changes

### 4.1 `promptHist (new webview state)` — new

string[] of submitted prompts for the active session, in submission order, most recent last; consecutive duplicates are not stored; in-memory only (webview JS var next to cur), never serialized, never sent to the host.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:2602`
- `vscode-plugin/src/chat/chat-panel.ts:2818`
- `vscode-plugin/src/chat/chat-panel.ts:2822`
- `vscode-plugin/src/chat/chat-panel.ts:2773`

### 4.2 `histIdx (new webview state)` — new

integer index into promptHist while recalling; the newest position means editing a fresh draft; reset on submit and on any non-arrow key.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:2822`
- `vscode-plugin/src/chat/chat-panel.ts:2818`

### 4.3 `savedDraft (new webview state)` — new

string holding the box content captured when recall begins, restored by ArrowDown past the newest entry; empty string in the common empty-box case.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:2822`

## 5. Error paths

**Error cases**

- **ArrowUp pressed with empty history** (recoverable)
  - Detection: histIdx navigation clamps at the array bounds (out-of-range index is a no-op)
  - Response: Nothing changes; with an empty history the key falls through to default behavior (a no-op in an empty textarea anyway)
  - User impact: None — pressing ArrowUp on a fresh chat does nothing visible
- **Recall while an IME composition is active on the box** (recoverable)
  - Detection: e.isComposing / e.keyCode===229 flags (same guard as the Enter path)
  - Response: Skip history recall during composition so candidate-window navigation is untouched
  - User impact: IME users get normal candidate selection
- **Submit with attachments-only (blank box + chips)** (recoverable)
  - Detection: doSubmit existing guard allows a blank box when attachment chips are present; the would-be history entry is the empty box text
  - Response: Do not push an empty string into promptHist (only push when the text trims non-empty); attachments are not part of prompt history
  - User impact: History contains prompts, not attachment-only submits

**Edge cases**

| Input | Expected |
| :--- | :--- |
| Box non-empty and user presses ArrowUp/ArrowDown | Default textarea behavior (caret line movement) — the recall branch is gated on an empty box, so typing is never disturbed |
| Same prompt submitted twice in a row | Stored once (consecutive-duplicate skip) so ArrowUp does not bounce between identical entries |
| ArrowUp several times, then type a character, then ArrowUp again | Editing resets histIdx to newest; the next ArrowUp recalls the most recent entry again |
| ArrowUp once from an empty box, then ArrowDown past the newest | Box returns to the saved draft (empty here) and histIdx is back at newest; further ArrowDown is a no-op |
| session-restored arrives for the SAME session after a webview reload | promptHist resets to [] — in-memory state was already lost on reload; history is per webview-session-lifetime |
| session-restored switches to a different session | promptHist resets — history never crosses sessions |
| Very long prompt recalled | box.value set to the full text with caret at end; the textarea scrolls to the caret natively |
| Multi-line prompt (newlines from ctrl+Enter) | Recalled verbatim including newlines; the textarea shows all lines |

**Invariants to preserve**

- Enter submission semantics unchanged: Enter (without ctrl/meta/shift/alt, not composing) still posts submit-turn exactly once and clears the box; ctrl/cmd+Enter still inserts a newline [[c1]]
- The host protocol is untouched: no new message types, submit-turn payload shape unchanged, nothing posted to the host about history [[c1]]
- Popup menus keep their own ArrowUp/ArrowDown handling (chatMenuKey) — the box-level branch must not interfere when a popup is open [[c2]]
- Session switching still clears the transcript on session-restored (existing behavior); the history reset rides the same handler [[c3]]
- SHELL_BASELINE sha256 pin tests move in the same commit as any shell script change [[c4]]

## 6. Test strategy

**Test framework:** `node:test via tsx on pinned Node 22.22.1 — behavior tests execute the real rendered shell script with the runShell fake-DOM harness in vscode-plugin/src/chat/__tests__/chat-shell.test.ts (drive host messages via shell.msg, key events on the #insrc-input stub, read posted messages via shell.sent); source-level pins in vscode-plugin/src/chat/__tests__/chat-panel.test.ts (SHELL_BASELINE sha256 moves in the same commit).`

**Test levels**

- **unit** — shell source assertions: the box keydown handler contains an ArrowUp/ArrowDown branch gated on an empty box, doSubmit captures history, session-restored resets it; SHELL_BASELINE recomputed and declared in the same commit
  - Subjects: `renderShellFor(SHELL_BASELINE.nonce)`, `box keydown source`, `doSubmit source`, `SHELL_BASELINE pin`
- **integration** — execute the real shell via runShell: submit prompts (Enter on #insrc-input), then ArrowUp/ArrowDown on the empty box and assert box.value sequences, draft restore, duplicate skip, session-restored reset, and that submit-turn posts are unchanged
  - Subjects: `runShell executed prompt-history keydown behavior`, `session-restored resets prompt history`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `every submitted (non-empty) prompt is captured in order; consecutive duplicates stored once; blank-box attachment-only submits are not captured` |
| `ac2` | `empty box: ArrowUp recalls most-recent first then older, caret at end; ArrowDown walks back newer and past newest restores the saved draft; non-empty box: arrows keep default behavior; IME composing skips recall` |
| `ac3` | `session-restored (same or different session) resets history; history never crosses sessions; nothing about history is posted to the host (shell.sent contains only submit-turn etc.)` |
| `ac4` | `Enter submit semantics unchanged (one submit-turn post, box cleared, running state set as before); SHELL_BASELINE pin test passes with the recomputed hash in the same commit` |

## 7. Migration

**State before:** The chat webview shell has no prompt history: doSubmit posts submit-turn and clears the box; the box keydown handler deals with Enter only; session-restored sets cur and clears the transcript. No persisted prompt state exists anywhere (webview, host, disk).

**State after:** The shell additionally keeps promptHist[], histIdx and savedDraft as in-memory webview vars: doSubmit captures each submitted non-empty prompt, the empty-box ArrowUp/ArrowDown branch recalls entries, and session-restored resets the history. Still nothing persisted anywhere; the host protocol is unchanged.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the three webview vars (promptHist, histIdx, savedDraft) next to cur in the shell script — pure addition — ↩ rollbackable
2. Extend doSubmit to push the submitted text (skipping consecutive duplicates and empty text) and reset histIdx — ↩ rollbackable
3. Extend the box keydown handler with the empty-box-gated ArrowUp/ArrowDown recall branch — ↩ rollbackable
4. Reset promptHist/histIdx in the session-restored handler — ↩ rollbackable
5. Move the SHELL_BASELINE pin to the recomputed hash in the same commit as the shell change, with the reason comment — ↩ rollbackable

**Backward compat:** Fully backward compatible: no public API, protocol message, persisted schema, or on-disk format changes. Removing the branch restores prior behavior exactly (rollbackable per step).

## 8. Alternatives considered

### 8.1 a1: In-memory per-session array + keydown branch (minimal) — **CHOSEN**

A webview-local promptHist array captured in doSubmit; ArrowUp/ArrowDown in the existing box keydown handler recall entries only while the box is empty; reset on session-restored.

Add var promptHist=[] and var histIdx=-1 next to cur; in doSubmit, push the submitted text (skip when identical to the immediately-last entry) before clearing the box and reset histIdx; in the box keydown handler, handle ArrowUp/ArrowDown only when the box is empty: ArrowUp moves histIdx toward older entries and writes promptHist[histIdx] into the box with the caret at the end, ArrowDown moves toward newer and past the newest restores the saved draft; any other key or edit resets histIdx. Reset promptHist=[] and histIdx=-1 in the session-restored handler where cur is set.

### 8.2 a2: vs.setState persistence across webview reloads

Same as a1 but mirror promptHist into vs.setState so history survives a webview reload, still keyed per session id.

a1 plus vs.setState({promptHist}) on every mutation and vs.getState() on script start, validated against cur on session-restored.

**Rejected because:** Over-persists via vs.setState beyond the requested in-memory session scope; adds keying/staleness edge cases.

### 8.3 a3: Host-side session store history

Capture prompts in the extension host (session-store) on submit-turn and send them down with session-restored; the webview only renders recall.

Persist submitted prompts per session in the host session store, include them in the session-restored payload, webview keeps only histIdx for navigation.

**Rejected because:** Writes prompts to the host session store and protocol — violates the explicit not-persisted, webview-local constraint; much larger blast radius.

### 8.4 a4: Dropdown recall menu (like the history chip)

A popup listing previous prompts, opened by ArrowUp, instead of direct textarea recall.

Render a menu of promptHist entries above the input on ArrowUp; Enter or click inserts the chosen entry into the box.

**Rejected because:** Menu-based recall changes the requested interaction shape and adds UI surface and focus juggling.

## 9. References

- **[[c1]]** `code` `vscode-plugin/src/chat/chat-panel.ts:2810-2829` — "const box=document.getElementById("insrc-input"); function doSubmit(){if(!box.value.trim()...)return;...vs.postMessage({v:1,payload:{type:"submit-turn",text:box.value}});box.value="";...} box.addEvent"
- **[[c2]]** `code` `vscode-plugin/src/chat/chat-panel.ts:2668` — "function chatMenuKey(trigger,menu,e){...if(e.key==="ArrowDown"){...}else if(e.key==="ArrowUp"){...}...}"
- **[[c3]]** `code` `vscode-plugin/src/chat/chat-panel.ts:2773` — "else if(m.type==="session-restored"){...cur=m.sessionId||"";t.textContent="";reg.resetKeys();..."
- **[[c4]]** `code` `vscode-plugin/src/chat/__tests__/chat-shell.test.ts:40` — "export function runShell(opts...): Shell { ... runInNewContext(script, context); ... }"
