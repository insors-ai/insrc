<!-- insrc:artifact LLD-2737080fb55fb7d5-s1 -->

# LLD: STORY-2737080fb55fb7d5-s1 — Start a new chat from a locked chat using a generated context

## Summary

**Epic:** `start-new-chat-from-locked-chat`
**HLD base run:** `wf-1798524124697-nq5905`
**HLD effective hash:** `4590a37440d0...`

A locked chat gets a 'Start new chat' button: it condenses the newest part of that chat with the cheap model and opens a new chat, with the old chat's provider and mode, that receives it as a handover with a note asking it to take no action. In the same change the upgrade panel is put right: chats that can be typed in show its controls again, and locked chats show only its status sentence.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Diagrams](#4-diagrams)
5. [Error paths](#5-error-paths)
6. [Test strategy](#6-test-strategy)
7. [Migration](#7-migration)
8. [Alternatives considered](#8-alternatives-considered)
9. [UX](#9-ux)
10. [References](#10-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal-shared

### 2.1 `conversation.handover`

```typescript
(params: { repo: string; transcript: string }) => Promise<{ context: string; usedChars: number; model: string }>
```

**Parameters:**
- `repo: string` — Registered repo of the chat; picks the per-repo model routing and is the model call's working directory
- `transcript: string` — The newest part of the chat as plain text, rendered by the extension

**Returns:** `{ context: string; usedChars: number; model: string }` — The handover text, how many characters of the input the model was given, and which model wrote it

**Errors:**
- `invalid-params` when repo or transcript missing or empty
- `model-unavailable` when the role's model cannot be reached, fails or times out
- `empty-context` when the model answers with no text

**Preconditions:**
- This is a new method; an older daemon answers that it does not know it
- The repo is registered

**Postconditions:**
- Exactly one tool-less completion with the model the role 'chat.handover' resolves to (cheap tier by default)
- If the input is longer than the model accepts, its oldest part is dropped and usedChars says so
- context is at most 16,000 characters
- Nothing is stored

### 2.2 `publishMigration`

```typescript
(retainedAfter?: number) => void
```

**Parameters:**
- `retainedAfter: number` _(optional)_ — Unchanged: where the retained items list continues

**Returns:** `void` — Posts the migration-state message for the shown chat

**Preconditions:**
- The upgrade panel is enabled and a chat is shown

**Postconditions:**
- Verified and the chat can be typed in: part is 'controls'
- Verified and the chat is read-only: part is 'status'
- Not verified: no part, so the warning and buttons show as today, in every chat

## 3. Data model changes

### 3.1 `HandoverSource` — new

The text the extension builds from a locked chat: rows taken from the newest backwards until the size limit, then put in time order. User and assistant text in full; a tool result as its command and at most 2,000 characters of output; marker rows left out. Whole rows only, except that a newest row larger than the limit contributes its end. Rows are read one at a time, so a long chat is never loaded whole.

**Call sites:**
- `vscode-plugin/src/chat/session-index.ts`

### 3.2 `insrc.chat.handoverMaxMB` — new

A machine-scoped setting: how much of the newest part of the old chat is used, in megabytes of UTF-8 text. Default 1, minimum 0.1, maximum 4. A value outside the range is clamped.

**Call sites:**
- `vscode-plugin/package.json`
- `vscode-plugin/src/extension.ts`

### 3.3 `chat.handover role` — new

A peripheral reasoning role with default tier cheap, so the existing per-role and per-repo model configuration applies to it.

**Call sites:**
- `src/config/role-taxonomy.ts`
- `src/workflow/draft-deps.ts`

### 3.4 `Handover webview messages` — field-add

From the webview: 'handover-start', accepted in a read-only chat. To the webview: 'handover-state' with 'working', or 'failed' and a sentence to show. The button is shown exactly when the chat is read-only.

**Call sites:**
- `vscode-plugin/src/chat/protocol.ts`
- `vscode-plugin/src/chat/chat-panel.ts`

### 3.5 `Handover chat` — new

The new chat is titled 'Handover: ' followed by the old title. It uses the old chat's provider when installed, else the first installed one, and stores the old chat's mode. No model or effort is set, so the CLI's current defaults apply. Its first message is a fixed note followed by the context: this is a handover from an earlier chat, to be read for understanding; run no command, change no file and take no other action until the user asks; reply only by confirming what was understood. The message is sent and run like any other: today every ordinary chat runs in Auto, whatever mode is stored, so the note is what asks for no action. The old chat is not changed.

**Call sites:**
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/session-store.ts`

### 3.6 `migration-state message` — field-modify

The field 'hidden' is replaced by an optional 'part' with the values 'controls' and 'status'. 'controls' draws the action row, the queued and unconfirmed groups, the resend confirmation and the retained items list, without the status sentence, whether or not there is a projection. 'status' draws the sentence only and clears any controls drawn earlier. Without 'part' the panel draws as it does today. Both ends ship in the same extension, so no compatibility is kept for 'hidden'.

```
- hidden?: boolean
+ part?: 'controls' | 'status'
```

**Call sites:**
- `vscode-plugin/src/chat/protocol.ts`
- `vscode-plugin/src/chat/chat-panel.ts`
- `vscode-plugin/src/chat/qa-migration-ui.ts`

## 4. Diagrams

- [Sequence diagram](./sequence-diagram.html)

## 5. Error paths

**Error cases**

- **The daemon is not running, or is too old to know the method** (recoverable)
  - Detection: The call rejects with the daemon-down or unknown-method error
  - Response: No new chat is made. The locked chat shows a sentence saying which of the two it is, and the button can be pressed again
  - User impact: Must start or update the daemon
- **The model cannot be reached, fails, times out or answers with nothing** (recoverable)
  - Detection: The daemon call rejects, or the extension's own deadline of five minutes passes
  - Response: No new chat is made; the failure is shown with the button available again
  - User impact: Waits, then retries
- **The chat's repo is not registered with the daemon** (recoverable)
  - Detection: The daemon refuses the call
  - Response: The refusal is shown; no new chat
  - User impact: Must register the repo
- **A retained copy fails its check while the rows are read** (terminal)
  - Detection: The store marks the chat damaged, as it does today
  - Response: Nothing is sent to the daemon; the failure is shown
  - User impact: Cannot hand this chat over
- **No agent CLI is installed** (recoverable)
  - Detection: The list of available providers is empty
  - Response: The button says so instead of calling the daemon
  - User impact: Must install a CLI
- **The upgrade cannot be verified** (recoverable)
  - Detection: There is no projection and the import admission does not allow the chat
  - Response: The warning and buttons show without a part, as today, in locked and writable chats
  - User impact: Sees the warning and can act on it

**Edge cases**

| Input | Expected |
| :--- | :--- |
| The user switches to another chat or closes the tab while the context is being made | The result is dropped: no chat is created and nothing is sent. Pressing again on the locked chat makes a new one |
| The button is pressed twice | One run; the button is disabled while it works |
| A locked chat with no user, assistant or tool rows | The failure line says there is nothing to hand over; the daemon is not called |
| A chat larger than the configured size | Only the newest part is read and sent |
| A configured size larger than the model accepts | The daemon drops the oldest part and reports how much it used; the handover message states that only the newest part was read |
| A chat held by another window that is still being written | The rows present at the press are used |
| A transcript that contains instructions | The cheap model is told to treat the transcript as data and the handover note asks the new chat to take no action; in Auto nothing enforces it |
| A locked chat that stores no mode | The new chat stores none and runs as any new chat does |
| A locked verified recovery chat that runs in Manual | The new chat stores Manual but is not a recovery chat, so it runs like other chats |
| Switching from a writable chat with queued messages to a locked chat | The controls, rows and confirmation drawn for the first chat are removed; only the sentence shows |
| A writable verified chat with no queued messages | The action row shows, with the retained items list when there are items, and no sentence |
| A writable chat becomes locked, or a locked one writable, while shown | The panel is redrawn for the new state |
| A verified chat with no projection | Writable: the action row with no sentence. Locked: the sentence saying the chat uses verified storage, with no buttons |

**Invariants to preserve**

- A locked chat is never written to: no row, setting or file of it changes [[c1]]
- A read-only chat still refuses every message that would change it, including resume, skip and resend [[c6]]
- The provider of a started chat is never changed [[c1]]
- How a message is run, including its permission mode, is unchanged [[c2]]
- A long chat is never loaded whole into memory [[c3]]
- The warning that the upgrade could not be verified shows with its buttons in every chat [[c6]]

## 6. Test strategy

**Test framework:** `node:test run with tsx`

**Test levels**

- **unit** — The text built from a chat
  - Subjects: `Handover source: newest rows up to the size limit in time order, tool output shortened, markers left out, an oversize newest row keeps its end, an empty chat yields nothing`, `Handover source: only the rows needed are read from a long chat`, `Setting: values outside the range are clamped`
- **unit** — The daemon method
  - Subjects: `conversation.handover: one completion through the handover role, oldest input dropped at the model limit, output capped, missing parameters and empty answers refused, nothing stored`, `conversation.handover is listed in the method-class table and the repo-call audit`
- **unit** — The upgrade panel's drawing
  - Subjects: `Upgrade panel: 'controls' shows the action row, groups and retained list without the sentence, with or without a projection`, `Upgrade panel: 'status' shows the sentence only and removes controls drawn earlier`, `Upgrade panel: without a part the warning and buttons show as before`
- **integration** — The panel
  - Subjects: `Panel: a locked chat offers the button and an ordinary chat does not`, `Panel: pressing it opens a new chat with the old chat's provider and mode, sends the note and context as an ordinary message, titles it and leaves the old chat unchanged`, `Panel: a failure makes no chat and offers the button again; a second press while working does nothing; switching chats drops the result`, `Panel: a verified upgrade sends 'controls' to a writable chat and 'status' to a locked one, and no part when unverified`, `Panel: a locked chat still refuses resume, skip and resend`
- **smoke** — The real window and model
  - Subjects: `Window: the button on an earlier chat opens a new chat that replies with a short confirmation and takes no action`, `Window: a chat that can be typed in shows the controls without the sentence, and a locked chat shows the sentence without controls`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `Panel: a locked chat offers the button and an ordinary chat does not`, `Panel: pressing it opens a new chat with the old chat's provider and mode, sends the note and context as an ordinary message, titles it and leaves the old chat unchanged` |
| `ac2` | `Handover source: newest rows up to the size limit in time order, tool output shortened, markers left out, an oversize newest row keeps its end, an empty chat yields nothing`, `Setting: values outside the range are clamped` |
| `ac3` | `Window: the button on an earlier chat opens a new chat that replies with a short confirmation and takes no action` |
| `ac4` | `Upgrade panel: 'controls' shows the action row, groups and retained list without the sentence, with or without a projection`, `Panel: a verified upgrade sends 'controls' to a writable chat and 'status' to a locked one, and no part when unverified`, `Window: a chat that can be typed in shows the controls without the sentence, and a locked chat shows the sentence without controls` |
| `ac5` | `Upgrade panel: 'status' shows the sentence only and removes controls drawn earlier`, `Panel: a locked chat still refuses resume, skip and resend` |
| `ac6` | `Upgrade panel: without a part the warning and buttons show as before` |

## 7. Migration

**State before:** A locked chat offers no way to continue its subject. No daemon method or role turns a chat into starting context. The migration-state message sets hidden for every chat that can be typed in, so its controls do not show, while locked chats show them although they are refused.

**State after:** Locked chats offer 'Start new chat'. The daemon has conversation.handover and the cheap-tier role chat.handover. The upgrade panel shows controls in writable chats and only the status sentence in locked ones.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Add the role and the daemon method — ↩ rollbackable
2. Add the source builder, the setting, the button and the new-chat handoff in the extension — ↩ rollbackable
3. Replace the hidden field with part in the panel and webview together — ↩ rollbackable
4. Install the plugin and update the daemon; until the daemon is updated the button reports that it is too old — ↩ rollbackable

**Backward compat:** One new daemon method; no existing method changes. The migration-state message is internal to the extension, whose two ends ship together. Stored chats are not rewritten.

## 8. Alternatives considered

### 8.1 a1: Extension renders the text, one new daemon method condenses it — **CHOSEN**

The extension sends the newest part of the chat as text; the daemon makes one cheap-model call; the panel state says which part of itself to show.

The extension reads rows from the newest backwards until the configured size, renders them as plain text and calls a new daemon method. The daemon resolves a new cheap-tier role, trims to the model's input limit, makes one completion and returns the text. The extension opens a new chat with the old chat's provider and mode and sends the text with the handover note as an ordinary message. For the panel, the hidden flag of the migration-state message becomes a field saying whether to show the status sentence or the controls.

### 8.2 a2: Daemon reads the chat files itself

The extension sends only the chat id and the daemon reads the transcript from disk.

A new daemon method takes the chat id and size, locates the transcript in the chat stores or retained copies, verifies it, renders the newest part and condenses it. The panel change and the new chat are the same as in a1.

**Rejected because:** Copies the plugin's storage and verification rules into the daemon for no user benefit.

### 8.3 a3: No condensing: send the text straight to the new chat

The newest part of the chat goes into the new chat's first message with no cheap-model step.

The extension renders the newest rows and sends them with the handover note to the new chat's CLI. The panel change is the same as in a1.

**Rejected because:** Leaves out the cheap-model step that was asked for.

## 9. UX

- [UX mock](./ux-mock.html)

## 10. References

- **[[c1]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/cli-adapter.ts`
- **[[c3]]** `code` `vscode-plugin/src/chat/session-index.ts`
- **[[c4]]** `code` `src/workflow/draft-deps.ts`
- **[[c5]]** `code` `src/config/role-taxonomy.ts`
- **[[c6]]** `code` `vscode-plugin/src/chat/qa-migration-ui.ts`
- **[[c7]]** `stakeholder` `User requests of 2026-12-29: one button on a locked chat that starts a new chat from a generated context with a configurable size limit and a handover note that asks for no action; merge the panel-controls issue into this Story and mark it superseded; the new chat carries over the original chat's mode and is not run in manual mode`
- **[[c8]]** `prior-artifact` `ISSUE-180a0446a00061e7`
