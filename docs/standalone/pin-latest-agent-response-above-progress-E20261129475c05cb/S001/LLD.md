<!-- insrc:artifact LLD-475c05cb4d0b796a-s1 -->

# LLD: STORY-475c05cb4d0b796a-s1 — Pin the latest agent response above the progress widget in a collapsed form

## Summary

**Epic:** `pin-latest-agent-response-above-progress`
**HLD base run:** `wf-1795954459924-lw3960`
**HLD effective hash:** `2140628b6383...`

Standalone small story: pin the latest agent response above the progress widget in the VS Code chat webview. A new #insrc-pinned band (flex:0 0 auto, max-height 96px, own scroll, tabindex=-1, hidden by default) sits between #insrc-termwrap (itself now tabindex=-1, the visible focus fallback) and #insrc-progress, so the transcript shrinks by exactly the band height and keeps scrolling as before. RESPONSE IDENTITY (one rule for live and restore): a response = all assistant output of ONE turnId joined in transcript order. ELIGIBILITY (review r4): a delta is pin-eligible only when the HOST-AUTHORIZED live turn matches — target.sessionId===cur && viewGeneration===viewGen && !m.info && ev.turnId === (activeProgress.turnId ?? pendingTurn, set by turn-running/turn-progress); a novel turnId alone is NOT authoritative, and a delta arriving before any authorization is rendered in the transcript but not pinned until that turnId is authorized. pinLive is initialized only on an authorized NEW turnId; a composer submit (typed or merely queued) NEVER touches pinLive, so a queued submit cannot truncate the active response. pinCommitted holds the last committed response; effective pin = pinLive (shown session + live turn) else pinCommitted (same session) else hidden; a non-info done/error commits pinLive (partial text commits); all-tool/errored turns keep pinCommitted; the band hides only on a response-less restore. SPLICE (r4): the restore pin carries lastRowIndex (absolute transcript index of the last covered row, from the host rowIndex stamps); a live delta with m.rowIndex <= lastRowIndex is a replay and is skipped (never double-counted); rowIndex greater appends; rowIndex absent appends. RESTORE: the host scans the FULL transcript and groups by turnId — latestAssistantPin returns the turnId group of the last non-info assistant row joined as {text, at, turnId, lastRowIndex}; LEGACY rows without provenance use the trailing consecutive assistant run, and the notice-exclusion guarantee applies ONLY to stamped rows — a legacy persisted notice may be pinned after reload (disclosed limit, covered by a legacy fixture). Restore mid-turn (pendingTurnId/progress.turnId === pin.turnId) seeds pinLive from the pin including lastRowIndex. DISCLOSURE (r4): per pinIdentity the band holds ONE STABLE host.collapsible wrapper created at first render (defaultCollapsed = !pinExpanded); every update re-renders reg.renderRow(vm) into a DETACHED node and grafts only the raw content node (the .insrc-collapse__body child(ren) when the fresh row wrapped its content for length, else the bubble content) into the stable wrapper body — the wrapper is never rebuilt, so a short-to-long threshold crossing cannot nest or duplicate toggles (toggle count stays 1, expansion preserved). pinExpanded is recorded by a delegated listener on the band for .insrc-collapse__chevron, is per session+identity, and resets on session-restored. Focus: if activeElement was inside replaced content (e.g. a link), focus moves to the band, or to #insrc-termwrap when the band hides. Host changes are all additive: session-store.ts TranscriptEntry gains optional turnId/info on assistant rows (old rows keep their exact shape); protocol.ts session-restored gains optional pin?: {text, at?, turnId?, lastRowIndex?} | null; postInfo/persistInfo deltas carry info:true. Changes confined to vscode-plugin/src/chat/{chat-panel.ts, protocol.ts, session-store.ts} + tests (chat-shell host+shell tests; CHAT_SHELL_PIN and chat-theme fixture move in the same commit), with a UX mock of the pinned band above the progress widget.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [HLD context](#2-hld-context)
3. [Contract details](#3-contract-details)
4. [Data model changes](#4-data-model-changes)
5. [Interaction with shared contracts](#5-interaction-with-shared-contracts)
6. [Error paths](#6-error-paths)
7. [Test strategy](#7-test-strategy)
8. [Migration](#8-migration)
9. [Alternatives considered](#9-alternatives-considered)
10. [UX](#10-ux)
11. [References](#11-references)

## 1. Epic impact analysis

**Does not apply**: Standalone story; nothing already built to analyse.

## 2. HLD context

**Framework:** Standalone feature — no parent HLD; grounded on triage analyze passes over the chat shell, its host and its persistence.
**Rollout phase:** standalone
**Owns:** `pinned-band` (pinned latest-agent-response band, turnId-identity pin state with host-authorized eligibility)
**Consumes:** `row-renderers` (render-registry row renderers + collapse primitive), `turn-events` (turn-event stream + session-restored + persisted rows)

**Adjacent scope (owned by other stories — do NOT implement here):**
- `progress-widget`: progress widget #insrc-progress directly below the pinned band
- `outbox`: outbox band (queue-gated) below the progress widget; queued drafts never touch the pin
- `transcript`: transcript pager/windowing above; session-restored window semantics unchanged

## 3. Contract details

**Surface level:** internal

### 3.1 `pinned markup (renderShell)`

```typescript
<div id="insrc-pinned" class="pinned" tabindex="-1" role="complementary" aria-label="latest agent response" hidden></div> between #insrc-termwrap (now tabindex="-1") and #insrc-progress
```

**Returns:** `void` — layout slot above the progress widget

**Preconditions:**
- renderShell emits it in the .box column

**Postconditions:**
- flex:0 0 auto; max-height 96px with own scroll; transcript shrinks by exactly the band height and keeps scrolling

### 3.2 `pinned CSS`

```typescript
#insrc-pinned{flex:0 0 auto;max-height:96px;overflow-y:auto;border-top:1px solid var(--border-lit);background:var(--bg-inset);} #insrc-pinned[hidden]{display:none;} #insrc-pinned:focus,#insrc-termwrap:focus{outline:none;}
```

**Returns:** `void` — the pinned band takes layout space above the progress bar

**Preconditions:**
- theme names exist in the layer

**Postconditions:**
- band visible only while a response is pinned

### 3.3 `pin state + updatePinned()/pinEvent() (webview shell)`

```typescript
var pinCommitted=null,pinLive=null,pinExpanded=false,pinIdentity=""; function updatePinned(): void; function pinEvent(m,ev): void
```

**Parameters:**
- `m: host message envelope` — turn-event (rowIndex/info/target) / session-restored (pin) / transcript-page
- `ev: TurnEvent | null` — the event, null for non-event messages

**Returns:** `void` — one update path for live deltas, terminal events, restore and paging

**Preconditions:**
- #insrc-pinned exists; reg.renderRow/reg.toViewModel + collapsible available; matchesTarget applied

**Postconditions:**
- pin shows ONLY the latest host-authorized response (one turnId, joined, no replay double-count); submit/queued-submit never clears or truncates pinLive; transcript-page never alters the pin; exactly one stable toggle per identity; focus always lands on a valid target

### 3.4 `host row stamping + restore scan (session-store.ts, rowForEvent, persistInfo, postRestored, protocol.ts)`

```typescript
rowForEvent(ev, info?); postRestored posts pin: latestAssistantPin(s.transcript) incl. lastRowIndex; postInfo/persistInfo deltas info:true
```

**Returns:** `void` — restore pin matches the live identity, identifies its covered rows for the replay splice, and skips stamped notices

**Preconditions:**
- rows plain-serialisable; existing sessions need no rewrite

**Postconditions:**
- older webviews ignore the additive fields; window semantics unchanged

## 4. Data model changes

### 4.1 `TranscriptEntry user|assistant|marker variant (session-store.ts)` — additive-field

optional turnId?: string and info?: boolean on assistant rows; existing rows keep their exact shape (k1)

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts#rowForEvent`
- `vscode-plugin/src/chat/session-store.ts`

### 4.2 `session-restored message (protocol.ts)` — additive-field

optional pin?: {text, at?, turnId?, lastRowIndex?} | null from latestAssistantPin over the full transcript

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts#postRestored`
- `vscode-plugin/src/chat/protocol.ts`

### 4.3 `turn-event info flag (protocol.ts)` — additive-field

postInfo/persistInfo assistant-deltas carry info:true; rowIndex already attached by postLive

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts#postInfo`
- `vscode-plugin/src/chat/chat-panel.ts#persistInfo`
- `vscode-plugin/src/chat/chat-panel.ts#postLive`

### 4.4 `shell DOM + webview pin state` — new

#insrc-pinned band between #insrc-termwrap (tabindex=-1) and #insrc-progress; one stable collapsible wrapper per pinIdentity; pin state session-local, not persisted

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts#renderShell`

### 4.5 `RowViewModel / TurnEvent (render-registry.ts, stream-events.ts)` — invariant-change

consumed unchanged; the pin renders kind assistant-text only, for host-authorized live-turn non-info deltas of the current turnId

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts#renderShell`

## 5. Interaction with shared contracts

| Contract | Role | How |
| :--- | :--- | :--- |
| `row-renderers` | consumed | reg.renderRow(assistantVm) into a detached node per update; only the raw content node is grafted into the stable pin wrapper (one toggle, threshold-proof); the wrapper is built once per pinIdentity via host.collapsible |
| `turn-events` | consumed | pin-eligible = host-authorized live turn (activeProgress.turnId ?? pendingTurn) + !info + session/viewGen match; rowIndex <= lastRowIndex replays skipped; done/error commit pinLive by turnId; session-restored pin seeds pinCommitted (+pinLive on restore-mid-turn with lastRowIndex); transcript-page ignored |

## 6. Error paths

**Error cases**

- **turn ends with no assistant text (all-tool turn, or terminal error)** (recoverable)
  - Detection: non-info done/error whose turnId has no pinLive
  - Response: pinCommitted untouched — the pin is the latest RESPONSE, not the latest event
  - User impact: none
- **queued submit while another turn is streaming** (recoverable)
  - Detection: doSubmit posts submit-turn; pinLive NOT reset
  - Response: active buffer keeps accumulating; later fragments append; done commits the full joined text
  - User impact: none
- **delta arrives before any turn authorization (no activeProgress/pendingTurn)** (recoverable)
  - Detection: turnId matches neither authorized id
  - Response: rendered in the transcript; pinned only once turn-running/turn-progress authorizes that turnId
  - User impact: pin starts at authorization, not at the very first fragment (documented)
- **novel/stale newer-looking turnId not authorized by the host** (recoverable)
  - Detection: turnId !== (activeProgress?activeProgress.turnId:pendingTurn)
  - Response: never pin-eligible, even if the id looks newer
  - User impact: none
- **replayed fragment already covered by the restore pin** (recoverable)
  - Detection: m.rowIndex <= pinLive.lastRowIndex
  - Response: skipped — never double-counted; rowIndex absent -> appended (cannot prove replay)
  - User impact: none
- **informational notice — live (own turnId, info) or persisted stamped (row info:true)** (recoverable)
  - Detection: m.info / unauthorized turnId / scan skips info rows
  - Response: transcript only; never pinned when provenance exists
  - User impact: none
- **LEGACY persisted notice (pre-upgrade row, no info field) after a real answer, then reload** (terminal)
  - Detection: last assistant row has no turnId/info
  - Response: DISCLOSED LIMIT: the legacy trailing-run fallback may pin the notice; the exclusion guarantee covers only stamped rows; a legacy fixture documents it
  - User impact: legacy sessions only: pin may show a persisted notice after reload
- **restored tail window contains no assistant row** (recoverable)
  - Detection: pin field from the FULL transcript
  - Response: real latest response (turnId group) pinned; transcript-page never alters the pin
  - User impact: none
- **multi-fragment live response, then reload** (recoverable)
  - Detection: rows stamped with the same turnId
  - Response: restore joins the same turnId group; pin text identical
  - User impact: none
- **restore while the turn is still active** (recoverable)
  - Detection: pendingTurnId/progress.turnId === pin.turnId
  - Response: pinLive seeded from pin incl. lastRowIndex; continuing deltas append, replays skipped, done commits the whole
  - User impact: none
- **streaming answer crosses the short/long collapse threshold** (recoverable)
  - Detection: fresh render shape changes (plain bubble <-> wrapped collapse)
  - Response: the stable pin wrapper is never rebuilt; only the raw content node is grafted — toggle count stays 1, expansion preserved
  - User impact: none
- **focus inside replaced pin content (e.g. a link) when the content is grafted** (recoverable)
  - Detection: activeElement inside the old body
  - Response: focus moves to the band (or #insrc-termwrap when the band hides) — always a valid visible target
  - User impact: focus leaves the disappearing node
- **error with observationFailure (non-terminal)** (recoverable)
  - Detection: ev.kind===error && ev.observationFailure
  - Response: ignored for the pin
  - User impact: none
- **newer webview with an older host (no pin field)** (recoverable)
  - Detection: m.pin undefined
  - Response: disclosed: band hides on restore until the next live response; no protocol error
  - User impact: pin absent after reload on mismatched host

**Edge cases**

| Input | Expected |
| :--- | :--- |
| first delta -> queued submit -> second delta -> done | pinLive never reset by submit; committed response = full joined text |
| early first delta before turn-running | not pinned until the host authorizes the turnId; pin starts at authorization (documented) |
| stale newer-looking turnId | never pin-eligible |
| replay of a fragment already in the restore pin (rowIndex <= lastRowIndex) | skipped; no double-count |
| interleaved tool-call/tool-result between deltas of one turn | one pinLive per turnId; tools never split it |
| legacy transcript: persisted notice after a real answer, reload | fixture documents the disclosed limit (trailing-run fallback may pin the notice) |
| persisted stamped notice after a real response, reload | scan skips info:true; the real response stays pinned |
| expanded SHORT pin receives a delta crossing the long threshold | toggle count stays 1 (stable wrapper), expansion preserved, focus on a valid target |
| session switch after expanding the pin | pinExpanded resets; the new session renders collapsed |
| pin hidden while focused | focus -> #insrc-termwrap (visible) |
| load-older page containing assistant rows | pin unchanged |
| session-restored with pin:null and no pendingTurn | band hidden |

**Invariants to preserve**

- transcript scrolling/pager/jump unchanged; the transcript shrinks by exactly the band height [[c5]]
- tool/command/status/notice rows never pinned when provenance exists; only host-authorized live-turn non-info deltas are pin-eligible [[c3]]
- session-restored window semantics unchanged; pin and row fields additive; old persisted rows keep their exact shape [[c6]]
- CHAT_SHELL_PIN and the chat-theme fixture move in the same commit as the shell text [[c5]]

## 7. Test strategy

**Test framework:** `node:test via runShell stub DOM (chat-shell.test.ts) + host-side unit tests for rowForEvent stamping / latestAssistantPin (+legacy fixture) + shell pin + chat-theme fixture; gate runs the pinned Node 22.22.1 tsx command; browser smoke reported via headless chrome CDP`

**Test levels**

- **unit** — pinned band behavior through the real shell script
  - Subjects: `markup order (band between #insrc-termwrap[tabindex=-1] and #insrc-progress, hidden by default) + one stable wrapper toggle per identity`, `lifecycle: host-authorized eligibility; pinLive initialised only on an authorized new turnId; first delta -> queued submit -> second delta -> done commits full text; all-tool/error keeps pinCommitted`, `provenance+splice: tool/notice/late/unauthorized-turnId never pinned; rowIndex <= lastRowIndex replays skipped`, `restore: session-restored pin (turnId group + lastRowIndex) authoritative; restore-mid-turn seeds pinLive; pin:null hides; transcript-page never alters the pin`, `disclosure: stable wrapper across the short/long threshold (toggle count 1, expansion preserved); focus fallback band-or-termwrap; expansion resets on session switch`, `layout: flex:0 0 auto band; transcript still scrolls`
- **unit-host** — persistence + restore scan
  - Subjects: `rowForEvent stamps turnId (+info); latestAssistantPin joins one turnId group with lastRowIndex, skips info rows; legacy fixture: unstamped notice after a real answer documents the disclosed trailing-run limit; multi-fragment then restore yields identical pin text`
  - Fixtures: `legacy transcript fixture without provenance fields`
- **contract** — shell snapshot pins
  - Subjects: `CHAT_SHELL_PIN chars/bytes/sha256`, `chat-theme before.ids gains insrc-pinned + added selectors`
  - Fixtures: `chat-theme-before.json gains insrc-pinned`
- **smoke** — real-browser check
  - Subjects: `band above progress; one collapsed toggle for short AND long answers; expanded short pin crossing the threshold keeps 1 toggle + expansion + valid focus; expand mid-stream; keyboard toggle; transcript scroll unchanged when the pin grows; hiding a focused pin; session switch collapses again; tool/notice rows not pinned`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `chat shell: the pinned band sits between #insrc-termwrap and #insrc-progress and renders the pinned response through one stable collapsed wrapper (toggle count 1 for short and long answers)` |
| `ac2` | `chat shell: the pin tracks one host-authorized response identity — pinLive initialised only on an authorized new turnId, deltas join across tool events, queued submit never truncates, done commits, all-tool/error keeps the previous response, unauthorized/replayed deltas skipped` |
| `ac3` | `chat shell: session-restored pins the host-supplied turnId group (stamped notices excluded), seeds pinLive with lastRowIndex on restore-mid-turn, and transcript pages never replace it` |
| `ac4` | `chat shell: the stable wrapper survives the short/long threshold with expansion, focus and inner scroll preserved; focus falls back to the band or #insrc-termwrap; expansion resets on session switch` |
| `ac5` | `chat shell: the pinned band takes layout space (flex:0 0 auto) and the transcript still scrolls` |
| `ac6` | `chat host: rowForEvent stamps assistant rows with turnId (+info), latestAssistantPin joins one turnId group with lastRowIndex, skips stamped info rows, and the legacy fixture documents the unstamped-notice limit` |
| `ac7` | `37ba4df2d254b5ee/s1 pin: the default rendered chat shell matches the pinned hash (sha256/chars/bytes)` |
| `ac8` | `chat theme: every selector and element id of the shell and the row renderer from before the change is still present, the added selectors are exactly the listed ones, and the shell is still one nonce'd inline script under the same policy` |
| `ac9` | `browser smoke: pinned widget placement, one-toggle collapse across the threshold, expand-mid-stream, scroll/focus behavior, session switch (reported)` |

## 8. Migration

**State before:** shell without the pinned band; session-restored without pin; assistant rows without turnId/info; informational deltas without info flag; pre-upgrade persisted rows have no provenance

**State after:** shell with #insrc-pinned (+ #insrc-termwrap tabindex=-1) and one stable pin wrapper per identity; session-restored carries additive pin {text,at,turnId,lastRowIndex}; assistant rows stamped turnId (+info for notices); info deltas; host-authorized eligibility + rowIndex splice

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. session-store.ts + rowForEvent/persistInfo: stamp assistant rows with additive turnId/info (old rows unchanged; legacy limit disclosed) — ↩ rollbackable
2. protocol.ts + postRestored + postInfo/persistInfo: additive pin field (with lastRowIndex) + info deltas — ↩ rollbackable
3. renderShell: pinned band + pin state machine with stable wrapper; move CHAT_SHELL_PIN + chat-theme fixture in the same commit — ↩ rollbackable

**Backward compat:** all additive optional fields — older webviews ignore pin/info; older hosts give no pin (disclosed: band hides on restore until next live response); legacy unstamped rows use the trailing-run fallback and the notice-exclusion guarantee does not apply to them; persisted sessions need no rewrite

## 9. Alternatives considered

### 9.1 a1: Turn-identity pin with host-authorized eligibility, rowIndex splice boundary, and one stable disclosure wrapper per identity — **CHOSEN**

Pin-eligible = host-authorized live turn (activeProgress.turnId ?? pendingTurn) + !info + matching session/viewGen; restore pin carries turnId + lastRowIndex and replays (rowIndex <= lastRowIndex) are skipped; the pin renders through ONE stable host.collapsible wrapper per identity, grafting only the raw content node per update.

Webview pin state machine with pinCommitted/pinLive/pinIdentity/pinWrap; host stamps rows turnId/info, posts additive pin {text,at,turnId,lastRowIndex} from latestAssistantPin over the full transcript; legacy unstamped rows: trailing-run fallback with the notice-exclusion guarantee limited to stamped rows (disclosed + fixture).

### 9.2 a2: CSS-sticky last assistant row inside the transcript

position:sticky on the final assistant row.

Sticky class on the last assistant row.

**Rejected because:** not above the progress bar; breaks scroll; does not answer provenance/restore/granularity

### 9.3 a3: Host-tracked pinned response with full persistence

Host tracks the latest response per turn and persists it as a dedicated record.

New persisted record + new message type.

**Rejected because:** the transcript rows already carry the response; stamping them is smaller and keeps one source of truth

## 10. UX

- [UX mock](./ux-mock.html)

## 11. References

- **[[c1]]** `code` `vscode-plugin/src/chat/chat-panel.ts#renderShell`
- **[[c2]]** `code` `vscode-plugin/src/chat/render-registry.ts#renderRegistryWebviewSource`
- **[[c3]]** `code` `vscode-plugin/src/chat/render-registry.ts#toViewModel`
- **[[c4]]** `code` `vscode-plugin/src/chat/stream-events.ts#TurnEvent`
- **[[c5]]** `code` `vscode-plugin/src/chat/__tests__/chat-shell.test.ts#runShell`
- **[[c6]]** `code` `vscode-plugin/src/chat/chat-panel.ts#postRestored`
- **[[c7]]** `code` `vscode-plugin/src/chat/protocol.ts`
- **[[c8]]** `code` `vscode-plugin/src/chat/transcript-window.ts#latestWindow`
- **[[c9]]** `code` `vscode-plugin/src/chat/chat-panel.ts#postInfo`
- **[[c10]]** `code` `vscode-plugin/src/chat/chat-panel.ts#rowForEvent`
- **[[c11]]** `code` `vscode-plugin/src/chat/session-store.ts#TranscriptEntry`
- **[[c12]]** `code` `vscode-plugin/src/chat/chat-panel.ts#postLive`
