# Runtime fixture ownership route audit — checkpoint

This bounded source audit now has per-file dispositions in
`ownership-file-dispositions.json`; current full scoped regression passed at a6e69e03 (341/341 across67files). AST call names and `captureReferences` are
discovery heuristics: neither proves ownership, resource closure or coverage.
The inventory misses helpers with only imports/dynamic source strings, so these
routes are also inspected explicitly.

| Route | Original authority and teardown | Current evidence / limit |
| --- | --- | --- |
| `_owned-runtime-home.ts` | Creates a new child with `mkdtemp`, captures dev/ino/uid, retains original children and resource promises; nofollow whole-tree preflight precedes directory-only write restoration and non-recursive disposal. Unknown entries, changed roots and closure failures retain the home. | The current full run passed all16ownership cases, including5new pair cases. An explicit parent is a container for a fresh child, never an adopted home. |
| `_runtime-fixture.ts`, `_private-runtime-test.ts` | Exact running Node is borrowed without cleanup ownership; alternate Node and complete SDK extraction use new captured homes. Original extractors close; source-program consumers must complete successfully after draining nested owned work. Independent `finally` clauses await SDK cleanup. | Allocation and selected real consumer cases passed. Source-controlled success is only a wrapper contract, not arbitrary process-exit proof. |
| `_official-runtime-input.ts`, `_runtime-profile-fixture.ts` | Shared official input cache is verified read-only when present; original HTTP operations and exclusive new file descriptors close before publication. Invalid existing files/directories remain untouched. | Three cache tests passed, including original HTTP-close barrier and exclusive-create race. Cache is outside disposable runtime ownership. |
| `_manager-fixture.ts` and awaited callers | Fresh own root or explicit borrowed existing home; native controller initialization always closes its original store, allocation failure awaits owned-root cleanup. Borrowing confers no delete authority. | Native initialization ENOSPC fault passed. Synchronous wrappers and MJS callers were converted to await the constructor. |
| `_ollama-fixture.ts`, dependency detection fixture | Fresh captured home, original private HTTP server close event plus callback, tracked runtime response closure, constructor failure cleanup. This is isolated test input, not host Ollama. | Constructor ENOSPC cases passed. Nested caller failure must still preserve the outer original owner. |
| `_dev-runtime-fixture.ts`, `_installed-control-fixture.ts`, `_dev-fixture-links.ts` | Caller supplies original outer capture; product controller owns acquisition. Unknown transport URLs refuse. Child programs borrow parent-owned test homes; known fixture links are declared only after closed work, without following/chmodding targets. | Parent-program source/actual closure and the common final preflight both matter; an import alone is not proof. |
| `installed-dev`, `dev-manager`, `dev-recovery` and their MJS drivers | Common complete SDK outside the primary captured home; both original owners observe the source program and independently clean up. Drivers preserve manager/worker protocol behavior. | The complete installed/dev/manager/recovery files passed in the current67-file regression. |
| bootstrap, publisher, bundle, dev source/payload/worker and qualification test drivers | Fresh captured roots own copies/publications. Original child handles and controlled program completion are retained; direct negative/cancelled bootstrap commands use original-group closure, not an inappropriate success-only wrapper. Captured original server/stream/file close barriers cover injected uncertainty. | Real staged helper, native publication, Mac foreground signals and containment selections passed. The full67-file scoped regression passed; current VM qualification remains T10. |
| `dev-toolchain.test.ts` | Deliberate corruption restores bytes only after validated original completion and group closure. Unexpected completion retains the home and prevents later reuse/mutation. | The complete dev-toolchain file passed in the current source-pinned regression. |
| `dev-worker` deliberately unregistered actor | Worker fixture keeps the original child handle outside its framework scope, observes that close remains unconfirmed at framework completion, then explicitly releases/waits for actual original close and group disposal. Parent no longer treats a file marker as deletion authority. | The complete dev-worker file passed in the current regression, including the final diagnostic-field rename. |
| `ollama-close-uncertain` recovery driver | Parent creates/captures outer root before spawn; child creates a fresh nested fixture. Original child exit closes the intentionally unclosed native descriptor before recovery and parent captured disposal. IPC-reported paths never authorize cleanup. | Both actual fault phases passed in `e8b05dfc-b858-4764-b6c9-c945c95534c5`. |
| `_proc.ts`, `scripts/test-harness/process.mjs` | Reserve admission marker before detached spawn; original command log closes on admission failure. Confirmed group disposal is terminal for that retained handle, avoiding repeated addressing after release. Partial admission/evidence errors retain the run. | Pre-spawn ENOSPC/log-FD tests passed; All22direct controller cases across five files passed; original raw TAP and invocation are retained in controller/. |
| `scripts/qualify-runtime-foundation.mjs` | New captured inner home under retained evidence root; original scope/resource handles govern final disposal. Orchestrator and loaded control stay outside. Actual native publication fault/fresh-controller finalization, strict canonical reverify and original worker closure precede cleanup. | Setup-failure containment passed. Current full live macOS/Linux results are T10, not supplied by these source checks. |
| Product runtime acquisition/publication and publisher runtime context | Existing native controller/stage proof governs product roots. Publisher cache deliberately remains outside candidate cleanup; an isolated fixture's outer capture may own that test cache. Do not introduce test cleanup into product/global stores. | T1–T8 registered evidence retains exact prior source pins. The current full67-file regression passed; native evidence remains separately T10-owned. |
| Parser/archive/controller/location/harness scratch | Ordinary unsealed archive/payload/metadata roots without a copied Node profile are distinct from protected runtime homes. Their local recursive scratch cleanup is not evidence of a sealed-runtime cleanup bypass. A `privateRuntimeTest` SDK is owned separately. | Explicit scope exclusion; does not claim a universal rewrite of ordinary scratch cleanup. |

Intentional unknown-resource, foreign/replaced-root, symlink and failed-program
negative cases retain their roots. Retention is part of their assertion; old
roots cannot be adopted later using PID absence, age or a serialized result.

The unchanged approved LLD8 companions were checked by extracting Mermaid source
from their document `<pre>` elements: ER cardinality/ownership, publication and
helper-exit ordering, and resolver/SDK/fixture boundaries agree with this scope.
Browser rendering was **not verified**: no Playwright runtime is installed, and
screen recording/computer-use was avoided because it disrupts the user's UTM
keyboard. This is a rendering evidence limit, not a rendering-pass claim.

The per-file record covers the 111-file allocation/copy/publication inventory
and 15 supplementary helper/child-program modules. Each source hash was checked
after the final known-link corrections. This is source-route evidence, not
execution or native qualification. The final audit declared two deliberate test
symlinks and added identity-checked removal of one deliberate hardlink alias;
unknown links and undeclared multiply-linked entries still fail the common preflight. The later full regression exposed esbuild's POSIX two-name optimization; the correction explicitly captures only closed-fixture internal pairs, rechecks both original names/exact link count before directory chmod, and unlinks with counts two then one. Canonical product runtime policy still rejects every hardlink. No retained failed root is adopted.

The interrupted run `71b84e75-f05f-42ec-aec0-e29249392c95` did not confirm one
nested fixture closure. Its original checkout/lease and fixture are preserved;
no recovery, PID-based proof or old-root adoption was attempted. Subsequent work
uses registered worktree `../insrc-installer-t9-recovery`, branch
`installer-t9-recovery`, with re-admission of the same existing T9.

Current full-scope and controller evidence is attached. Registered T9 validation
passed in BUILD36 / TESTS36. T10 native evidence remains required before final
Story BUILD approval; no historical T10 row is treated as current execution.


The full original sweep at `756176a85` completed all 67 files: 332 passed,
four failed, zero skipped/cancelled, with confirmed owned-group cleanup and no
remaining checkout actor markers. Raw original TAP and disposal journals are in
`surrounding/4fb9c24b-838d-4a3d-9c13-262fbcd5fad0/`. The four genuine failures
are preserved in `four-failure-correction/`: esbuild internal hardlinks at dev
fixture disposal; omitted lstat import in a negative fixture, now eliminated by
shared pair disposal; a 700ms readiness test clock consumed by runtime
verification before admission; and a source guard still reading the terminal
wrapper after implementation moved to terminal-main. These are existing T9
integration corrections, not new per-finding issues. Actual published-control
execution and dev/native functional probes passed; that does not turn their
failing whole-file outcomes into passes.

Seven test/helper source files were corrected only after that original run
closed and released its lease. Focused execution passed25selected cases across5files with confirmed original actor closure. The
42-file TypeScript comparison against T9's starting source introduces no new
diagnostics; its 25 pre-existing test/declaration diagnostics remain recorded,
so no fully type-clean test-tree claim is made. The existing unused StopTarget
reference predates this task. Canonical application typecheck, the current committed-source341-case regression,
all22direct controller cases, and registered T9 validation passed. Current native
macOS/Linux execution is still T10-owned and pending.
