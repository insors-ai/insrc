<!-- insrc:artifact ISSUE-180a0446a00061e7 -->

# The upgrade panel's controls are missing from chats that can be typed in

## Reproduction

After the chat-storage upgrade, in the build that contains the fix for ISSUE-7052dfdcd4fbe0c8 (commit 07001d1aa), open a chat that can be typed in, then open a locked (read-only) chat of the verified upgrade.

Expected: the chat that can be typed in has the upgrade controls above the message box: the action buttons, any queued or unconfirmed messages with their own buttons and the resend confirmation, and the 'Retained source items (read-only)' list. The locked chat shows only the status sentence.

Observed: the chat that can be typed in has no panel at all. The locked chat shows the status sentence together with every control, although it refuses the actions that resume, skip or resend a message.

## Root cause

The fix for ISSUE-7052dfdcd4fbe0c8 treated the status sentence and the controls under it as one thing. The function that sends the panel its state, `publishMigration` in `vscode-plugin/src/chat/chat-panel.ts`, sends 'hidden' to every verified chat that can be typed in, and the drawing code in `vscode-plugin/src/chat/qa-migration-ui.ts` then hides the whole section. The request behind that fix was about the sentence. The controls had been added for chats that can be typed in, beside the queued messages, and the panel's message handling refuses the resume, skip and resend actions from a locked chat. The earlier issue's fix intent recorded the loss of the controls as a consequence to accept, and the fix was built to it.

## Fix intent

This replaces the part of ISSUE-7052dfdcd4fbe0c8's fix intent that concerns the controls; the rest stands.

For a verified upgrade:
- A chat that can be typed in shows the controls as they were before that fix (action buttons, queued and unconfirmed message groups, resend confirmation and retained source items list), without the status sentence. This applies to every such chat, whether or not it holds queued messages.
- A locked chat shows the status sentence only, with no controls and no list.

The warning that the upgrade could not be verified is unchanged: it shows, with the buttons, in every chat.

A consequence to accept: a locked chat no longer offers 'Continue in an independent new chat', nor the copy and export of retained source items. The same list and a new-chat button are in any chat that can be typed in, and a new chat can also be started the usual way. No saved data changes.

The look of the controls is not changed here.

## Citations

- **[[c1]]** `code` `vscode-plugin/src/chat/chat-panel.ts`
- **[[c2]]** `code` `vscode-plugin/src/chat/qa-migration-ui.ts`
- **[[c3]]** `prior-artifact` `ISSUE-7052dfdcd4fbe0c8`
- **[[c4]]** `prior-artifact` `PLAN-04c4bdff636fc8b9-s1`
