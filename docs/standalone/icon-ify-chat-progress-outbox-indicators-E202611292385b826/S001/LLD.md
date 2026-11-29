<!-- insrc:artifact LLD-2385b826b93bfd27-s1 -->

# LLD: STORY-2385b826b93bfd27-s1 — Icon-ify the chat progress/outbox indicators and make the queued list a collapsed-by-default disclosure with count + next-message snippet

## Summary

**Epic:** `icon-ify-chat-progress-outbox-indicators`
**HLD base run:** `wf-1795944817808-5a6g1e`
**HLD effective hash:** `5dff9fb8361e...`

Rev 3 icon-ifies the chat panel's progress and queued-message indicators and wraps the queued list in a native details/summary disclosure, with the queued view placed ABOVE the chat input: the panel lives inside the existing #insrc-outbox band, which already sits between the progress bar and .inputbar in the .box flex column (chat-panel.ts:2879 before :2880), so top-to-bottom order is transcript → progress widget → queued panel → chat input. The progress widget (#insrc-progress, role=status) shows a per-phase icon glyph in an aria-hidden .plabel with the status exposed as text via the status role (spin dots and per-second elapsed timer aria-hidden); one shared update path serves initial idle, setProgress and setIdle, with precedence custom label > phase map > 'working…' and an unknown-phase fallback (⟳ + raw label). Each outbox row shows an aria-hidden state icon plus a visible truncated first-line preview as its message identifier (full text in title/aria-label), and every action button is labeled per row ('cancel message #2: summarize…'). The panel is collapsed on first display but preserves the user's open choice across same-session refreshes; if a rebuild removes the focused row, focus moves to the summary, or to #insrc-input (directly below the band) when the band disappears. The collapsed summary applies the explicit policy: count = queued+retrying rows (with '· M failed' when failed rows exist, 'N in outbox' when only failed), next = first waiting row by position else the first row overall, snippet = first non-empty line capped ~48 chars with attachment/empty fallbacks. The host OutboxView payload, outbox-* messages and progress phases are consumed unchanged — changes are confined to the chat shell in vscode-plugin/src/chat/chat-panel.ts plus its tests (CHAT_SHELL_PIN and chat-theme-before.json move in the same commit), with the UX mock regenerated showing the panel above the input, plus a browser keyboard/a11y smoke check.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [UX](#9-ux)
10. [References](#10-references)

## 1. Epic impact analysis

**Does not apply**: Standalone, nothing built yet; rev 3 of the draft LLD.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD. Rev 3 adds the placement correction (queued view above the chat input). No HLD shared contracts.
**Rollout phase:** standalone

## 3. Contract details

**Surface level:** internal

### 3.1 `updateProgress (new shared webview-shell helper)`

```typescript
function updateProgress(glyph: string, statusText: string): void
```

**Parameters:**
- `glyph: string` — decorative glyph for aria-hidden .plabel
- `statusText: string` — accessible status via role=status on #insrc-progress + title

**Returns:** `void` — single update path for initial idle, setProgress, setIdle so glyph/status never go stale

**Preconditions:**
- #insrc-progress exists with role="status" (chat-panel.ts:2876)

**Postconditions:**
- .plabel aria-hidden shows glyph; hidden status node + aria-label carry statusText; #insrc-elapsed aria-hidden

### 3.2 `setProgress (webview shell, chat-panel.ts:2723)`

```typescript
function setProgress(text: string, startedAt: number | null | undefined): void
```

**Parameters:**
- `text: string` — phase label → status text; glyph from phase map
- `startedAt: number | null | undefined` _(optional)_ — elapsed anchor; null clears

**Returns:** `void` — running-phase update via updateProgress + elapsed timer

**Preconditions:**
- #insrc-progress exists

**Postconditions:**
- class 'progress'; precedence label > phase map > 'working…'; unknown phase → ⟳ + raw label; elapsed aria-hidden

### 3.3 `setIdle (webview shell, ~chat-panel.ts:2712)`

```typescript
function setIdle(): void
```

**Returns:** `void` — return-to-idle via the same updateProgress path (○, 'idle')

**Preconditions:**
- #insrc-progress exists

**Postconditions:**
- class 'progress idle'; status 'idle'; elapsed cleared

### 3.4 `renderOutbox (webview shell, chat-panel.ts:2484)`

```typescript
function renderOutbox(v: OutboxView): void
```

**Parameters:**
- `v: OutboxView` — host outbox view — UNCHANGED (sessionId, rows[], capacity, runningChat, blockedBy, aheadFromOtherChats, activeTurns, note)

**Returns:** `void` — rebuilds #insrc-outbox — the band ABOVE .inputbar (chat-panel.ts:2879 < :2880): context line, details panel with count+snippet summary, icon+preview rows with per-row-labeled actions, note, hidden state, focus restoration

**Errors:**
- `ignored-view` when v null/undefined or v.sessionId !== current session — render skipped

**Preconditions:**
- queueOn shell; hook m.type==='outbox' (chat-panel.ts:2768)

**Postconditions:**
- <details id=insrc-obpanel> wraps #insrc-oblist INSIDE #insrc-outbox → queued panel appears ABOVE the chat input; open not modified on same-session rebuilds (first display collapsed)
- summary #insrc-obpanel-sum: 'N queued · next: <snippet>' (N = queued+retrying; '· M failed' suffix when failed/not-delivered rows exist; 'N in outbox' when only failed; panel hidden when no rows, context line only)
- next = first queued/retrying row by position, else first row overall (failed-only discoverable)
- snippet = first non-empty line, ~48 chars + '…'; attachment-only → '📎 N'; empty → '(empty)'
- row = aria-hidden .outbox__icon + visible .outbox__preview + existing spans; full text in title/aria-label; actions labeled '<action> message #<pos>: <snippet>'
- focus: removed focused row → #insrc-obpanel-sum; band now hidden → #insrc-input; else untouched
- countdown + hidden rules unchanged

## 4. Data model changes

### 4.1 `OutboxView (host->webview payload)` — invariant-change

Consumed unchanged — rendering-only.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:2484`
- `vscode-plugin/src/chat/chat-panel.ts:2768`

### 4.2 `ChatShellDom` — field-add

PLACEMENT: no reorder — #insrc-outbox stays above .inputbar (:2879 < :2880). Inside it, #insrc-oblist becomes <details id=insrc-obpanel><summary id=insrc-obpanel-sum></summary>…</details>. Rows gain aria-hidden .outbox__icon + visible .outbox__preview; actions gain row-specific labels; #insrc-progress gains role="status", aria-hidden .plabel/.spin/#insrc-elapsed, hidden status node. #insrc-obsum/#insrc-obnote unchanged.

```
inside #insrc-outbox: <div id="insrc-oblist" class="outbox__list"> → <details id="insrc-obpanel" class="outbox__panel"><summary id="insrc-obpanel-sum"></summary><div id="insrc-oblist" class="outbox__list"></div></details>
```

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:2879-2880`
- `vscode-plugin/src/chat/chat-panel.ts:2484-2502`
- `vscode-plugin/src/chat/chat-panel.ts:2876`

### 4.3 `ProgressPhase label map` — field-modify

Labels → glyphs (▶ starting, ⟳ working, ⏸ waiting, ○ idle); precedence label > phase map > 'working…'; unknown → ⟳ + raw label.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts:2723`
- `vscode-plugin/src/chat/chat-panel.ts:2726`
- `vscode-plugin/src/chat/chat-panel.ts:2764`
- `vscode-plugin/src/chat/chat-panel.ts:2781`

## 5. Error paths

**Error cases**

- **renderOutbox with v=null or foreign session** (recoverable)
  - Detection: guard v.sessionId!==cur (chat-panel.ts:2484)
  - Response: early return, no render
  - User impact: none
- **rebuild removes the row holding keyboard focus** (recoverable)
  - Detection: activeElement inside #insrc-obpanel before clearing
  - Response: focus #insrc-obpanel-sum after rebuild; band now hidden → #insrc-input (directly below the band); else untouched
  - User impact: keyboard user never loses their place
- **user expanded the panel, same-session update arrives** (recoverable)
  - Detection: renderOutbox rebuild
  - Response: open untouched — expansion persists; only first display is collapsed
  - User impact: queue actions not interrupted
- **empty outbox (no rows/parts/note)** (recoverable)
  - Detection: rows.length===0 && parts.length===0 && !v.note (:2502)
  - Response: obBox.hidden=true; focus inside → #insrc-input
  - User impact: band disappears cleanly above the input
- **retrying rows with nextAttemptAt** (recoverable)
  - Detection: obCounts
  - Response: countdown updates in place; retry-now posts outbox-retry-now with seq
  - User impact: user can force-retry

**Edge cases**

| Input | Expected |
| :--- | :--- |
| mixed states: first row failed, a retry waiting | count = queued+retrying with '· M failed'; next = first waiting row by position, not the failed first row |
| failed-only outbox | 'N in outbox · next: <first row snippet>' — resend/dismiss discoverable from the collapsed summary above the input |
| no rows, only context parts | panel hidden; #insrc-obsum context line only |
| leading blank lines in next message | snippet = first non-empty line |
| attachment-only / empty prompt | '📎 N' / '(empty)' |
| very long first line | ~48 chars + '…'; full text in title/aria-label |
| unknown/custom progress phase or label | status = label else phase map else 'working…'; ⟳ glyph for unknown; never blank |
| per-second elapsed tick | #insrc-elapsed aria-hidden — not announced |
| queueOn=false shell | no outbox markup; progress changes still apply |

**Invariants to preserve**

- Queued panel appears ABOVE the chat input — #insrc-outbox (details panel inside) stays before .inputbar in the .box column [[vscode-plugin/src/chat/chat-panel.ts:2879-2880]]
- OutboxView payload and outbox-* message semantics unchanged — rendering-only [[vscode-plugin/src/chat/chat-panel.ts:2768]]
- Icons aria-hidden and paired with real text: visible row preview + title/aria-label; role=status progress text; per-row action labels [[vscode-plugin/src/chat/chat-panel.ts:2478-2502]]
- Panel collapsed on first display; expansion preserved across same-session refreshes; focus restored to summary/input [[vscode-plugin/src/chat/docs-review-panel.ts:2441]]
- CHAT_SHELL_PIN moves in the same commit as the shell change; CSP-safe native details; /* */ comments only in the one-line script [[vscode-plugin/src/chat/__tests__/chat-shell.test.ts:1500-1506]]

## 6. Test strategy

**Test framework:** `node:test via tsx on pinned Node 22.22.1; runShell fake-DOM harness in chat-shell.test.ts executes the real shell; theme fixture chat-theme.test.ts + chat-theme-before.json; browser keyboard/a11y smoke reported`

**Test levels**

- **unit** — placement: outbox band with details#insrc-obpanel inside precedes .inputbar — queued view above the chat input
  - Subjects: `chat shell: the queued panel sits above the chat input — the outbox band (with details#insrc-obpanel inside) precedes .inputbar in the shell`
- **unit** — progress widget: shared update path, aria-hidden glyph, role=status text, elapsed aria-hidden, precedence + fallback
  - Subjects: `chat shell: setProgress/setIdle share one update path — per-phase icon glyph in an aria-hidden .plabel, status text via role=status, elapsed aria-hidden, unknown-label fallback`
- **unit** — panel: collapsed on first display, expansion preserved across refreshes, count+snippet summary incl. mixed/failed-only/context-only
  - Subjects: `chat shell: the outbox queued list is a details/summary panel — collapsed on first display, expansion preserved across same-session refreshes, summary shows count + next-message snippet per the mixed-state policy`
- **unit** — rows: icon + visible preview, per-row action labels, two same-state rows distinguishable, focus restoration, outbox-* posts unchanged
  - Subjects: `chat shell: outbox rows render a state icon + visible preview identifier, with per-row-labeled actions and focus moved to the summary (or input) when a rebuild removes the focused row`
- **unit** — snippet edge cases
  - Subjects: `chat shell: snippet policy — leading blank lines skipped, attachment-only and empty fallbacks, long-line truncation`
- **unit** — shell pin moves with the shell commit
  - Subjects: `chat shell: the shell pin (chars/bytes/sha256) matches the updated shell`
- **unit** — theme fixture: new ids/selectors
  - Subjects: `chat theme: shell ids/selectors/style-block fixture matches the updated shell (insrc-obpanel/insrc-obpanel-sum ids, .outbox__panel/.outbox__icon/.outbox__preview selectors)`
  - Fixtures: `vscode-plugin/src/chat/__tests__/chat-theme-before.json (regenerated)`
- **smoke** — browser keyboard/a11y (native focus restoration, role=status announcements) — reported evidence
  - Subjects: `browser smoke: keyboard navigation and accessible names of the progress status and the queued panel (native focus restoration, role=status announcements)`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `placement-above-input` | `chat shell: the queued panel sits above the chat input — the outbox band (with details#insrc-obpanel inside) precedes .inputbar in the shell` |
| `ac-progress-icon` | `chat shell: setProgress/setIdle share one update path — per-phase icon glyph in an aria-hidden .plabel, status text via role=status, elapsed aria-hidden, unknown-label fallback` |
| `ac-queued-icons` | `chat shell: outbox rows render a state icon + visible preview identifier, with per-row-labeled actions and focus moved to the summary (or input) when a rebuild removes the focused row` |
| `ac-panel-closed-default` | `chat shell: the outbox queued list is a details/summary panel — collapsed on first display, expansion preserved across same-session refreshes, summary shows count + next-message snippet per the mixed-state policy` |
| `ac-summary-count-snippet` | `chat shell: the outbox queued list is a details/summary panel — collapsed on first display, expansion preserved across same-session refreshes, summary shows count + next-message snippet per the mixed-state policy`, `chat shell: snippet policy — leading blank lines skipped, attachment-only and empty fallbacks, long-line truncation` |
| `rf1-row-identifier` | `chat shell: outbox rows render a state icon + visible preview identifier, with per-row-labeled actions and focus moved to the summary (or input) when a rebuild removes the focused row` |
| `rf2-focus-expansion` | `chat shell: the outbox queued list is a details/summary panel — collapsed on first display, expansion preserved across same-session refreshes, summary shows count + next-message snippet per the mixed-state policy`, `browser smoke: keyboard navigation and accessible names of the progress status and the queued panel (native focus restoration, role=status announcements)` |
| `rf3-count-next-policy` | `chat shell: the outbox queued list is a details/summary panel — collapsed on first display, expansion preserved across same-session refreshes, summary shows count + next-message snippet per the mixed-state policy`, `chat shell: snippet policy — leading blank lines skipped, attachment-only and empty fallbacks, long-line truncation` |
| `rf4-progress-a11y` | `chat shell: setProgress/setIdle share one update path — per-phase icon glyph in an aria-hidden .plabel, status text via role=status, elapsed aria-hidden, unknown-label fallback`, `browser smoke: keyboard navigation and accessible names of the progress status and the queued panel (native focus restoration, role=status announcements)` |
| `ac-shell-integrity` | `chat shell: the shell pin (chars/bytes/sha256) matches the updated shell`, `chat theme: shell ids/selectors/style-block fixture matches the updated shell (insrc-obpanel/insrc-obpanel-sum ids, .outbox__panel/.outbox__icon/.outbox__preview selectors)` |

## 7. Migration

**State before:** Text .plabel on progress; outbox rows as text under #insrc-oblist (band already above .inputbar); no disclosure panel; no role=status.

**State after:** Icon glyphs + role=status on progress; icon+preview rows inside a details/summary panel within the outbox band — still above the chat input.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. No persisted state migrates — rendering-only; CHAT_SHELL_PIN and chat-theme-before.json move in the same commit as the shell change. Placement needs no markup move: #insrc-outbox already precedes .inputbar. — ↩ rollbackable

**Backward compat:** Not applicable — webview shell rebuilt from source each start.

## 8. Alternatives considered

### 8.1 a1: Queued panel inside the existing outbox band, above the input (keep DOM order) — **CHOSEN**

The details/summary panel lives inside #insrc-outbox, which already sits between the progress bar and .inputbar — queued view above the chat input, zero markup moves.

Wrap #insrc-oblist in <details id=insrc-obpanel> inside the existing #insrc-outbox band (chat-panel.ts:2879, before .inputbar at :2880). All rev-2 behavior (icons, previews, labels, focus, summary policy) unchanged.

### 8.2 a2: Move the outbox band below the input bar

Reorder so queued list renders under .inputbar.

Move the #insrc-outbox markup after .inputbar.

**Rejected because:** Contradicts the explicit placement requirement.

### 8.3 a3: Merge the queued panel into the progress bar

Render queued rows inside #insrc-progress.

Absorb oblist into the progress widget.

**Rejected because:** Not asked for; mixes distinct widgets.

## 9. UX

- [UX mock](./ux-mock.html)

## 10. References

- **[[c1]]** `file` `vscode-plugin/src/chat/chat-panel.ts:2876-2880`
- **[[c2]]** `file` `vscode-plugin/src/chat/chat-panel.ts:2474-2502`
- **[[c3]]** `file` `vscode-plugin/src/chat/chat-panel.ts:2711-2726`
- **[[c4]]** `file` `vscode-plugin/src/chat/docs-review-panel.ts:2441`
- **[[c5]]** `file` `vscode-plugin/src/chat/__tests__/chat-shell.test.ts:544-660`
- **[[c6]]** `file` `vscode-plugin/src/chat/__tests__/chat-shell.test.ts:1500-1506`
