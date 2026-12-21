<!-- insrc:artifact PLAN-04c4bdff636fc8b9-s1 -->

# Plan: STORY-04c4bdff636fc8b9-s1

## Summary

**Epic:** `activate-qualified-structured-q-vs-code`
**LLD run:** `wf-1797752419075-6qslg4`
**LLD effective hash:** `61a8333e730f...`

Preserve existing chats and queued work in a genuinely registered storage generation, with verified snapshots, independent attachment custody and explicit holds on unfinished delivery. Add native generation routing, accessible recovery actions and an installed release policy bound to exact qualified source and runtime tuples. Validate crash recovery, concurrent custody, browser responsiveness, real CLI continuations and an isolated installed VS Code candidate before freezing the BUILD. Installation and the operator-run offline migration remain gated on subsequent human BUILD approval and verified production readback.

## Contents

1. [Epic impact analysis](#1-epic-impact-analysis)
2. [Tasks](#2-tasks)
3. [Test-strategy coverage](#3-test-strategy-coverage)
4. [References](#4-references)

## 1. Epic impact analysis

**Does not apply**: Standalone rollout consuming completed Q&A baseline.

## 2. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Integrate upstream while preserving unrelated work | M | — | — | smoke: Integration manifest preserves unrelated dirty bytes and resolves baseline chat conflicts; integration: Merged queue/session-lock/render-registry/activation behavior retains Q&A contracts | [[c2]] [[c6]] |
| 2 | **`t2`** Define generation selection and migration journal | M | — | `t1` | unit: Generation pointer and journal closed schemas reject forged scope or incomplete chunks; integration: Native per-profile generation layout never falls back to retired source | [[c1]] [[c2]] |
| 3 | **`t3`** Capture non-repairing legacy sources and reference closure | M | — | `t2` | integration: Non-repairing schema3 snapshots preserve every required source and reference; integration: Drift unreadable ambiguous cross-owner and missing attachment sources refuse publication | [[c1]] [[c2]] [[c3]] |
| 4 | **`t4`** Stage a genuinely registered destination generation | M | — | `t3` | integration: Genuine destination birth and schema4 cutover preserve source schema3 provenance; integration: Supported immutable decisions retain exact bytes and unknown records remain recoverable | [[c1]] [[c2]] |
| 5 | **`t5`** Preserve attachment custody and historical references | M | — | `t4` | integration: Generation attachment alias reads survive fixture source removal; unit: Alias hash tampering traversal and ownership conflicts are refused | [[c1]] [[c2]] [[c3]] |
| 6 | **`t6`** Enforce transactional imported-work holds | M | — | `t4` | integration: All imported execution paths remain held before launch; integration: Transactional FIFO capacity6 and independent permissions survive migration | [[c1]] [[c2]] [[c3]] |
| 7 | **`t7`** Implement ordered source retirement and publication | M | — | `t5`, `t6` | integration: Durable stage precedes source retirement and pointer publication; integration: Old open SQLite writers cannot bypass retirement fences | [[c1]] [[c2]] |
| 8 | **`t8`** Implement offline resume and bounded abort | M | — | `t7` | integration: Interrupted retirement publication resumes same journal forward; integration: Prepublication abort refuses published used or advanced sources; smoke: Offline helper refuses active or unknown writers without signalling them | [[c2]] [[c3]] |
| 9 | **`t9`** Route host stores through verified generations | M | — | `t5`, `t6`, `t8` | integration: Host routes only verified generation roots with profile isolation; integration: Legacy defaults born schema4 and retired-source refusal remain compatible | [[c1]] [[c2]] [[c3]] |
| 10 | **`t10`** Add scoped migration recovery actions and UX | M | — | `t9` | unit: Migration recovery actions reject stale revision selection and duplicate action IDs; integration: Migration UX retains composer IME focus drafts and uncertain-delivery recovery | [[c1]] [[c3]] [[c4]] |
| 11 | **`t11`** Build deterministic release catalog and approval overlay | M | — | `t2` | unit: Release catalog binds source payload evidence approval and exact native tuple; integration: Approval overlay leaves qualified application payload byte-identical | [[c1]] [[c2]] [[c3]] |
| 12 | **`t12`** Prepare current installed runtime before each launch | M | — | `t11` | unit: Launch-scoped installed artifact preparation detects replaced launcher or package; integration: Owned async full-runtime probe stays outside input current and rendering hot paths | [[c1]] [[c3]] |
| 13 | **`t13`** Wire qualified production policy composition | M | — | `t9`, `t11`, `t12` | integration: Qualified installed generation enables authoring and unsupported selection stays ordinary before reservation; integration: Postreservation freshness loss retains recovery and cannot ordinary-rerun | [[c1]] [[c2]] [[c3]] |
| 14 | **`t14`** Prove native preservation and crash recovery | M | — | `t8`, `t10`, `t13` | integration: Reached-boundary SIGKILL and I/O matrix retains snapshots and reconciles publication; integration: Cold readers verify exact item mappings and native helper closure | [[c2]] [[c3]] |
| 15 | **`t15`** Prove concurrent import custody and hold release | M | — | `t14` | integration: Competing native profile claims and stale imported actions preserve no-overlap custody; integration: Unknown attempted work never auto-reattaches retries or gains permissions | [[c1]] [[c2]] [[c3]] |
| 16 | **`t16`** Qualify browser recovery and responsiveness | M | — | `t10`, `t13`, `t14`, `t15` | integration: Real browser migration recovery preserves focus IME drafts accessibility and themed icons; smoke: Fresh100-edit40-tab p95 meets100150500ms budgets with runtime probes and holds | [[c3]] [[c4]] |
| 17 | **`t17`** Qualify actual CLI continuation tuples serially | M | — | `t14`, `t16` | live: Serial Claude migrated outcomes and interrupted continuation qualify selected production tuple; live: Serial Codex migrated outcomes and interrupted continuation qualify selected production tuple; live: Serial Vibe migrated outcomes and interrupted continuation qualify selected production tuple | [[c1]] [[c3]] [[c5]] |
| 18 | **`t18`** Verify candidate VSIX in isolated installed Code | M | — | `t16`, `t17` | live: Isolated real installed Code candidate restores migrated chats and explicit holds through restart; smoke: VSIX product manifest and candidate authority cannot activate production | [[c2]] [[c3]] |
| 19 | **`t19`** Freeze qualified build and prepare gated rollout handoff | M | — | `t1`, `t14`, `t16`, `t17`, `t18`, `t15` | smoke: Final affected S001-S004 and rollout case inventory has no unaccepted missing fail skip or cancel; smoke: Final payload evidence and source freeze agree and invalidate on later product changes; smoke: Postapproval overlay install offline handoff and readback gates are explicit and unexecuted before approval | [[c1]] [[c2]] [[c3]] [[c6]] |

### 2.1 TASK-04c4bdff636fc8b9-s1-t1 — Integrate upstream while preserving unrelated work

Capture branch and dirty-work hashes, reconcile origin/v2 on an isolated integration path, resolve chat conflicts and create a distinct --no-ff integration commit before source freeze. Record the user-authorized automatic-tracker deferral under the existing issue.

**Acceptance checks:**
- Unrelated edits remain byte-identical; no reset, blind stash, force-push or unrelated commits.
- Resolved session-lock/render-registry/extension behavior retains Q&A baseline; upstream merge has explicit parents and integration evidence.
- Tracker publication failure is recorded for later reconciliation; no synthetic Define or config disable.

### 2.2 TASK-04c4bdff636fc8b9-s1-t2 — Define generation selection and migration journal

Implement private versioned native generation descriptors, pointer/journal parsing, bounded chunk manifests and actual repo/workspace/profile-derived paths; preserve legacy defaults until explicit migration.

**Acceptance checks:**
- Closed schemas reject forged roots, traversal/symlink ambiguity, unsupported versions, oversized/truncated manifests and mismatched generation receipts.
- Shared repo queue and profile visibility follow the approved layout; corrupt/missing pointer cannot reopen a retired source.
- Journal retains original native source scope/digest vector and does not certify complete historical coverage.

### 2.3 TASK-04c4bdff636fc8b9-s1-t3 — Capture non-repairing legacy sources and reference closure

Discover currently native-visible queue/session/profile/global stores and every referenced asset; take synchronized SQLite snapshots and exact raw file copies without invoking source repair readers.

**Acceptance checks:**
- Snapshots retain queue order/state, heads, drafts, committed rows, checkpoints, orphan/torn/unknown bytes and attachments with count/hash manifests.
- Source drift, unreadable/missing references, symlink ambiguity and conflicting owner claims refuse publication; no source bytes are repaired.
- Cross-repo/profile shared sources retain read-only custody until ownership is explicit.

### 2.4 TASK-04c4bdff636fc8b9-s1-t4 — Stage a genuinely registered destination generation

Create separate native-owned destination with actual birth/host registration, convert only that queue using existing schema4 cutover and import supported records with exact item mappings and held execution state.

**Acceptance checks:**
- Legacy source stays schema3 without fabricated birth; destination uses actual native registration and current ownership.
- Supported immutable rows/decisions/request hashes and logical identities remain exact; transformations preserve original values in receipts.
- Unknown/ambiguous content has verified visible read-only recovery representation or blocks completeness; partial imports never appear complete.
- Destination staging is inaccessible to normal host/provider routing until all t6 holds and publication preconditions are verified.

### 2.5 TASK-04c4bdff636fc8b9-s1-t5 — Preserve attachment custody and historical references

Copy verified blobs into generation-owned attachment storage and implement native exact-reference/content-hash alias resolution for immutable historical rows.

**Acceptance checks:**
- Historical transcript/Q&A bytes remain unchanged; no browser-controlled path resolver is added.
- Fixture attachment reads succeed after source removal, with tampered/missing destination blobs refused.
- Original assets and unresolved alternatives are retained; alias conflicts and outside-root traversal cannot redirect reads.

### 2.6 TASK-04c4bdff636fc8b9-s1-t6 — Enforce transactional imported-work holds

Add private generation/import custody checks to queue claims, retry, restoration, provider association, observer/resume and ordinary/Q&A launch paths before any imported execution becomes visible.

**Acceptance checks:**
- All unfinished imported work initially held; old epoch/PID/handle/grant values remain evidence only.
- Proven-never-started and attempted/uncertain rows stay distinct; FIFO/no-overlap/repo capacity6 remain transactional across profiles.
- Missing queue or failed generation selection never falls through to direct dispatch; maintenance never invokes providers.

### 2.7 TASK-04c4bdff636fc8b9-s1-t7 — Implement ordered source retirement and publication

Under exclusive native maintenance, verify/fsync complete staging before source DML retirement transaction/receipt, then atomically publish and sync active-generation pointer.

**Acceptance checks:**
- Retirement preserves source schema3/application rows and refuses old writers including previously opened connections.
- Stage, source-retirement receipt and pointer bind the same migration/destination identity with explicit durability order.
- Live/unknown writers refuse; no active WAL/SHM replacement, process termination or global MCP/auth mutation.
- Publication refuses any imported unfinished item lacking its durable hold or any incomplete dispatcher guard.

### 2.8 TASK-04c4bdff636fc8b9-s1-t8 — Implement offline resume and bounded abort

Provide installed offline maintenance entrypoint and idempotent journal reconciliation with positive prepublication abort checks and forward-only recovery after retirement/publication/use.

**Acceptance checks:**
- Crash between retirement and pointer publication resumes the same verified destination; missing/conflicting pointer never silently reopens source.
- Abort requires positive no-publication/no-destination-use and unchanged source; cannot overwrite destination writes or remove retained evidence.
- Operator handoff uses exact approved helper and explicit window, including closing this chat; command preparation alone performs no migration.

### 2.9 TASK-04c4bdff636fc8b9-s1-t9 — Route host stores through verified generations

Compose native pointer/receipt selection into extension queue/session/attachment/lock roots; guard restoration and new writers before provider association; retain safe ordinary legacy defaults before migration.

**Acceptance checks:**
- One active generation per repo across profiles; ownership registration precedes writes and retired archives cannot become active merged stores.
- Invalid/missing generation keeps drafts/composer/recovery usable with actionable status and no provider dispatch escape.
- Profile visibility, committed-prefix checks, immutable decisions and independent tool/workflow permissions survive restoration.
- Existing supported born/registered schema4 queues and unmigrated schema3 defaults retain original native verification behavior; no automatic generation downgrade.

### 2.10 TASK-04c4bdff636fc8b9-s1-t10 — Add scoped migration recovery actions and UX

Implement migration projections, unchecked never-started resume selection, separate uncertain delivery recovery, copy/status/forward-resume commands and accessible icon-only themed controls beside the outbox.

**Acceptance checks:**
- Actions bind current generation/migration/revision/selection/action ID and are idempotent; stale/duplicate actions cannot dispatch twice.
- Only verified selected never-started holds may release; uncertain resend needs separate warning/confirmation; skip/copy/fresh-chat remain available without inheriting grants.
- Composer typing, IME, focus, drafts and keyboard navigation survive refresh; mocks and actual layout remain aligned.

### 2.11 TASK-04c4bdff636fc8b9-s1-t11 — Build deterministic release catalog and approval overlay

Define closed release catalog/manifests binding qualified application payload/source/evidence/native tuple to current rollout BUILD approval; separate deterministic postapproval metadata from immutable application bytes.

**Acceptance checks:**
- Workspace/model/config data cannot manufacture qualification or approval; modified payload/evidence/build revision/runtime tuple disables authoring.
- Generator supports preapproval candidate verification and postapproval overlay without changing qualified application payload; product boundary includes generated executable assets.
- Private evidence has bounded retention/manifests and no chat/answer bodies in logs; no approval/install hash cycle.

### 2.12 TASK-04c4bdff636fc8b9-s1-t12 — Prepare current installed runtime before each launch

Implement owned asynchronous launcher/executable/interpreted-package hashing and exact provider/model/effort/permission tuple preparation; synchronous readiness consumes scoped identity/invalidation checks.

**Acceptance checks:**
- Every actual launch rechecks preparation scope and detects replaced launchers/packages/path identity; --version-only and cross-launch stale caches cannot qualify.
- Full hashing/probes stay off typing and synchronous current() paths; failures retain current producer recovery after reservation.
- No atomic external-filesystem immutability or native tool allowlist guarantee is invented; existing independent permissions remain intact.

### 2.13 TASK-04c4bdff636fc8b9-s1-t13 — Wire qualified production policy composition

Replace unconditional disabled policy with trusted installed-release policy and verified current generation/native readiness; retain disabled defaults for unqualified production selections.

**Acceptance checks:**
- Exact qualified installed tuple enables authoring only with writable physical capability and current approved release evidence.
- Unsupported selection before reservation continues ordinary chat; postreservation mismatch preserves producer barrier/recovery without ordinary rerun.
- Test candidate authority is isolated from production and cannot activate a real install or existing user store.

### 2.14 TASK-04c4bdff636fc8b9-s1-t14 — Prove native preservation and crash recovery

Extend owned SQLite/filesystem/PID-namespace crash qualification to every backup/copy/retirement/pointer/fsync transition using disposable sources.

**Acceptance checks:**
- Reached-point crash/I/O manifests and cold readers prove retained data/attachment custody, truthful provenance, held execution and forward recovery at every declared boundary.
- Every helper/child has owner evidence and verified closure; test cleanup cannot delete recovery evidence or touch production queues.

### 2.15 TASK-04c4bdff636fc8b9-s1-t15 — Prove concurrent import custody and hold release

Exercise actual concurrent profiles/windows and all dispatch entrypoints against native migration fixtures, independently of durability crash coverage.

**Acceptance checks:**
- Concurrent claims preserve FIFO, capacity6 and no overlap; imported held work cannot associate, reattach, observe or spawn through ordinary/retry/review/Q&A paths.
- Stale/duplicate generation-revision actions, corrected selection, unknown processing and timeout retries retain receipts without blind resend or inherited authority.
- Test source and destination drift, older writers and recovered/fresh contexts; owned children close and production data remains untouched.

### 2.16 TASK-04c4bdff636fc8b9-s1-t16 — Qualify browser recovery and responsiveness

Run actual nonce/CSP/theme browser-host integration over native destination fixtures for migration UX, held work and runtime preparation interference.

**Acceptance checks:**
- Assert actual browser interactions for restore/resume/uncertainty/IME/focus/draft retention and icon-only accessible monochrome controls.
- Fresh bounded-history100-edit/40-tab measurements meet p95 input100ms/tab150ms/full-host-to-ack500ms including holds/probe activity, or require fresh explicit human acceptance.
- Old S004503.7627ms exact-run acceptance cannot waive a new result; canceled/missing evidence is not a pass.

### 2.17 TASK-04c4bdff636fc8b9-s1-t17 — Qualify actual CLI continuation tuples serially

Extend native provider matrix/harness to current selected Claude/Codex/Vibe production tuples and migrated outcomes/recovery, running provider calls serially.

**Acceptance checks:**
- Record exact runtime source/payload/model/effort/permissions and native contexts for Submit/Reject/Cancel/correction and interrupted restart/skip/retry.
- Verify independent permission behavior, no unknown auto-reattach/resend, actual native outcome receipts and child closure.
- Unavailable/changed tuple is unqualified and authoring stays disabled; skipped or synthetic native evidence cannot count as production qualification.

### 2.18 TASK-04c4bdff636fc8b9-s1-t18 — Verify candidate VSIX in isolated installed Code

Build/package candidate from final integrated sources and test in real isolated VS Code user-data/extensions profiles against disposable migrated fixture data, with production activation unavailable preapproval.

**Acceptance checks:**
- Real installed candidate restores chats/drafts/attachments/queues through restart, observes explicit hold actions and current native tuples.
- Record exact Code/platform/version/VSIX/application-payload identity and owned process closure; browser-only tests cannot substitute for unavailable GUI.
- Any product/source/generator change invalidates affected qualification and requires fresh evidence before freeze.

### 2.19 TASK-04c4bdff636fc8b9-s1-t19 — Freeze qualified build and prepare gated rollout handoff

Run final affected predecessor/new case inventory, builds/typechecks/bundle/browser-boundary checks and critical self-review; prepare evidence-bound BUILD for human approval and exact postapproval release/install/offline/readback runbook.

**Acceptance checks:**
- Every required S001-S004 affected/new case is present with no unaccepted fail/skip/missing/cancel; final source/payload/native tuple/evidence manifests agree.
- Self-review findings resolved; human BUILD approval remains pending until presented through registered tools; no installation or real migration is falsely reported as completed.
- Runbook gates deterministic approval overlay on actual BUILD approval, verifies unchanged product bytes and exact install, requires operator offline migration, then real postinstall counts/hashes/no-dispatch/UX/native readback before activation success; preserve originals and forward recovery.
- Pending remote publication/tracker attachments are recorded under user-authorized workaround and reconciled only after actual push; no fake remote links.
- Release install/migration/production readback remain explicitly unexecuted operational gates at BUILD approval; any subsequent application-payload/source/generator change invalidates affected qualification.

## 3. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| release catalogs require exact payload source evidence approval and native tuple bindings | `t11` |
| migration receipts and imported holds reject stale forged and conflicting commands | `t2`, `t6`, `t10`, `t15` |
| runtime preparations invalidate on installed artifact scope changes without enabling from version alone | `t12`, `t13` |
| legacy migration preserves every source chat draft queue row attachment and immutable decision | `t3`, `t4`, `t5`, `t14` |
| legacy import never fabricates historical birth or adopts old execution and permission authority | `t4`, `t6`, `t15` |
| native migration crashes reconcile source retirement and generation publication without loss or replay | `t7`, `t8`, `t14` |
| generation routing and imported holds preserve same-session FIFO cross-profile capacity and independent recovery | `t6`, `t9`, `t15` |
| real browser migration recovery preserves composer drafts IME focus and explicit resume intent | `t10`, `t16` |
| owned runtime probing keeps typing responsive while every actual launch rechecks qualification | `t12`, `t16` |
| Claude Codex and Vibe deliver migrated Q&A outcomes and explicit recovery only in their verified native contexts | `t17` |
| isolated installed VS Code candidate restores migrated chats and preserves queued messages through restart | `t18` |
| final merged rollout sources retain all required predecessor cases and approved companion renderings | `t1`, `t14`, `t15`, `t16`, `t17`, `t18`, `t19` |
| qualified VSIX payload matches the approved product manifest and activation approval overlay | `t11`, `t18`, `t19` |

## 4. References

- **[[c1]]** `prior-artifact` `docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/LLD.md#3-contract-details` — "Approved r2 contractDetails, dataModelChanges and errorPaths: native generation, physical ownership, imported holds, catalog and launch guards."
- **[[c2]]** `prior-artifact` `docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/LLD.md#8-migration`
- **[[c3]]** `prior-artifact` `docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/LLD.md#7-test-strategy`
- **[[c4]]** `prior-artifact` `docs/standalone/activate-qualified-structured-q-vs-code-E2026122004c4bdff/S001/LLD.md#10-ux`
- **[[c5]]** `prior-artifact` `docs/epics/present-structured-q-chat-E20261206dd79c329/S004/BUILD.md`
- **[[c6]]** `prior-artifact` `docs/standalone/support-issue-anchored-bugfix-roots-automatic-E20261121467db7a3/ISSUE.md` — "Consolidated automatic tracker hook defect; user authorized proceeding around its publication failure on 2026-12-20. Workaround does not waive human approvals, team/integrity gates or change approved "
