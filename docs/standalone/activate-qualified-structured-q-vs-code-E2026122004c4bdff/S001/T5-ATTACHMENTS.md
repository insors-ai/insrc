# T5 historical attachment custody

Implements PLAN-04c4bdff636fc8b9-s1/t5. Production authoring/routing remains disabled. T9 will compose native generation readers into the host; no webview path resolver, migration publication or mutable-row rewrite is introduced here.

The scoped analyzer identified `createAttachmentStore`/`AttachmentFs` as a partial reuse match: they copy ordinary assets but do not supply historical exact-reference/hash aliases. Existing transfer custody and T4 descriptor-pinned copy/verified-range helpers were inspected and reused. No new dependency was added.

| Relationship | Contract |
| --- | --- |
| Native staged generation → alias catalog | Process-local catalog tokens bind one native generation and immutable catalog hash/count. A JSON/structural copy grants no authority. Durable receipt binds migration, import ledger, count and catalog hash. |
| Exact historical reference → alias | Closed reference fields retain original id/name/kind/size/path. One exact reference maps to one verified source content hash; conflicting replacement/update/deletion is refused. Different native generations do not share token authority. |
| Alias → destination blob | Derived generation-owned `.historical/<referenceHash>/<contentHash>` custody; no caller-selected destination or path fallback. Source bytes/size, independent ownership, no-symlink traversal and fsync are checked. Existing copies must verify fully before idempotent reuse. |
| Immutable heads/transcripts → source reference | Original historical bytes, logical IDs, decision/request hashes and attachment paths remain unchanged. Native reads resolve only an exact catalog match; missing/tampered destination data fails rather than reading an old source path. |
| Original/unknown alternative → retained item | Raw source copies remain in T4 custody. Valid managed references in supported/unknown JSON/NDJSON and every retained queue snapshot (including foreign queue-only references) are discovered without repairing records. Torn/unparseable alternatives remain read-only recovery and do not become fabricated aliases or publication completeness. |

Alias reads return bounded bytes only after complete same-descriptor hash/size/ownership verification, including range reads. The ordinary attachment sweeper skips the reserved immutable directory; regular mutable per-session attachment cleanup otherwise retains its prior behavior. Alias preparation never deletes originals or alternatives, starts providers, restores old permissions or clears migration holds. Tokens are private preparation/read authority, not restart rehydration or publication authority; later tasks independently verify durable generation evidence before activation.

Two native namespace cases pass locally, covering actual schema4 generation staging, exact supported Q&A/ordinary head/row bytes, native foreign queue-only references, idempotent preparation, fixture source/snapshot/queue removal followed by successful reads, immutable-sweeper retention, genuine other-generation mismatch, token forgery, traversal, wrong hash/range, catalog UPDATE/REPLACE refusal, destination tampering/missing files and symlinks. T3 snapshot, T4 stage and ordinary attachment-store regressions are checked during development. Extension no-emit TypeScript check passes. No real source chat or asset was migrated or removed.
