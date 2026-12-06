<!-- insrc:artifact SPEC-9925f4f08d08cb29 -->

# Spec: Provide structured, navigable Q&A widgets in insrc chat so agents can present questions and collect explicit user responses rather than relying on prose-only chat.

**Category:** requirements

## Intent

Provide structured, navigable Q&A widgets in insrc chat so agents can present questions and collect explicit user responses rather than relying on prose-only chat.

Supported question forms are single yes/no with feedback, radio-button single selection, checkbox multiple selection, standalone freeform questions, and multiple questions navigable in tabs. Agents author requests through a typed JSON schema with clearly defined properties. Per question, the agent chooses the selection type, required or optional status, and whether feedback accompanies a selection or serves as an alternative answer.

Users may navigate and revise draft answers before explicitly clicking Submit. Submit sends the entire question group together as one response; the agent then continues using those responses. Submitted answers remain fixed. Users correct them through new chat messages.

The UX includes explicit Reject/Cancel actions that notify the agent without implying answers or approval. Pending questions and draft answers automatically persist and restore as ordinary chat-widget state, without automatic submission.

Users can send ordinary chat messages while Q&A is pending, but those messages queue. Sending a message does not cancel the Q&A or discard drafts. Agent interactions must not overlap. After Submit, Reject, or Cancel resolves the pending Q&A, queued messages are processed serially.

## Scope boundary

This artifact records the completed requirements brainstorm and the user's settled interaction choices. It covers question types, agent configuration through a typed JSON schema, tab navigation, group submission, requiredness, feedback, correction, rejection/cancellation, automatic draft restoration, and queueing ordinary chat without overlapping agent interactions. Layout mocks and technical integration are resolved during subsequent design. The user's go-ahead authorizes consolidation of this specification; artifact approval and implementation remain separate governed steps.

## Non-goals

- Implementation at this stage.
- Artifact approval implied by the user's 'go ahead'.
- Additional product elicitation questions.
- Layout mocks or technical integration decisions during spec consolidation.
- Automatic submission of restored drafts.
- Editing submitted answers in place.
- Overlapping agent interactions while Q&A is pending.
- Treating ordinary chat messages as form cancellation.
- Treating Reject/Cancel as answers or approval.

## Citations

- **[[c1]]** `step-output` `s1` — "Agents request widgets through a typed JSON schema with clearly defined properties and choose selection type, required/optional status, and whether feedback accompanies selection or serves as an alter"
- **[[c2]]** `step-output` `s1` — "Ordinary chat remains sendable but queues while Q&A is pending; messages do not cancel the form, agent interactions cannot overlap, and queued messages process serially after Submit, Reject, or Cancel"
