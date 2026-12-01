# S004 Task3 projection evidence

Epic impact: S001(s1) native source/proof/history untouched; S002(s2) saved-only index untouched; S003(s3) Find semantics unchanged and overridden timing failures retained.

Four configured-codec tests pass: exact ranges/counts including empty entries; mapped body edits and selection-only no-op; cancellation/disposal/separate panes; complete 1MiB dense scan with timer progress. Backend and extension noEmit typechecks exit0. Owned run: 81425b50-40eb-43c3-9f8f-28764f1b925b.

Projection uses the existing Find MessageChannel scheduling pattern and public PM lifecycle, with 100ms typing-gap scheduling, synchronous invalidation and a 2ms yield threshold reserving half the 4ms budget. No source serialization, persistence or history mutation. Collapse/actions are later tasks; this is not native timing qualification.
