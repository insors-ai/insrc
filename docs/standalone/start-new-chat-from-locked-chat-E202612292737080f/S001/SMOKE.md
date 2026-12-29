# Smoke record — Story s1 (start a new chat from a locked chat)

Recorded 2026-12-29 by the builder. The window checks were made by the user in their own VS Code
window (installed extension 0.5.24). The builder did not watch the window.

## Reported by the user, in the chat

- After the first build of the button, with the daemon at `61183ca2b`: "transfers seem to be working
  all 3 CLIs. the one issue i noticed is that even the provider is being set correctly, the
  model/effort are showing as default, not the actual values from the previous chat". The design was
  revised (approved) and the change built as `5c67f9c65`.
- After the plugin with `5c67f9c65` was installed and the user was asked to reload the window and
  make five checks, the first being that a new chat started from a locked chat with a chosen model
  shows the same model and effort, the user answered: "works now".
- Asked which of the other checks they had seen pass, leaving out any they had not tried, the user
  ticked all four:
  - the new chat replied with a short confirmation and did nothing else;
  - a chat that can be typed in shows the upgrade controls without the status sentence;
  - a locked chat shows the status sentence without those controls;
  - sending a message in a locked chat is refused.
