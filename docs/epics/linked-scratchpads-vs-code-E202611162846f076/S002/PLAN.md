<!-- insrc:artifact PLAN-2846f076fd5f785f-s2 -->

# Plan: STORY-2846f076fd5f785f-s2

## Summary

**Epic:** `linked-scratchpads-vs-code`
**LLD run:** `wf-1795966054724-kg2aon`
**LLD effective hash:** `6a3ff5cbf2ff...`

Retain the existing15-task S002 plan and implemented saved-note list/search contracts. Extend unfinished t14 with approved narrow native validation/cache and open-readiness maintenance, then requalify S001 safety and full-corpus timing on both supported VSCode versions before t15 packaging and human BUILD approval. Keep all original budgets and failed evidence; no relaxed safety checks or source limits. Additive cross-story maintenance retains the original 15 tasks and 34 named tests. CS1 remains in t10; new t16 consumes the existing 1 MiB note limit at New publication with two additional named tests, keeping native ownership and admitted source bytes unchanged. The code is tested, but the initial t10 validation refused combined scope; this PLAN revision needs human approval before task admission and split validation. Existing acceptance, including native/performance obligations, is not weakened.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Stories covered:** `s1`

S001 is completed and owns Milkdown, native TextDocument lifecycle, exact URI safety, recovery, click-only Send, sc1 and the 1 MiB UTF-8 supported source bound. S002 consumes these unchanged. CS1 isolates best-effort menu readiness from source reconciliation without removing lifetime guards. CS2 consumes the existing note bound at New's publication boundary, preserving exact admitted bytes and refusing over-bound source before filesystem operations; it does not modify native document/recovery/Send protocols. Original 15 tasks, evidence and acceptance remain intact; the additional maintenance task separately owns this guard. No new source model or shared relationship change.

**Sources:**
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/LLD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/TESTS.md
- docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Define closed protocol1DTOs and preserve sc1 identity | S | approved r1 | — | unit: Protocol1 closed DTO validation rejects malformed scope ids limits epochs counts and encoded bounds; integration: Shared sc1 type and plugin re-export preserve existing home/basename identity without backend plugin imports | [[c1]] [[c2]] |
| 2 | **`t2`** Share guarded saved-note reads without weakening ScratchStore | M | approved r1 | `t1` | unit: Guarded saved-note reader refuses unsafe paths types symlinks invalid UTF8 oversize and changed identities; integration: Shared reader extraction preserves existing ScratchStore guards injection seams and unchanged source bytes | [[c1]] [[c3]] [[c8]] |
| 3 | **`t3`** Implement full semantic projection and bounded card presentation | M | approved r1 | `t1`, `t2` | unit: Semantic projection preserves full title/body and deterministic H1 preview Unicode and EOL rules; unit: Card presentation applies128character title and16KiBsafe preview prefix with exact flags without changing full-text matches | [[c1]] [[c2]] [[c3]] |
| 4 | **`t4`** Persist private LMDB rows and atomic generations | M | approved r1 | `t1`, `t3` | integration: Private LMDB row and generation publication is atomic across restart crash and disk failure; integration: Derived schema recovery backup compaction and isolated store lifecycle leave source and unrelated tables intact | [[c2]] [[c4]] [[c9]] |
| 5 | **`t5`** Reconcile saved sources and watch for changes safely | M | approved r1 | `t2`, `t4` | unit: Watcher ingestion tokens coalesce changes and reject stale read resurrection; integration: Cold inventory missed events root replacement unreadable records and10second reconciliation converge with explicit health; integration: Serial ingestion normalization stays off main IPC thread and unchanged fingerprints skip body reads | [[c1]] [[c3]] [[c4]] |
| 6 | **`t6`** Implement complete literal scan and deterministic ranking | M | approved r1 | `t3`, `t4` | unit: Complete saved-corpus literal matching and title-first ranking precede10or20result cap; integration: Pinned generation counts unavailable states and full1MiBtail matches remain correct with closed reader cleanup | [[c1]] [[c3]] [[c5]] |
| 7 | **`t7`** Own query scheduling cancellation and worker lifecycle | M | approved r1 | `t1`, `t4`, `t6` | unit: Connection-owned query scheduler enforces2active32queued and one terminal outcome; integration: Cancel disconnect timeout worker crash and late reply races release readers and isolate other clients | [[c1]] [[c3]] [[c10]] |
| 8 | **`t8`** Expose versioned daemon list IPC and lifecycle integration | M | approved r1 | `t1`, `t5`, `t7` | integration: Real daemon socket protocol1capabilities query reconcile and same-connection cancel enforce closed contracts; integration: Daemon startup shutdown health and worker packaging preserve private index boundaries and no source-body logging | [[c1]] [[c4]] [[c10]] |
| 9 | **`t9`** Add capability-negotiating VSCode list adapter | M | approved r1 | `t1`, `t8` | unit: List client negotiates capability validates responses and rejects stale epoch request and panel lifetimes; integration: Old unavailable malformed and reconnected daemon paths remain visible without local-scan fallback | [[c1]] [[c6]] |
| 10 | **`t10`** Reconcile mutations before shared menu/list refresh | M | approved r1 | `t5`, `t9` | unit: Mutation reconciliation precedes current menu and browse refresh without stale delete resurrection; integration: Create save confirmed-delete cancellation and refresh-failure paths preserve native drafts source and query | [[c1]] [[c3]] [[c6]] [[c8]] |
| 11 | **`t11`** Switch recent chat menu to ten saved notes | S | approved r1 | `t9`, `t10` | unit: Recent menu has10saved entries with New Browse error and lifetime-safe refresh; integration: Menu preserves native open and six scratch intents plus click-only bounded Send | [[c1]] [[c6]] [[c7]] |
| 12 | **`t12`** Build persistent searchable twenty-card list UI | M | approved r1 | `t9`, `t10` | unit: List search debounce clear request races and refresh preserve query caret and focus; integration: Production browser cards cap20show128character titles3preview lines and safe keyboard delete/open; integration: Untrusted note query and error text remains inert under nonce CSP with distinct count and failure states | [[c1]] [[c3]] [[c5]] [[c6]] [[c7]] |
| 13 | **`t13`** Requalify production UI with real daemon and native editors | M | approved r1 | `t8`, `t10`, `t11`, `t12` | live: Real floor and current VSCode plus temporary daemon prove saved search menu native open and safe delete; live: Fresh S001 authoring lifecycle draft recovery lock Send and textbox shortcut regressions pass through S002 integration | [[c3]] [[c5]] [[c6]] [[c8]] |
| 14 | **`t14`** Maintain native validation readiness and qualify concurrent search typing | L | draft r2 | `t13` | unit: Document-scoped exact verified bases survive ordinary supersession while stale jobs candidates accepted handoffs and external changes stay fenced; integration: Exact initialized custom-pane readiness survives native placement while captured action and source recovery guards remain strict; smoke: Full-corpus query1000msp95 and last-keystroke-visible1500msp95 pass with raw cold warm superseded and failed samples retained; smoke: Concurrent search ingestion and20full-bound notes preserve S001typing and main-thread responsiveness budgets | [[c5]] [[c8]] [[c11]] [[c12]] [[c13]] |
| 15 | **`t15`** Verify packaging migration and complete S002 task accounting | M | draft r2 | `t13`, `t14` | integration: Production backend extension VSIX and additive compatibility packaging contain required DTOs and worker assets; smoke: Final task acceptance and native timing evidence audit matches current runtime corpus and tool hashes without skipped mandatory checks | [[c1]] [[c4]] [[c5]] [[c8]] [[c13]] |
| 16 | **`t16`** Enforce the existing note-size bound before New publication | S | — | `t2`, `t10` | unit: Creation enforces shared UTF-8 note bound including wrapper and explicit body before filesystem operations without truncation; integration: New refuses unsupported generated source without publication reconciliation or native open | [[c1]] [[c3]] [[c8]] [[c14]] |

### 2.1 TASK-2846f076fd5f785f-s2-t1 — Define closed protocol1DTOs and preserve sc1 identity

Add proposed src/shared/scratchpad-list.ts for exact capability/query/reconcile/cancel/result/error/card DTOs and validators; factor canonical sc1 type with compatible plugin re-export.

**Acceptance checks:**
- Strict closed validation covers method shapes, surface10/20, ids/scopes/query/refs/counts/status/generation/epoch and2MiBresponse cap; malformed data never becomes empty success.
- Keep HOME_SCRATCHPAD_SCOPE+validated basename semantics; no workspace inference, tags implementation, path input or backend import of plugin/vscode.

### 2.2 TASK-2846f076fd5f785f-s2-t2 — Share guarded saved-note reads without weakening ScratchStore

Factor existing no-follow saved-source identity/read rules into a shared injected boundary usable by daemon ingestion and existing extension ScratchStore; preserve native mutation ownership.

**Acceptance checks:**
- Fixed home root and immediate supported .md children; refuse root/file symlinks, traversal, directories, special files, invalid UTF8 and changed-during-read identity.
- Read at most1MiB+1byte;oversize explicit, absent root empty and permission failure distinct. Retain existing injected FS fake tests and byte-identical source; no opening/rewrite/enrollment side effects.

### 2.3 TASK-2846f076fd5f785f-s2-t3 — Implement full semantic projection and bounded card presentation

Add proposed src/scratchpads/projection.ts: deterministic saved title/body/preview normalization and separate card mapping.

**Acceptance checks:**
- Leading ATX/Setext H1 with BOM/blank/fence handling; exact filename fallback and physical first3body-lines semantics are deterministic and leave source untouched.
- Store complete title/full normalized body through1MiB;titleDisplay128Unicode codepoints including ellipsis;previewText16KiBsafe prefix with flags and3visible-line clamp; never search clipped presentation or8192-char excerpts.

### 2.4 TASK-2846f076fd5f785f-s2-t4 — Persist private LMDB rows and atomic generations

Add proposed src/scratchpads/store.ts and private named databases under existing GraphStore lifecycle; store schema/source fingerprint/health/epoch/generation and derived rows only.

**Acceptance checks:**
- Atomic row/meta publication and invalidation; startup schema/rebuild removes only private derived data. Disk-full/corrupt-cache failures do not advance freshness or alter original files/recovery/unrelated DBs.
- Integrate named-DB/schema/backup/compaction/reader/store-health lifecycle. Isolated tests use private HOME/stores; no repo registry rows, Entity/Lance/general search exposure or frontend DB access.

### 2.5 TASK-2846f076fd5f785f-s2-t5 — Reconcile saved sources and watch for changes safely

Add proposed src/scratchpads/reconcile.ts for watcher-before-crawl, serial coalesced per-id ingestion, explicit health and bounded refresh.

**Acceptance checks:**
- 100msevent debounce, latest mutation token and cancellation prevent stale read resurrection; authoritative initial inventory removes missing rows before ready.
- 10secondperiodic inventory/stat reconciliation plus expired-freshness query check; unchanged strong identities skip body reads. Root replacement/watch loss/error/oversize invalidates prior searchable content, reports degraded counts and retries.
- Reconcile optional inventory or1..20refs publishes awaited generation for same-window create/save/delete; no full-corpus body parse per render and no source mutation.
- Use asynchronous guarded I/O and existing daemon worker lifecycle for derived normalization; no synchronous full-corpus parsing/normalization on main IPC thread. Serial per-id ingestion stays bounded and daemon responds to unrelated IPC during large initial/changed corpus.

### 2.6 TASK-2846f076fd5f785f-s2-t6 — Implement complete literal scan and deterministic ranking

Add proposed src/scratchpads/query.ts scanning one pinned epoch/generation with top20and count accumulation, no whole-corpus resident copy.

**Acceptance checks:**
- NFKC/lowercase <=16literal terms all match title or body; all-title tier precedes body tier, then mtime desc/stableId asc. Empty query recency; scan all indexed notes before10/20cap.
- Counts and completeness reflect ready/degraded inventory accurately; results match omitted display suffixes and1MiBtail. Query exposes no semantic/regex/LLM/embedding work.
- Pinned reader/iterator closes on success/failure/cancel; bounded batches check cancellation. No mixed generations or silently dropped rows.

### 2.7 TASK-2846f076fd5f785f-s2-t7 — Own query scheduling cancellation and worker lifecycle

Add proposed src/scratchpads/query-service.ts/query-worker.ts, using existing daemon worker ownership/channel/health conventions.

**Acceptance checks:**
- Main thread owns trusted(connection,requestId), one active/one latest queued per client, twoexecutors/32queuedglobal and one terminal outcome. Excess returns Busy; duplicate/outside-owner cancel is refused or returnsfalse as specified.
- 5seconddeadline and cancellation checks; worker acknowledges and closes reader.500mscancel grace terminates/recreates only stuck read worker; disconnect/supersession/late result cannot deliver a cancelled success.
- Epoch/request/worker recreation are bounded, guards/locks declared before store access, all listeners/timers/workers/readers settle on daemon shutdown.

### 2.8 TASK-2846f076fd5f785f-s2-t8 — Expose versioned daemon list IPC and lifecycle integration

Register proposed scratchpad.list.capabilities/query/reconcile/cancel handlers with trusted IPC request context and daemon startup/disposal/worker classification.

**Acceptance checks:**
- Real temporary-socket tests validate exact DTOs, same-connection cancel,ready/indexing/degraded states, status/count/epoch consistency, bounded encoding and explicit MethodNotFound/UnsupportedVersion behavior.
- Connect fixed daemon home source, private stores and health once; no per-request construction/watcher leak, note/query payload logging or default-search/registry expansion. Backend build ships worker entrypoint.

### 2.9 TASK-2846f076fd5f785f-s2-t9 — Add capability-negotiating VSCode list adapter

Add proposed vscode-plugin/src/chat/scratch-list-client.ts over existing daemon gateway; inject list adapter into activation, host and panels without changing native editor service.

**Acceptance checks:**
- Capabilities handshake and closed response validation; old/disconnected/malformed daemon shows update/retry, never fallback disk scan or no-match success; reconnection resets epoch/lifetime/request state.
- Adapter owns cancellation IDs within live connection, supersedes prior reads and ignores stale replies; no direct DB/file corpus reads. Existing create/open and explicit bounded Send remain usable as specified.
- Update all analyzer/grep-confirmed host/panel/activation and browser/native fixture injection callsites to the new adapter contract; typecheck remains clean throughout the change, no required test skips or hidden production local-list fallback.

### 2.10 TASK-2846f076fd5f785f-s2-t10 — Reconcile mutations before shared menu/list refresh

Update scratch refresh and activation seams so create/native-save/confirmed-delete await changed-ref reconciliation before refreshing current browse query and recent menu.

**Acceptance checks:**
- Preserve S001 native delete/open exact-URI behavior; pending/dirty/conflicted/recovered drafts cancel deletion, with no daemon unlink,auto-save or recovery discard.
- Known-deleted id cannot reappear after failed refresh or stale reply; generation-scoped suppression clears only on authoritative confirmation. Cancelled deletion preserves source,row,query and focus.
- Coalesce concurrent saves/refresh, respect ready/disposed/recreated panel lifetimes and distinguish created-but-open-failed or deleted-but-refresh-failed outcomes.

### 2.11 TASK-2846f076fd5f785f-s2-t11 — Switch recent chat menu to ten saved notes

Update scratch host/chat protocol/menu mapping to query saved recency(limit10,no search) and show bounded card titles through compatible fields.

**Acceptance checks:**
- Tenrecents mtime/id order; New/Browse always present on empty/loading/error; independent request/lifetime guards prevent old success replacing new error/refresh.
- Preserve six scratch intents, exact native open and click-only capped Send; never use list-panel search for menu query.

### 2.12 TASK-2846f076fd5f785f-s2-t12 — Build persistent searchable twenty-card list UI

Update scratch-panels browse shell/bridge to incremental validated data updates with accessible search, count/status and cards matching approved mock.

**Acceptance checks:**
- 150mstrailing search and immediate clear; current query/request/lifetime guards, retained input/caret/focus during refresh. Whole-corpus query before20cardcap, exact/degraded count wording and distinct loading/empty/no-match/error/deleting/cancelled states.
- Title128including ellipsis,3visible preview lines with preserved line breaks and explicit truncation,mtime; cards keyboard-open S001 editor. Separate Delete button never bubbles into open; confirmed deletion refills current query.
- All untrusted strings are inert escaped/textContent under local nonce CSP. No native-editor find,auto-chat insertion,remote assets,AI,archive/metadata/tag scope.

### 2.13 TASK-2846f076fd5f785f-s2-t13 — Requalify production UI with real daemon and native editors

Extend production browser and native authoring/lifecycle fixtures with temporary real daemon projection and saved corpus; run supported-floor/current VSCode serially.

**Acceptance checks:**
- Real create/save/external-change/search/clear/card-open/delete paths and shared menu refresh prove complete saved projection while dirty live note differs. Browse query/focus remains stable through mutations and late replies.
- Real pending validation/ENOSPC-recovery/dirty/recovered-draft delete cancellation preserves all bytes; clean delete closes exact tabs and refreshes without resurrection. Preserve lock,clipboard authoring,Send and textboxUndo/Redo/Ctrl+S.
- Both required native versions produce non-skipped passing evidence with source/tool/corpus hashes and owned-process cleanup; report platform limits and retain all failed attempts.

### 2.14 TASK-2846f076fd5f785f-s2-t14 — Maintain native validation readiness and qualify concurrent search typing

Profile the failed full-bound workload, narrowly maintain verified-base reuse and exact native-open readiness under approved LLD revision5, then rerun affected native safety and full-corpus timing qualification on both supported-floor/current hosts. Work order is diagnosis/profile, bounded maintenance plus deterministic regression tests, fresh affected t13 authoring/basic/lifecycle validation, then final floor/current timing with no provider workload; do not infer a t13->t14->t13 dependency cycle or reuse superseded runtime success.

**Acceptance checks:**
- Preserve S001300msidle latest-only scheduling and full independent configured/host/source checks. An established immutable base may survive ordinary supersession only for one document codec/executor epoch and exact key AND bytes; all candidate handoffs remain pane-specific. Revoked/stale jobs cannot publish a base/candidate or replace accepted handoffs; external base change failure explicit revocation and disposal invalidate appropriately. No new synchronization/undo protocol or optimistic apply.
- Diagnose native reopen with exact requested URI/viewType current active initialized pane and lifecycle snapshots without note text. Correct only reproduced readiness selection or transient pinning, preserving15second deadline retained-file fallback and all stricter Save Undo Redo Send lock deletion and captured-generation guards. No masking retries or timeout increases.
- Corpus1000savednotes/64MiB plus20full1MiBnotes; fixed20cold+80warm final queries with prescribed query mix. Warm p95<=1000ms including queue; renderer last-keystroke-to-visible p95<=1500ms including150msdebounce/IPC/paint.
- Nearest-rank p95, same-clock boundaries, original raw samples and superseded/missing/cold/fail records retained; errors/timeouts/missing final outcomes block. No reduced corpus/body bounds or pretending cached scan is an inverted index.
- Concurrent search/update load preserves S001150msmedian render/1500msack and exact-native safety; no LLM workload during measurements. Cold startup progress/time reported separately, not silently folded out.
- All qualification is fresh for current S002 runtime/source/corpus/native versions, not inherited S001 success. Include ingestion responsiveness under load and retain exact1000/1500msclock boundaries and query mix on both required native hosts.
- Before a passing t14 result, rerun affected deterministic validation/ownership/native readiness tests and t13 floor/current authoring/basic/lifecycle qualification against changed runtime. Retain historical failed attempts and prior task results; no skipped mandatory cases or claims that pre-maintenance native success qualifies changed workers.

### 2.15 TASK-2846f076fd5f785f-s2-t15 — Verify packaging migration and complete S002 task accounting

Verify full backend/extension build, production VSIX and worker/DTO assets, additive upgrade/rollback and case-level task/acceptance evidence; update relevant docs/mocks only when required.

**Acceptance checks:**
- All15task acceptance/test mappings and ac1-ac4 have current passing evidence; no skipped required native/perf cases. Typechecks/build/package checks and isolated process/store cleanup pass.
- Old/newdaemon compatibility visibly unavailable where necessary; source bytes and original sc1 unchanged, derived-cache rebuild/rollback documented with no destructive downgrade. Regenerated visuals remain aligned to implementation.
- BUILD summary begins 'Epic impact:' and names S001; human BUILD approval remains separate. Do not markcomplete while mandatory checks fail; no removed-review endpoint calls or deprecated-fork release gate.
- Commit current generated BUILD/TESTS/qualification records and companion files before human handoff so tracker attachments reference committed content. Cross-check runtime/evidence hashes; never manually patch lifecycle/ledger approval data.
- Audit all34named tests after t14maintenance, including its new unit/integration cases and fresh affected t13 qualification. Match source/runtime/tool/corpus hashes and owned-process cleanup; historical32-test totals or pre-change native passes are not final evidence.

### 2.16 TASK-2846f076fd5f785f-s2-t16 — Enforce the existing note-size bound before New publication

Consume the shared 1 MiB UTF-8 supported-note limit in ScratchStore.createScratch before mkdir, temporary write or exclusive publication. Count the complete generated H1 wrapper or explicit body; surface refusal through the existing New error path. This is maintenance of S001/S002 source compatibility, with no native lifecycle or sc1 ownership change.

**Acceptance checks:**
- Final UTF-8 source exceeding shared maxNoteBytes is refused as oversized before any filesystem operation, including generated H1 wrapper and explicit body. No silent truncation or unsupported note publication; existing valid note bytes and exclusive publication remain unchanged.
- Exact-limit multibyte generated titles and explicit bodies are admitted byte-for-byte; one-byte and wrapper-induced overflow are refused. Real New/store refusal leaves no source/temp files, calls no reconciliation or native open, and reports a clear error.
- Retain S001 native document/recovery/Send and S002 reconciliation/lifetime contracts unchanged. Validate CS1 under t10 and CS2 under this task; retain failed scope verdict and earlier evidence. Final handoff accounts for original 15 tasks/34 named tests plus t16/two named tests; prior native/performance results are historical unless rerun.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| Menu returns10saved recents with New/Browse actions and stale-response protection | `t11`, `t13` |
| List caps20cards with exact first3body lines and safe per-row delete | `t3`, `t10`, `t12`, `t13` |
| Whole-corpus literal title-first search counts ranks clears and rejects stale replies | `t6`, `t9`, `t12`, `t13` |
| Heading/title fallback, CRLF/BOM, fenced first block, Unicode normalization, physical empty preview lines and complete match near1MiB end | `t2`, `t3`, `t6` |
| Closed IPC/webview shapes, query/request caps, unsafe root/filename/type/symlink/TOCTOU and fatal UTF8 refusal | `t1`, `t2`, `t8`, `t12` |
| Query lifecycle fake clocks:150msdebounce, immediate clear, cancellation, stale/lifetime response rejection, retain focus/input through refresh | `t7`, `t9`, `t10`, `t12` |
| Displayed title boundary127/128/129Unicode characters, including ellipsis in the128limit; emoji/codepoint safety; three visible preview lines per record, without per-line character truncation or changed saved/search bytes. | `t3`, `t12` |
| Main-thread job lifecycle race matrix: cancel-before-run, cancel-during-scan, result-before-cancel, duplicate terminal, disconnect, request-id reuse refusal, other-client cancel, worker nonresponse/recreation,2active/32queuedbounds; all pinned readers closed. | `t7` |
| Protocol1capabilities/query/reconcile golden DTO parsing; missing methods/old daemon/malformed response show unavailable, never empty success | `t1`, `t8`, `t9` |
| Same(homeScope,id)across new/menu/list/native routes and future optional tags ignored; no active workspace leakage | `t1`, `t9`, `t10`, `t11`, `t12` |
| No default search.query/entity/repo indexing/LLM calls for home projection; no frontend LMDB/Lance opens | `t4`, `t8`, `t9` |
| Response row/string/count bounds; counts are exhaustive only when complete and status ready | `t1`, `t3`, `t6`, `t8` |
| Closed method-specific capability/query/reconcile/cancel/result/error schemas; per-connection cancellation authorization, epoch/generation validation, count invariants and2MiBserialized response bound; no raw full title/body leaked through card transport. | `t1`, `t3`, `t7`, `t8`, `t9` |
| Daemon private projection reconciles crash missed events unsafe reads and DB failures | `t2`, `t4`, `t5` |
| Card and keyboard open use S001 native editor; Delete never opens | `t10`, `t12`, `t13` |
| Initial watch-before-crawl, restart, atomic replace/in-place edit/same-mtime ctime change, deletion during read, root watch loss and periodic convergence | `t5` |
| DB transaction failure/crash before generation publish leaves no fresh claim; derived schema rebuild never alters original bytes or unrelated tables | `t4`, `t5` |
| Production browser list UI uses textContent/escaping and stable shell; XSS/command/regex-looking source is inert; Delete cancellation and refresh errors preserve rows/query | `t10`, `t12` |
| Worst-case1MiBheading/preview/control-character notes still searchable by omitted display suffix;128Unicode-codepoint titles and16KiBpreviewprefix produce explicit flags and a <=2MiBJSON page, with three visible preview lines. | `t3`, `t6`, `t8`, `t12` |
| Real VSCode list/menu/open/delete preserves dirty pending recovered drafts and selection Send | `t13` |
| Real daemon integration: create note =>menu/list title/preview; native save=>reconcile; saved-only search while editor dirty; external change=>reconciliation; clear query during refresh; clickcard=>same real TextDocument | `t10`, `t13` |
| Attempt per-row delete with pending validation, failed recovery, dirty source and recovered draft: cancellation retains bytes/draft and accessible feedback. Clean deletion closes all exact tabs, removes note and refills current query without resurrected stale row | `t10`, `t13` |
| Remembered lock, image authoring, explicit selection Send and local textbox Undo/Redo/Ctrl+S remain intact | `t13` |
| Warm full-corpus query and end-to-end list latency meet proposed S002 budgets without typing regression | `t14` |
| 1000saved notes/64MiB aggregate including nonrecent matches plus20full1MiB notes: warm query p95<=1000ms and last-keystroke-to-visible-results p95<=1500ms;20cold+80warm query samples with all timeouts/errors retained | `t14` |
| Exercise20full-bound notes and400ms-interval saved-source updates while browse query load runs; compare S001 typing qualification on same hardware, retaining150msmedian render and1500msack budgets rather than treating index p95 as keystroke latency | `t5`, `t13`, `t14` |
| Cold startup progress, version negotiation, packaged DTO/worker assets and watch disposal; no remote assets or note normalization | `t5`, `t8`, `t9`, `t15` |
| For80warm final queries use nearest-rank p95(sorted index ceil(0.95*N)-1). Fixed mix:20no-match,20single-term,20multi-term,10broad/high-match,10Unicode/punctuation. Separate20cold measurements. Warm query clock includes admission/queue/scan/count/response-ready; renderer end-to-end clock includes150msdebounce from final input through latest-result paint. Retain all timeout/missing/error outcomes, which block qualification; never drop cold/slow/superseded evidence or count superseded work as fast final queries. | `t14` |
| Verified-base reuse survives ordinary supersession only for exact source bytes key codec and worker epoch; stale in-flight completion cannot publish a base or candidate; explicit revocation external change failure and disposal invalidate; accepted handoff cannot be stolen or silently replaced | `t14`, `t15` |
| Native open readiness tracks only the exact current initialized custom pane through split move and hidden-text-editor states while Save Undo Redo Send lock deletion and captured-generation guards remain unchanged | `t14`, `t15` |
| Fresh floor/current native and full-bound20cold80warm search/load typing qualification after native scheduling maintenance retains all failures exact hashes full source bounds and1500msack limits | `t14`, `t15` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md` — "Approved LLD3contract details/shared sc1/sc3 and human accepted budgets."
- **[[c2]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md#4-data-model-changes` — "Complete semantic projection and separate bounded card representation; no lifecycle ownership change."
- **[[c3]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md#7-error-paths` — "Guarded reads, degraded/exhaustive state, mutation and cancellation error/edge invariants."
- **[[c4]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md#9-migration` — "Derived private schema and additive reversible rollout without original-note rewrite."
- **[[c5]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md#8-test-strategy` — "Required per-level acceptance evidence, corpus, native versions and1000/1500msp95 clocks."
- **[[c6]]** `analyze-bundle` `vscode-plugin/src/extension.ts` — "Fresh analyzer/grep confirms host/panel/native/store/refresh activation and test seams."
- **[[c7]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md#11-ux` — "Approved128character title including ellipsis and three visible preview lines in one list panel."
- **[[c8]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S001/BUILD.md` — "Completed S001native editor, guarded delete/draft recovery, current qualification and historical/platform limits."
- **[[c9]]** `analyze-bundle` `src/db/graph/store.ts` — "Fresh symbol/module grounding: existing daemon-owned LMDB lifecycle; S002namespace additions are proposed."
- **[[c10]]** `analyze-bundle` `src/daemon/threads/worker-entry.ts` — "Fresh thread profile and worker-stores source check ground declared ownership, guards/health and cleanup."
- **[[c11]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md#3-contract-details` — "Approved scoped dependency maintenance: exact document/executor/epoch/key/bytes verified base, pane-specific handoffs, unchanged proofs and budgets."
- **[[c12]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md#7-error-paths` — "Diagnose exact custom-pane readiness and late cancelled jobs; preserve canonical/action/recovery guards."
- **[[c13]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md#8-test-strategy` — "New deterministic cache/readiness coverage and fresh both-host native/timing qualification after maintenance; retain historical failures."
- **[[c14]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/LLD.md#3-contract-details` — "Existing maxNoteBytes1048576 and shared S001 source compatibility bound, consumed by New before publication; no new limit or transfer of lifecycle ownership."
