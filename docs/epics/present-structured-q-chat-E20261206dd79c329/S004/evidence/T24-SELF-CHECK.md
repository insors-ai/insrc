# S004 T24 — native v2 reference latency

Epic impact: S001 exact request/draft/response limits and validation remain authoritative; S002 native widget, owned projections, dirty overlays and trusted browser timing remain authoritative; S003 native file publication/fsync, physical-prefix guards, restoration and immutable history remain authoritative. T24 reuses those paths with S004 v2 recovery audit and protected schema4 queue/control work. Historical S002/S003 evidence remains untouched and is not inherited as current qualification.

## Current result

Owned serial coordinator **d6ec39df-8632-47a8-a356-f956bdb2650e** passed **32/32 cases across nine files**, zero failure/missing/skip/cancel/todo. Both named T24 browser cases passed. Shared schema/state/recovery/validation and native routing/state/store/recovery regressions passed in the same run. Strict no-emit checks of the new carrier and transitive helpers passed during development; the canonical coordinator built the backend. Registered validation independently checks and reruns the named integration cases.

`T24/manifest.json` binds **205 current source digests**, raw samples, exact head sizes/hashes, runtime/machine/filesystem/browser metadata, TAP/results, two successful PID1 reaper reports and confirmed outer cleanup. Source fingerprints match before/after each scenario and the collected checkout. Chrome and native fixture helpers close naturally.

| p95 measurement | Observed | Limit |
| --- | ---: | ---: |
| Trusted input to second real animation frame | 29.70 ms | 100 ms |
| Trusted tab click to second real animation frame | 36.40 ms | 150 ms |
| Actual file mutation start to received acknowledgement | 362.11 ms | 500 ms |
| Complete host action arrival to received acknowledgement | 395.58 ms | 500 ms |
| Input during held native mutation | 29.00 ms | 100 ms |
| Input during uncertain publication | 28.90 ms | 100 ms |

After 10 edit/two tab warmups, the healthy case records **100 trusted edits, 40 trusted tab changes, 140 actual mutations and 140 matched acknowledgements**. Nearest-rank p95 is used; no measured samples are excluded. Actual data has32 questions/32 options per choice, exact256KiB request and historic response, a draft growing262034→262144 bytes,100 historic terminal groups and100 v2 recovery events. Physical head size is **1428733→1428844 bytes**. Schema4 and v2/minimumReader2 are checked from actual storage.

**10200 disk samples and1600 actual SQL operation samples** are retained for the healthy measurement. File atomic replacement, file/directory synchronization, production Git/root guards and protected queue/control reads are included. Twenty real Check recovery status gestures run among measured edits; no synthetic fast queue or in-memory acknowledgement replaces them. Raw timestamps connect host arrival, file mutation and browser receipt by editId. Metadata separates dataset/browser setup from warmup and measured work.

The delayed case holds the real mutation for **2650.14 ms**, measured from that operation's start to release, crossing both UI notification clocks. No premature acknowledgement or false Saved status is accepted. The supported explicit Retry saving route is available after settlement; all edited text reaches the native file. The separate actual post-rename directory-sync failure remains uncertain and unacknowledged; typing continues and an actual host recovery-copy callback retains all dirty text. Status/control work uses the protected queue throughout. Deliberate waits/faults remain separate from the healthy500ms budget.

## Critical findings and final fix

The original healthy v2 run missed the host acknowledgement budget at543.58ms while paint met its limits. Recorded disk/SQL work was small relative to the delay. Read-only CPU profiling of the retained reference head identified repeated canonical validation and TextEncoder allocations;40 full inspections took4316.76ms, with encoding/canonicalization dominating samples.

The retained production change is small: **ASCII strings use their mathematically identical UTF-8 byte length without allocating an encoded array**. Every non-ASCII string still uses the existing standard TextEncoder. No schema/limit, validation pass, ownership check, lock, physical-prefix check or publication barrier is removed or deferred. A new public-boundary regression compares exact and one-byte-short JSON budgets with standard encoding for ASCII, control/escape text, DEL, two-/three-/four-byte Unicode, long strings and invalid lone surrogates. Existing adversarial shared suites pass. The final acknowledgement p95 is395.58ms with unchanged budgets.

An intermediate private inspection-binding reuse experiment did not meet the budget and was removed. There is **no new production validation/authority cache**. A new routing regression independently proves fresh head bytes, defensive returned objects, ownership loss, duplicate-key refusal, malformed committed-row detection and missing-head refusal. Test fixture getters/host-port annotations were corrected so these transitive helpers can be strictly checked.

The native reference fixture extends existing owned producer/queue/file helpers. Historical groups/audit entries are synthetic reference data seeded through v2 file mutations with explicit fixture authorizations; they are not100 actual user approvals or provider sessions. Current producer setup uses an actual owned child and protected queue. A shared maximum-component data helper was extracted from the existing S003 carrier; the full affected predecessor browser/performance rerun remains required at T26.

## Diagnostic history and limits

Diagnostic **fdc7cbba** used the wrong status-button title and failed to close Chrome after a post-mount assertion. The known coordinator was deliberately interrupted; its outer cleanup confirms all retained actors ended. The selector and setup cleanup were fixed, and the fixture close is idempotent. No timing qualification is claimed for that run. Its retained root is evidence, not a live owner.

Diagnostic **17c7cd25** exposed the genuine latency miss and a test expectation that indexed answers by array position. Mutations may reorder answers; selecting by question id shows that edits were saved. **7e260c13** retains the insufficient binding-cache experiment and the same diagnostic mistake. A guard-test draft used a syntactically valid opaque row as corruption; it now tests the established malformed committed-prefix contract. Failed evidence and confirmed cleanup remain under the diagnostic paths in the manifest. Earlier successful source versions remain historical; only the manifest's current run qualifies this task.

Scope is the recorded local ext4/Chrome reference machine. There is no universal-hardware, installed-VSCode-GUI, physical-power-loss or native-provider-latency claim. No production authoring activation, push, installation or daemon restart occurred. No relationship or layout contract changed, so no new visual definition is required. T25 readiness and T26 full frozen-source affected/native/build/companion qualification remain outstanding; final human BUILD approval remains required.
