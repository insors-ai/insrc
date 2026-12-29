<!-- insrc:artifact PLAN-2737080fb55fb7d5-s1 -->

# Plan: STORY-2737080fb55fb7d5-s1

## Summary

**Epic:** `start-new-chat-from-locked-chat`
**LLD run:** `wf-1798545938710-c48653`
**LLD effective hash:** `fc1155b6130a...`

The daemon condenses a chat with the cheap model, the plugin offers the button on a locked chat and hands over to a new one, and the upgrade panel is put right. All four tasks are built; this revision adds the model list check at the press to t3 and a whole-number size limit to t2.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Add the chat.handover role and the conversation.handover daemon method | M | approved r1 | — | unit: conversation.handover: one completion through the handover role, oldest input dropped at the model limit, output capped, missing parameters and empty answers refused, nothing stored; unit: conversation.handover is listed in the method-class table and the repo-call audit | [[c1]] |
| 2 | **`t2`** Build the handover source from a locked chat, with the size setting | S | approved r1 | — | unit: Handover source: newest rows up to the size limit in time order, tool output shortened, markers left out, an oversize newest row keeps its end, an empty chat yields nothing; unit: Handover source: only the rows needed are read from a long chat; unit: Setting: values outside the range are clamped | [[c1]] |
| 3 | **`t3`** Offer Start new chat in a locked chat and hand over to a new one | M | draft r2 | `t1`, `t2` | integration: Panel: a locked chat offers the button and an ordinary chat does not; integration: Panel: pressing it opens a new chat with the old chat's provider and mode, sends the note and context as an ordinary message, titles it and leaves the old chat unchanged; integration: Panel: the new chat takes the old chat's model and effort, and neither with another CLI, when the chat stores none, or for a model the CLI no longer lists; integration: Panel: a press while the model list is not loaded makes no chat and no model call when the new chat would take a saved model or effort, and goes ahead when it would not; integration: Panel: a handover through the session-lease queue runs the message once and saves the new chat; integration: Panel: a chat that becomes writable while the context is being made gets no new chat; integration: Panel: a failure makes no chat and offers the button again; a second press while working does nothing; switching chats drops the result; smoke: Window: the button on an earlier chat opens a new chat that replies with a short confirmation and takes no action | [[c1]] |
| 4 | **`t4`** Show the upgrade panel's controls in writable chats and only its sentence in locked ones | S | draft r2 | — | unit: Upgrade panel: 'controls' shows the action row, groups and retained list without the sentence, with or without a projection; unit: Upgrade panel: 'status' shows the sentence only and removes controls drawn earlier; unit: Upgrade panel: without a part the warning and buttons show as before; integration: Panel: a verified upgrade sends 'controls' to a writable chat and 'status' to a locked one, and no part when unverified; integration: Panel: a locked chat still refuses resume, skip and resend; smoke: Window: a chat that can be typed in shows the controls without the sentence, and a locked chat shows the sentence without controls | [[c1]] |

### 1.1 TASK-2737080fb55fb7d5-s1-t1 — Add the chat.handover role and the conversation.handover daemon method

Add the cheap-tier peripheral role to the role taxonomy and refresh the plugin manifest's per-role setting. Add conversation.handover: check the parameters and that the repo is registered, resolve the role for the repo, trim the oldest input to the model's limit, make one tool-less completion with the transcript marked as data, cap the answer and store nothing. List the method in the method-class table and the repo-call audit.

**Acceptance checks:**
- The method returns context, usedChars and model from one completion of the handover role
- Missing repo or transcript, an unregistered repo, a model failure and an empty answer each return an error
- Input over the model's limit loses its oldest part and usedChars says how much was used; context is at most 16,000 characters
- The role, method-class and repo-call tests pass and the manifest check is clean
- Nothing is written to any store

### 1.2 TASK-2737080fb55fb7d5-s1-t2 — Build the handover source from a locked chat, with the size setting

Add a module in the extension that reads rows from the newest backwards until the size limit and renders them in time order. Declare insrc.chat.handoverMaxMB (machine scope, default 1, 0.1 to 4, clamped) and pass it to the chat panel from extension.ts. Built; what remains is making the byte limit a whole number.

**Acceptance checks:**
- User and assistant text in full, a tool result as its command and at most 2,000 characters of output, marker rows left out, in time order
- A newest row over the limit contributes its end; a chat with no such rows yields nothing
- With a size that is a fraction of a byte, the text never exceeds the limit and never starts part way through a character
- Only the rows needed are read
- A configured value outside the range is clamped

### 1.3 TASK-2737080fb55fb7d5-s1-t3 — Offer Start new chat in a locked chat and hand over to a new one

Add the handover-start and handover-state messages, the button and its working and failed lines in a locked chat, and the handoff: build the source, call the daemon with a five-minute deadline, then open a new chat with the old chat's provider (or the first installed one) and mode, with the old chat's model and effort when the provider is the same, title it, and send the handover note and context as an ordinary message. Accept handover-start in a read-only chat and nothing else new. Built; what remains is the model list check at the press and its tests.

**Acceptance checks:**
- The button shows exactly when the chat is read-only
- The new chat has the old provider and mode, the title 'Handover: <old title>' and a first message of the note and context, stating when only the newest part was read
- With the old provider the new chat has the old chat's model and effort; with another provider, or when the old chat stores none, it has neither
- A model the CLI no longer lists is dropped with its effort, and an effort the model does not offer is dropped, before the message is sent
- While the model list is not loaded, a press on a chat whose saved model or effort the new chat would take reads nothing, calls no model, makes no chat and says the list has not loaded; a press on any other chat goes ahead
- Through the session-lease queue the handover message runs once and the new chat is saved
- The old chat is unchanged
- A failure makes no chat and offers the button again; a second press while working does nothing; switching chats, closing the tab or the chat becoming writable drops the result
- A refused queue message or a failed save leaves no new chat
- A daemon that is down or too old, an unregistered repo, a model failure or deadline, a damaged retained copy, no installed CLI and a chat with nothing to hand over each show their own sentence

### 1.4 TASK-2737080fb55fb7d5-s1-t4 — Show the upgrade panel's controls in writable chats and only its sentence in locked ones

Replace the migration-state message's hidden field with an optional part ('controls' or 'status') in the protocol, the panel's publishMigration and the webview drawing.

**Acceptance checks:**
- A verified writable chat shows no status sentence: with a projection it shows the action row, groups and retained list, and without one the action row only, as there is nothing to list
- A verified locked chat shows the sentence only and controls drawn earlier are removed
- An unverified upgrade shows its warning and buttons as before in every chat
- A locked chat still refuses resume, skip and resend

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Handover source: newest rows up to the size limit in time order, tool output shortened, markers left out, an oversize newest row keeps its end, an empty chat yields nothing | `t2` |
| Handover source: only the rows needed are read from a long chat | `t2` |
| Setting: values outside the range are clamped | `t2` |
| conversation.handover: one completion through the handover role, oldest input dropped at the model limit, output capped, missing parameters and empty answers refused, nothing stored | `t1` |
| conversation.handover is listed in the method-class table and the repo-call audit | `t1` |
| Upgrade panel: 'controls' shows the action row, groups and retained list without the sentence, with or without a projection | `t4` |
| Upgrade panel: 'status' shows the sentence only and removes controls drawn earlier | `t4` |
| Upgrade panel: without a part the warning and buttons show as before | `t4` |
| Panel: a locked chat offers the button and an ordinary chat does not | `t3` |
| Panel: pressing it opens a new chat with the old chat's provider and mode, sends the note and context as an ordinary message, titles it and leaves the old chat unchanged | `t3` |
| Panel: the new chat takes the old chat's model and effort, and neither with another CLI, when the chat stores none, or for a model the CLI no longer lists | `t3` |
| Panel: a press while the model list is not loaded makes no chat and no model call when the new chat would take a saved model or effort, and goes ahead when it would not | `t3` |
| Panel: a handover through the session-lease queue runs the message once and saves the new chat | `t3` |
| Panel: a chat that becomes writable while the context is being made gets no new chat | `t3` |
| Panel: a failure makes no chat and offers the button again; a second press while working does nothing; switching chats drops the result | `t3` |
| Panel: a verified upgrade sends 'controls' to a writable chat and 'status' to a locked one, and no part when unverified | `t4` |
| Panel: a locked chat still refuses resume, skip and resend | `t4` |
| Window: the button on an earlier chat opens a new chat that replies with a short confirmation and takes no action | `t3` |
| Window: a chat that can be typed in shows the controls without the sentence, and a locked chat shows the sentence without controls | `t4` |

## 3. References

- **[[c1]]** `prior-artifact` `LLD s1 approved handoff: contract, data model, error and edge cases, test strategy and migration`
