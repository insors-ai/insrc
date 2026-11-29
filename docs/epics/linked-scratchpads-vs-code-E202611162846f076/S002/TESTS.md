<!-- insrc:artifact TESTS-2846f076fd5f785f-s2 -->

# Tests: 2846f076fd5f785f s2

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 115 pass, 0 fail, 0 skipped, 0 not found; 4 reported by the builder and not run by the gate.

## t1

Run at 2026-11-29T09:09:17.212Z on commit `d50b91f02`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Protocol1 closed DTO validation rejects malformed scope ids limits epochs counts and encoded bounds**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch list protocol accepts exact capabilities and rejects extra or inconsistent declarations | `src/shared/__tests__/scratchpad-list.test.ts` |
| pass | scratch list protocol rejects malformed query scope ids limits and Unicode bounds | `src/shared/__tests__/scratchpad-list.test.ts` |
| pass | scratch list protocol binds reconcile refs to safe unique home identities and cancel to a closed token | `src/shared/__tests__/scratchpad-list.test.ts` |
| pass | scratch list responses reject malformed epochs counts incomplete states and cross-request data | `src/shared/__tests__/scratchpad-list.test.ts` |
| pass | scratch list presentation validators enforce Unicode byte and title flags without accepting raw note payloads | `src/shared/__tests__/scratchpad-list.test.ts` |
| pass | scratch list encoded bound includes JSON escape expansion and errors remain closed and bounded | `src/shared/__tests__/scratchpad-list.test.ts` |

**integration: Shared sc1 type and plugin re-export preserve existing home/basename identity without backend plugin imports**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | shared scratch identity and plugin compatibility export preserve the existing home scope and basename type | `src/shared/__tests__/scratchpad-identity.test.ts` |
| pass | scratch resolver returns stable home/basename identity without reading content or writing | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch resolver uses no-follow on real files and preserves existing contents | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/scratchpad-identity.test.ts` | 0 | 1 | 0.4 s |  |
| `src/shared/__tests__/scratchpad-list.test.ts` | 0 | 6 | 0.6 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` | 0 | 21 | 0.6 s |  |

## t2

Run at 2026-11-29T09:18:12.528Z on commit `e09e72bc9`. Tests check: **passed**. 9 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Guarded saved-note reader refuses unsafe paths types symlinks invalid UTF8 oversize and changed identities**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | saved scratch reader preserves full bounded UTF8 bytes BOM EOL and digest without writes | `src/shared/__tests__/scratchpad-files.test.ts` |
| pass | saved scratch reader refuses unsafe identities root and file types symlinks invalid UTF8 and oversized streams | `src/shared/__tests__/scratchpad-files.test.ts` |
| pass | saved scratch reader rejects changed inode size timestamps and root identity after opening and closes its descriptor | `src/shared/__tests__/scratchpad-files.test.ts` |
| pass | saved scratch inventory distinguishes absent root permissions unsafe root and disappearing entries | `src/shared/__tests__/scratchpad-files.test.ts` |

**integration: Shared reader extraction preserves existing ScratchStore guards injection seams and unchanged source bytes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | real shared scratch reader and extension store preserve bytes identities and no-follow refusal | `src/shared/__tests__/scratchpad-files.test.ts` |
| pass | scratch resolver returns stable home/basename identity without reading content or writing | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch resolver refuses escaping ids, missing files, symlinks, directories and swapped inodes | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch resolver uses no-follow on real files and preserves existing contents | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |
| pass | scratch-store.test.ts: readScratch opens with O_RDONLY\|O_NOFOLLOW + fstat single-fd regular-file check — symlink swapped in after validation yields ELOOP -> ScratchRefused; error mapping EACCES/ENOSPC/EROFS -> ScratchStoreError | `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/scratchpad-files.test.ts` | 0 | 5 | 0.5 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-store.test.ts` | 0 | 21 | 0.5 s |  |

## t3

Run at 2026-11-29T09:31:17.534Z on commit `a9e64410a`. Tests check: **passed**. 5 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Semantic projection preserves full title/body and deterministic H1 preview Unicode and EOL rules**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch semantic projection handles leading ATX Setext BOM fences fallback and physical preview lines | `src/scratchpads/__tests__/projection.test.ts` |
| pass | scratch semantic projection retains complete one MiB text and refuses unsupported or unverified input | `src/scratchpads/__tests__/projection.test.ts` |

**unit: Card presentation applies128character title and16KiBsafe preview prefix with exact flags without changing full-text matches**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch card title boundary counts Unicode characters and includes ellipsis without changing semantic text | `src/scratchpads/__tests__/projection.test.ts` |
| pass | scratch card preserves three physical lines with bounded UTF8 prefix and explicit truncation while full text stays searchable | `src/scratchpads/__tests__/projection.test.ts` |
| pass | scratch card Chromium renderer clamps wrapped preview to three visible lines and keeps source markup inert | `vscode-plugin/src/panels/__tests__/scratch-card.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/scratchpads/__tests__/projection.test.ts` | 0 | 4 | 0.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-card.test.ts` | 0 | 1 | 1.1 s |  |

## t4

Run at 2026-11-29T09:41:35.276Z on commit `e95a67278`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Private LMDB row and generation publication is atomic across restart crash and disk failure**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | private cache publishes rows counts health and generations atomically with pinned snapshot isolation and restart freshness | `src/scratchpads/__tests__/store.test.ts` |
| pass | private cache injected ENOSPC after row writes aborts rows metadata and freshness together | `src/scratchpads/__tests__/store.test.ts` |
| pass | private cache survives SIGKILL in an uncommitted LMDB mutation without partial generation publication | `src/scratchpads/__tests__/store.test.ts` |

**integration: Derived schema recovery backup compaction and isolated store lifecycle leave source and unrelated tables intact**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | derived schema and corrupt row recovery clear only private namespaces and preserve source recovery and graph data | `src/scratchpads/__tests__/store.test.ts` |
| pass | private namespaces participate in GraphStore capacity backup compaction health and close reopen lifecycle | `src/scratchpads/__tests__/store.test.ts` |
| pass | private cache refuses reads publication and rebuild after GraphStore reports lock loss | `src/scratchpads/__tests__/store.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/scratchpads/__tests__/store.test.ts` | 0 | 6 | 0.9 s |  |

## t5

Run at 2026-11-29T10:03:14.414Z on commit `483dd9596`. Tests check: **passed**. 11 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Watcher ingestion tokens coalesce changes and reject stale read resurrection**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | watch tokens debounce coalesce delete during parsing and disposal without resurrecting stale source | `src/scratchpads/__tests__/reconcile.test.ts` |
| pass | publication rechecks ingestion mutation token inside transaction before changing rows or generation | `src/scratchpads/__tests__/reconcile.test.ts` |
| pass | disposal cancels an active stale normalization before any publication and drains owned work | `src/scratchpads/__tests__/reconcile.test.ts` |

**integration: Cold inventory missed events root replacement unreadable records and10second reconciliation converge with explicit health**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | cold authoritative inventory removes missing persisted rows and skips unchanged strong fingerprints | `src/scratchpads/__tests__/reconcile.test.ts` |
| pass | missed events converge on ten second inventory and expired query freshness without rereading unchanged bodies | `src/scratchpads/__tests__/reconcile.test.ts` |
| pass | root replacement watcher loss unreadable unsafe UTF8 and oversize sources produce explicit degraded health and recover | `src/scratchpads/__tests__/reconcile.test.ts` |
| pass | changed-ref reconcile awaits create save delete generations and refuses freshness after a failed write until recovery | `src/scratchpads/__tests__/reconcile.test.ts` |
| pass | successful root and watcher replacement commit unavailable rows before rebuilding searchable content | `src/scratchpads/__tests__/reconcile.test.ts` |

**integration: Serial ingestion normalization stays off main IPC thread and unchanged fingerprints skip body reads**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | daemon-owned worker serially ingests twenty full-bound notes while main socket remains responsive and unchanged bodies are skipped | `src/scratchpads/__tests__/ingest-worker.test.ts` |
| pass | cold authoritative inventory removes missing persisted rows and skips unchanged strong fingerprints | `src/scratchpads/__tests__/reconcile.test.ts` |
| pass | production supervised saved-note worker keeps IPC responsive during cold and changed full-bound corpora and restarts with a fresh epoch | `src/daemon/threads/__tests__/scratchpad-index-worker.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/threads/__tests__/scratchpad-index-worker.test.ts` | 0 | 1 | 1.9 s |  |
| `src/scratchpads/__tests__/ingest-worker.test.ts` | 0 | 1 | 1.2 s |  |
| `src/scratchpads/__tests__/reconcile.test.ts` | 0 | 8 | 11.1 s |  |

## t6

Run at 2026-11-29T14:39:09.456Z on commit `b4e4861a2`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Complete saved-corpus literal matching and title-first ranking precede10or20result cap**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | whole cached corpus matches before cap and ranks all-title matches then recency and ASCII stable ids | `src/scratchpads/__tests__/query.test.ts` |
| pass | query uses NFKC Unicode lowercase and literal all-term matching across title body without regex or substring loss | `src/scratchpads/__tests__/query.test.ts` |

**integration: Pinned generation counts unavailable states and full1MiBtail matches remain correct with closed reader cleanup**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | full one MiB tails and omitted title preview suffixes match with explicit indexing degraded and ready counts | `src/scratchpads/__tests__/query.test.ts` |
| pass | scan pins rows metadata and counts to one generation while a writer publishes replacements | `src/scratchpads/__tests__/query.test.ts` |
| pass | cancellation and iterator failures close readers and never silently return an incomplete successful scan | `src/scratchpads/__tests__/query.test.ts` |
| pass | asynchronous cancellation is observed between bounded scan batches with the pinned iterator released | `src/scratchpads/__tests__/query.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/scratchpads/__tests__/query.test.ts` | 0 | 6 | 0.6 s |  |

## t7

Run at 2026-11-29T10:41:45.996Z on commit `fd2811c1c`. Tests check: **passed**. 12 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Connection-owned query scheduler enforces2active32queued and one terminal outcome**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scheduler enforces two active thirty-two queued jobs Busy and connection-owned cancellation without duplicate terminals | `src/scratchpads/__tests__/query-service.test.ts` |
| pass | scheduler keeps one active and only the newest queued request per connection and refuses outstanding id reuse | `src/scratchpads/__tests__/query-service.test.ts` |
| pass | five second admission deadline includes queue wait and recycles only nonresponsive read executors after five hundred millisecond grace | `src/scratchpads/__tests__/query-service.test.ts` |
| pass | disconnect cancellation and late replies isolate other clients and remove connection listeners on shutdown | `src/scratchpads/__tests__/query-service.test.ts` |
| pass | result-before-cancel wins once while malformed replies and worker failures remain explicit errors | `src/scratchpads/__tests__/query-service.test.ts` |
| pass | cancel-before-run does not dispatch a reader and queued cancellation releases capacity immediately | `src/scratchpads/__tests__/query-service.test.ts` |

**integration: Cancel disconnect timeout worker crash and late reply races release readers and isolate other clients**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | five second admission deadline includes queue wait and recycles only nonresponsive read executors after five hundred millisecond grace | `src/scratchpads/__tests__/query-service.test.ts` |
| pass | disconnect cancellation and late replies isolate other clients and remove connection listeners on shutdown | `src/scratchpads/__tests__/query-service.test.ts` |
| pass | result-before-cancel wins once while malformed replies and worker failures remain explicit errors | `src/scratchpads/__tests__/query-service.test.ts` |
| pass | cancel-before-run does not dispatch a reader and queued cancellation releases capacity immediately | `src/scratchpads/__tests__/query-service.test.ts` |
| pass | production read workers cancel and reclaim stalled startup and pinned scans without stopping ingestion or other clients | `src/daemon/threads/__tests__/scratchpad-query-workers.test.ts` |
| pass | production cooperative cancel disconnect timeout and late success close real pinned readers before request drain without recycling healthy workers | `src/daemon/threads/__tests__/scratchpad-query-workers.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/threads/__tests__/scratchpad-query-workers.test.ts` | 0 | 2 | 7.9 s |  |
| `src/scratchpads/__tests__/query-service.test.ts` | 0 | 6 | 0.7 s |  |

## t8

Run at 2026-11-29T11:11:57.022Z on commit `f4bebd6c1`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: Real daemon socket protocol1capabilities query reconcile and same-connection cancel enforce closed contracts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | compiled daemon workers and real sockets enforce protocol capabilities complete partial degraded queries and owner-only cancellation | `src/daemon/__tests__/scratchpad-list-rpc.test.ts` |
| pass | structured errors retain private-session masking without exposing error detail | `src/daemon/__tests__/scratchpad-list-rpc.test.ts` |
| pass | freshness preparation shares the admission deadline and never starts or recycles a reader after timeout | `src/scratchpads/__tests__/query-service.test.ts` |

**integration: Daemon startup shutdown health and worker packaging preserve private index boundaries and no source-body logging**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | compiled daemon workers and real sockets enforce protocol capabilities complete partial degraded queries and owner-only cancellation | `src/daemon/__tests__/scratchpad-list-rpc.test.ts` |
| pass | compiled private worker assets ship and RPC read paths contain no note or query logging | `src/daemon/__tests__/scratchpad-list-rpc.test.ts` |
| pass | private list methods are main-owned registry entries and daemon-store audit never requires home repo registration | `src/daemon/__tests__/scratchpad-list-rpc.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/scratchpad-list-rpc.test.ts` | 0 | 4 | 1.8 s |  |
| `src/scratchpads/__tests__/query-service.test.ts` | 0 | 7 | 0.6 s |  |

## t9

Run at 2026-11-29T11:29:59.113Z on commit `733c23561`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: List client negotiates capability validates responses and rejects stale epoch request and panel lifetimes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | list adapter negotiates once rejects malformed stale epoch generation and request replies and fences disposed lifetimes | `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` |
| pass | invalidation cancels only the live connection and reconnect resets capability epoch generation and request lifetime | `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` |
| pass | menu list ignores older rejection and a replaced chat target without affecting native open or explicit Send | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | versioned lane structured errors require explicit opt-in preserve default redaction and reject oversized or open error shapes | `src/shared/__tests__/ipc-lane.test.ts` |
| pass | list adapter passes host and webview production typechecks and the private native fixture bundles | `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` |

**integration: Old unavailable malformed and reconnected daemon paths remain visible without local-scan fallback**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | real persistent sockets expose old unavailable malformed and typed daemon errors and isolate menu from browse cancellation | `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` |
| pass | production list consumers require injected daemon model and contain no local list or database fallback | `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` |
| pass | invalidation cancels only the live connection and reconnect resets capability epoch generation and request lifetime | `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/ipc-lane.test.ts` | 0 | 7 | 0.7 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` | 0 | 6 | 0.5 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` | 0 | 5 | 6.9 s |  |

## t10

Run at 2026-11-29T12:09:09.134Z on commit `7396595f7`. Tests check: **passed**. 14 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Mutation reconciliation precedes current menu and browse refresh without stale delete resurrection**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | changed refs coalesce before committed reconciliation and both consumers while failed deletion remains fenced until retry | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | save during reconciliation never opens an older fence and disposal prevents either consumer from reopening | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | shared mutation fence rejects pre-delete replies failed refreshes and old committed generations across independent consumers | `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` |
| pass | scratch refresh does not lose a request queued at completion of the prior pass | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | degraded or indexing acknowledgement cannot release mutation suppression before authoritative ready confirmation | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |

**integration: Create save confirmed-delete cancellation and refresh-failure paths preserve native drafts source and query**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | create reconciles its exact home ref and retains created-but-open-failed reporting when the index is also unavailable | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch native deletion closes only exact URI tabs across groups before guarded unlink and isolates refresh failure | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch native deletion cancels dirty pending recovery unconfirmed panes and close cancellation without unlink | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch save refresh admission is exact URI scoped and activation owns one disposable save listener | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch refresh coalesces save bursts and independently catches browse and menu failures without opening UI | `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` |
| pass | list adapter passes host and webview production typechecks and the private native fixture bundles | `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` |
| pass | menu refresh waits for the exact chat ready handshake and drops a closed unready lifetime | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | browse actions use exact native identity and cancelled deletion leaves query rows shell and focus-bearing nodes untouched | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | production Chromium list debounces clear preserves input focus and caret clamps twenty inert cards and keyboard actions without delete bubbling | `vscode-plugin/src/panels/__tests__/scratch-list-browser.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` | 0 | 11 | 0.5 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` | 0 | 6 | 6.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 38 | 6.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-list-browser.test.ts` | 0 | 1 | 1.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` | 0 | 10 | 0.6 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-refresh.test.ts` | 0 | 6 | 0.6 s |  |

## t11

Run at 2026-11-29T12:00:51.246Z on commit `eca1ef67f`. Tests check: **passed**. 10 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: Recent menu has10saved entries with New Browse error and lifetime-safe refresh**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | recent host requests ten saved recents without panel search and preserves daemon order bounded Unicode titles and native identity | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | older menu success cannot overwrite a newer failure and Retry invokes reconciliation through the existing intent | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | menu list ignores older rejection and a replaced chat target without affecting native open or explicit Send | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | menu refresh waits for the exact chat ready handshake and drops a closed unready lifetime | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | saved recent menu keeps New Browse during loading empty and error caps ten inert rows and supports keyboard opening and explicit Retry | `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` |
| pass | mutation invalidation fences a completed menu result still awaiting chat readiness before reconciliation refresh | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |

**integration: Menu preserves native open and six scratch intents plus click-only bounded Send**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch checked selection route preserves paragraphs caps UTF-8 and only inserts after exact chat readiness | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | scratch host distinguishes created but open failed from create failure and catches all intent boundaries | `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` |
| pass | extension-chat-wiring.test.ts: scratch-list error field renders the unavailable row and a later success recovers; host switch cases for all six webview->host messages and both host->webview pushes | `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` |
| pass | scratch pane uses actual Crepe remembered locks and click-only locked selection Send with source-safe failures | `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/chat-panel.test.ts` | 0 | 301 | 10.2 s |  |
| `vscode-plugin/src/chat/__tests__/extension-chat-wiring.test.ts` | 0 | 87 | 0.8 s |  |
| `vscode-plugin/src/chat/__tests__/scratch-host.test.ts` | 0 | 11 | 0.5 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-pane.test.ts` | 0 | 4 | 3 s |  |

## t12

Run at 2026-11-29T12:30:50.718Z on commit `a40c2cb14`. Tests check: **passed**. 13 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: List search debounce clear request races and refresh preserve query caret and focus**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | production Chromium list debounces clear preserves input focus and caret clamps twenty inert cards and keyboard actions without delete bubbling | `vscode-plugin/src/panels/__tests__/scratch-list-browser.test.ts` |
| pass | persistent browse mounts once waits for ready and preserves current search on data refresh without reopening closed UI | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | newer query clear and replaced browse lifetimes fence old responses and disposal cancels the owned reader | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | mutation invalidation cancels the owned read and fences a held response before current-query refresh | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | confirmed deletion completion cannot cancel or replace a newer current-query read | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |

**integration: Production browser cards cap20show128character titles3preview lines and safe keyboard delete/open**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | production Chromium list debounces clear preserves input focus and caret clamps twenty inert cards and keyboard actions without delete bubbling | `vscode-plugin/src/panels/__tests__/scratch-list-browser.test.ts` |
| pass | browse actions use exact native identity and cancelled deletion leaves query rows shell and focus-bearing nodes untouched | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |

**integration: Untrusted note query and error text remains inert under nonce CSP with distinct count and failure states**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | production Chromium list debounces clear preserves input focus and caret clamps twenty inert cards and keyboard actions without delete bubbling | `vscode-plugin/src/panels/__tests__/scratch-list-browser.test.ts` |
| pass | closed browse bridge rejects traversal extra fields oversized queries stale sessions generations and invisible action ids | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | list count presentation distinguishes complete saved no-notes no-matches partial and degraded states | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | browse errors remain explicit without empty success and action failures keep source while reporting inline | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | twenty worst-case escaped card prefixes and maximum ids stay within the complete two MiB display envelope | `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` |
| pass | list adapter passes host and webview production typechecks and the private native fixture bundles | `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/chat/__tests__/scratch-list-client.test.ts` | 0 | 6 | 6.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-list-browser.test.ts` | 0 | 1 | 1.7 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-panel.test.ts` | 0 | 10 | 0.3 s |  |

## t13

Run at 2026-11-29T13:54:23.655Z on commit `54e570bae`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**live: Real floor and current VSCode plus temporary daemon prove saved search menu native open and safe delete**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/NATIVE-QUALIFICATION.json revision3 and native-{floor,current}-authoring.json. Floor expanded authoring d8554f9f-b5b9-4cbc-91c3-8a1be714ee43 passes (1 test, zero skipped). Current 1.148.0 full run 6c09dd94-72a3-4fc4-9fd1-4e7bd85e10e1 passes all3 cases, zero skipped. Checks include lateReplyAfterClear/lateReplyAfterMutation using actual completed IPC responses, current input/focus, real source mutations and no deleted-row resurrection.

**live: Fresh S001 authoring lifecycle draft recovery lock Send and textbox shortcut regressions pass through S002 integration**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/native-{floor,current}-{authoring,native,lifecycle}.json and NATIVE-QUALIFICATION.json. Floor native/lifecycle 5c5b889d-a50d-4927-aa45-ddb10d7deffd and expanded authoring d8554f9f-b5b9-4cbc-91c3-8a1be714ee43 pass. All installed-current 1.148.0 cases pass in6c09dd94-72a3-4fc4-9fd1-4e7bd85e10e1. Each lifecycle has15 actual passing roles. Authoring explicitly asserts pendingValidationDeleteCancelled, failedRecoveryDeleteCancelled, native textbox Undo/Redo/Ctrl+S, click-only Send, clipboard, dirty/recovered cancellation and exact-URI clean deletion. Active source hashes/corpus/tool hashes and owned-process cleanup match retained originals. Only Linux was qualified. Original failed runs and superseded1.146.0 passes remain retained.

## t14

Run at 2026-11-29T16:25:54.402Z on commit `b70072620`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

**unit: Document-scoped exact verified bases survive ordinary supersession while stale jobs candidates accepted handoffs and external changes stay fenced**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | established document proof survives active supersession without late candidate or cross-executor adoption | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | ordinary supersession preserves an established exact base while refusal and unverified active work stay cold | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | candidate invalidation during active intent prevents late cache repopulation | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |
| pass | candidate client binds executor identity canonical bytes digest and version without replay | `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` |

**integration: Exact initialized custom-pane readiness survives native placement while captured action and source recovery guards remain strict**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | scratch reopening uses the exact active initialized pane when tab-group and panel columns disagree | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |
| pass | scratch reopening waits for active exact-document identity and preserves pinned-session disposal | `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` |

**smoke: Full-corpus query1000msp95 and last-keystroke-visible1500msp95 pass with raw cold warm superseded and failed samples retained**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/POST-MAINTENANCE-QUALIFICATION.json; runsf0cbc4e7-09fa-4e65-9dcd-94a11d86b3d7 and01012d5d-d518-4868-b64f-0fb7ecb08eaa; both current-source cohorts pass20cold80warm exact prescribed mix.

**smoke: Concurrent search ingestion and20full-bound notes preserve S001typing and main-thread responsiveness budgets**

Reported by the builder, not run by the gate: **pass**. Evidence: docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/POST-MAINTENANCE-QUALIFICATION.json; full trusted40baseline+40loaded native samples on each version,86saved updates each, all digest-converged, latestack<=1500ms, unchanged300msidle, zero registry/entities and owned disposal confirmed. Functional authoring gate still blocked separately.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/panels/__tests__/scratch-candidate.test.ts` | 0 | 7 | 0.4 s |  |
| `vscode-plugin/src/panels/__tests__/scratch-editor-native.test.ts` | 0 | 38 | 6.3 s |  |
