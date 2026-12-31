# AGENTS.md — insrc backend

Standalone backend for the insrc code-knowledge system. Split from
[`insors-ai/insrc-ide`](https://github.com/insors-ai/insrc-ide) on
2026-07-14. The insrc-ide fork is deprecated (user clarification,
2026-10-29). Current IDE clients are `vscode-plugin/` and `jetbrains-plugin/`
in this repository; both consume the daemon through IPC.

## Project principles

- **Accuracy is primary; cost is the least priority.** When choosing between an accurate-but-expensive path (more LLM calls, bigger context, slower pipeline) and a cheap-but-lossy one, choose accuracy. The system's value is correctness, not throughput. Cost optimizations are valid only when they preserve accuracy; otherwise the cheap path is the wrong path. **Where this is enforced:** the per-role model tiering (see [`docs/daemon.md#model-tiering`](docs/daemon.md)) applies this principle concretely — accuracy governs the **critical** roles (design, review, build, validate), which the `coreFloor` guarantees are never served below the high tier, while **peripheral** roles (classification, narrow probes, tracker rendering, summaries) may trade capability for cost and speed on cheaper local models. Cost is traded only on roles where a weaker model does not erode correctness.
- **No direct cloud REST calls from our process.** Cloud LLM access happens through the locally-installed `claude`, `codex` and `vibe` CLI binaries (via `CliProvider`). Auth + quota stay with the user's CLI sessions. Direct REST providers to Anthropic / OpenAI / Gemini / Mistral must not be reintroduced.

## What lives here

- Indexer (tree-sitter parsing, manifest resolution, embedding generation)
- Daemon core (IPC, repo registry, queue, lifecycle, file-watcher)
- Storage (LMDB graph + Lance vectors, DuckDB query engine for data drivers)
- Built-in tools (~110 capability wrappers: file/git/shell/http/web/gh/k8s/pkg/ssh/test/notify/search/graph/db/data/code/cloud)
- `CliProvider` (`claude` + `codex` + `vibe` CLI subprocess wrapper, structured-output aware)
- `OllamaProvider` (local LLM + embeddings)
- Analyze framework (`insrc_analyze` + `insrc_analyze_step` MCP tools; 20 exploration recipes; context builder)
- Workflow framework (`define` → `design.epic` → `design.story` → `tracker` chain; `insrc_workflow_step` MCP tool)
- `insrc` interactive CLI — a full-screen ink (React) TUI with Daemon /
  Repos / Workflows / Setup panes (replaced the old commander subcommands)

The live IDE clients are the standalone VS Code extension (`vscode-plugin/`)
and JetBrains plugin (`jetbrains-plugin/`). Keep their daemon IPC method names
and payload shapes aligned with this backend. Do not add work, compatibility
requirements or release gates for the deprecated insrc-ide fork.


## Tech stack

- **Language**: TypeScript (strict mode, ESM-only via `"type": "module"`)
- **Runtime**: Installed source daemons use the verified release-owned Node 22.22.1 distribution and matching npm; signed managed releases retain their authenticated `tools/node`. Explicit development/test sessions use Node 22.22.1 or newer within Node 22 with `tsx`. Native headers stay pinned in `.npmrc`; target enablement requires recorded native qualification.
- **Module system**: NodeNext (`"module": "nodenext"` in tsconfig)
- **Databases**: LMDB via `lmdb-js` (embedded KV; substrate for the custom graph layer in `db/graph/`), LanceDB (embedded vector DB; entity embeddings + ANN search), DuckDB via `@duckdb/node-api` (in-memory query engine *only* — backs the data-driver `db_file_*` tools; **not** used for persistent storage)
- **Parsing**: tree-sitter (TypeScript, Python, Go, Java, Scala)
- **LLM providers**: Ollama (local — `qwen3.6:35b-a3b` analyzer/shaper core + `qwen3-embedding:0.6b` embeddings) + `CliProvider`. Cloud auth is delegated to the CLI's OAuth session — no API keys stored on our side.
- **Logging**: pino + pino-pretty (CLI) + pino-roll (file rotation)
- **CLI**: ink + react — the `insrc` CLI is a full-screen interactive TUI (no commander/subcommands)
- **HTTP**: undici

## Project structure

```
src/
  shared/          Core types, paths, logger
    types.ts       Entity / Relation / LLMProvider / Tool / etc.
    paths.ts       ~/.insrc/ directory layout
    logger.ts      pino-based logging
  indexer/         Tree-sitter parsing + graph construction
  db/              Storage (LMDB graph + Lance vectors + DuckDB pool)
    graph/         Custom LMDB-backed graph layer (store, keys, codec, edges, traversal)
    lance/         LanceDB tables (entity-vec, session-vec, turn-vec, artifact-vec, config-vec, ...)
  daemon/          Background daemon process
    index.ts       Entry point + IPC handler registry
    server.ts      Unix-socket JSON-RPC server
    tools/         Tool registry + executor + ~110 built-in capability wrappers
  config/          On-disk config store + templates + feedback
  agent/
    providers/
      ollama.ts            Local provider (LLM + embeddings)
      cli-provider.ts      Subprocess wrapper for claude + codex + vibe CLI binaries
      structured-output.ts ajv + retry helpers
  analyze/         Analyze framework (20 exploration recipes, decomposer, synthesizer, context builder)
  workflow/        Workflow framework (define, design.epic, design.story, tracker, amendments, gates)
  mcp/             MCP servers (insrc_analyze_step, insrc_workflow_step)
  cli/             `insrc` interactive TUI (ink): panes/ services/ hooks/ ui/
  bin/             Executable entrypoints
  prompts/         Shaper / analyze / workflow prompt templates
  assets/          Non-TS runtime resources (shipped by copy-assets.mjs)
```

The daemon binary the IDE spawns is `out/daemon/index.js`. The MCP
binary registered with Claude Code / Codex is `out/bin/insrc-mcp.js`.

## Build and run

```bash
npm install                           # installs runtime + dev deps
npm run build                         # tsc + copy-assets.mjs
npm test   # full test sweep
```

Fast subsets for iteration:

```bash
npm test -- 'src/workflow/**/*.test.ts' 'src/mcp/**/*.test.ts'
npm test -- 'src/db/**/*.test.ts'                                # LMDB / Lance / graph
npm test -- 'src/analyze/**/*.test.ts'                           # analyze framework
```

Use Node 22.22.1 or newer within Node 22. The test coordinator builds once,
owns its child processes, and bounds each test file. See [testing](docs/testing.md)
for selectors, budgets, controller checks, logs, and blocked-run recovery.

Live-service tests gate behind env vars (`INSRC_LIVE_TESTS=1` for Ollama /
CliProvider suites) and skip cleanly when unset.

## Code conventions

### Imports

- Always use `.js` extension in import paths (NodeNext resolution requires it even for `.ts` files)
- Use `import type` for type-only imports (`verbatimModuleSyntax` is enabled)
- Shared types come from `../shared/types.js` — never import SDK types directly into application logic

### TypeScript strictness

- `strict: true` with `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`
- Optional properties use `| undefined` explicitly (e.g., `tools?: ToolDefinition[] | undefined`)
- Index access results are `T | undefined` — always handle the undefined case

### Logging

- Use `getLogger('module-name')` from `../shared/logger.js` — never use `console.log`
- Log levels: `INSRC_LOG_LEVEL` env var (default: `info`)

### LLM provider abstraction

- All LLM interaction goes through the `LLMProvider` interface in `shared/types.ts`
- Two implementations: `OllamaProvider` (local) and `CliProvider` (subprocess wrapper for claude + codex + vibe)
- Never `Promise.all` anything that reaches an LLM provider (cloud or local Ollama embed / complete); always serial `for...of` with sequential awaits.
  - The daemon's index queue has an index lane and a document-summary lane (`src/daemon/queue.ts`, Story b94cf2c9). The summary lane yields to code work: it starts a summary only while the index lane is idle (Story 0f0e4f45, after measured contention on 2026-10-17), so the two reach Ollama together only for the one summary already in progress when code work arrives.

### Entity IDs

- Deterministic: `SHA256(repo + file + kind + name)`, hex-32

### IPC

- Daemon communicates via JSON-RPC over Unix socket at `~/.insrc/daemon.sock`
- CLI / MCP / workbench never opens LMDB or LanceDB directly — always goes through daemon IPC

## Key architectural rules

1. **Daemon owns all DB access** — CLI, MCP, and the IDE workbench communicate via IPC only.
2. **Local-first** — Ollama is always available (embeddings are local-only). Cloud LLM access goes through `CliProvider` (claude + codex CLI subprocesses); no direct REST.
3. **Dependency-closure scoping** — graph searches span only the transitive `DEPENDS_ON` closure of the active repo.
4. **Graph + vector** — structural queries use the LMDB graph layer's typed JS API (`findCallers / findCallees / outNeighbors / inNeighbors / transitiveClosure / unreachable`); semantic queries use LanceDB ANN. No Cypher / GQL / SQL exposed for graph traversal.
5. **No raw file dumps** — context is always structured entity summaries + relations from the graph.
6. **Repo registry is the contract** — workspace registry membership is established exclusively via the `repo.add` IPC. The storage layer never auto-allocates registry rows; an `Entity` whose `repo` path isn't registered fails the upsert with `UnregisteredRepoError`. See [`docs/plans/repo-registry-strict-contract.md`](docs/plans/repo-registry-strict-contract.md).
7. **Prompt structure: structural reference goes trailing.** Schemas / catalogs / manifests belong at the tail of the prompt, not the middle — recency-weighted attention (especially on the local `qwen3.6:35b-a3b` shaper) hallucinates against mid-prompt structural info.

## Design documents

- [`design/indexer.html`](design/indexer.html) — indexer architecture
- [`design/analyze-framework.md`](design/analyze-framework.md) — analyze framework overall
- [`design/analyze-context-builder.md`](design/analyze-context-builder.md) — context builder
- [`design/analyze-plan-builder.md`](design/analyze-plan-builder.md) — plan builder
- [`docs/plans/storage-migration-lmdb-lance.md`](docs/plans/storage-migration-lmdb-lance.md) — storage substrate
- [`docs/plans/graph-storage-lmdb.md`](docs/plans/graph-storage-lmdb.md) — graph layer
- [`docs/plans/repo-registry-strict-contract.md`](docs/plans/repo-registry-strict-contract.md) — repo registry contract
- [`docs/plans/tools.md`](docs/plans/tools.md) — tool registry + ~110 built-ins
- [`docs/plans/meta-workflow-framework.md`](docs/plans/meta-workflow-framework.md) — workflow framework
- [`docs/workflow.md`](docs/workflow.md) — workflow user guide
- [`docs/daemon.md`](docs/daemon.md) — daemon usage guide

<!-- insrc:steering:start -->
## insrc — front door (insrc MCP server)

### Hard gates — never skipped, whatever the host agent

These apply to every agent (Claude Code, Codex, Vibe, …) working in this repo.
If a gate cannot be satisfied, stop and ask the user — do not improvise around it.

1. **Approval is a human gate.** Never call `insrc_workflow_approve` unless the
   user gave an explicit in-chat yes in the same turn, for the specific artifact:
   the yes names the artifact id/path, or answers "yes" to the summary you just
   presented after `insrc_present`. A blanket "approve all" covers ONLY the
   artifacts you declared with `insrc_present` in that same turn — list them.
   Never batch-approve via `{ epicHash }` without naming each artifact and
   getting a yes for that batch. Never approve via raw daemon IPC/socket —
   only through the registered `insrc_workflow_approve` MCP tool.
2. **Present before you ask.** `insrc_present` must report every declared name
   as `presented` before you ask for approval. If it errors, or any name comes
   back `notPending`, correct the name and call again; if it cannot succeed,
   STOP and tell the user — do not approve anything that was not presented.
3. **Automated reviews are unavailable.** Design and code review endpoints raise an exception stating they are being rewritten. Validate changes and report self-check evidence; keep human artifact approval.
4. **Never patch off-ledger.** Every feature and every defect goes through
   triage → tracked artifact → approval → build → validate → approve. No direct
   commits that implement tracked work without the chain's records.
5. **Workflows run only via `insrc_workflow_step`**, turn-by-turn, preserving
   the opaque `state` token. Never `insrc_workflow_run`, never raw IPC.
6. **If `insrc_schema` / `insrc_guide` / `insrc_present` are unavailable or
   error, do not improvise their content from memory — say so and ask the user.**

This is the SKELETON. It names every insrc surface and routes an intent to the
right one; it does NOT inline each workflow's full procedure. Two on-demand
lookups carry the detail so this block can stay small:

- **`insrc_schema`** — the exact INPUT SHAPE of any insrc_* tool (and, for a
  multi-turn tool, its accepted `phase` set). Call it before you emit a call
  whose argument shape you are unsure of, instead of guessing.
- **`insrc_guide`** — a workflow's full STEP-BY-STEP PROCEDURE. Call
  `insrc_guide({ workflow })` before running a workflow you don't have fresh in
  context, with one of: `define`, `design.epic`, `design.story`, `plan`,
  `build`, `review`, `code-review`, `brainstorm`, `bugfix`, `tracker`, `triage`.
  Omit `workflow` to get the list of keys back.

**Schema-first rule:** call `insrc_schema` before emitting any insrc_* call whose
shape (fields, or the `phase` you're in) you are not certain of. Don't hand-shape
a call from memory when the contract is one lookup away.

### Front-door decision tree (intent → surface)

- **Finding things in the codebase — your own tools or the analyzer?** Ask:
  *could a text match alone give a wrong or incomplete answer?*
  - **No → use your own tools** (`Grep` / `Glob` / `Read`). The answer is
    whether or where some text occurs: "does this code use file IO?", "where is
    this config key read?", "which files mention X?", "show me this function".
  - **Yes → use the analyzer**: `insrc_analyze_step` (multi-turn, in-session,
    preferred) or `insrc_analyze` (one-shot, Ollama). The answer depends on
    relationships or meaning that text matching can't see: "where is this
    module used, and what depends on it?", "what breaks if I change this?",
    "does the code follow this documented rule?", "does the codebase already do
    X?", "how does X work?", "what are the conventions here?".
  - A task often needs both: analyze to understand the area, then search and
    read to work in it. Don't run the analyzer for a lookup, and don't answer a
    relationship question from a text match alone.
  - For "where is X used", also grep for the name and report any call site the
    analyzer missed — its call graph can be incomplete.
  - **Send a structured `request`, not just the prompt.** Read the user's prompt
    yourself and decide what it is about, then call `insrc_analyze_step` (or
    `insrc_analyze`) with `request: { question, scopeRef: { kind, value },
    target?, sizeHint?, context? }`. `scopeRef` names what to analyse: a
    module or file as an ABSOLUTE path, a symbol as
    `<absolute file path>#<entity name>` (a bare name is not accepted), or the repo; use
    `workspace` only when the prompt names no area. Put background the user
    gave that bears on the answer in `context` (it never decides the scope).
    The daemon checks the scope against the repository and answers
    `scope-not-found` or `scope-repo-mismatch` rather than guessing. A
    `focus`-only call still works and analyses the whole workspace.
- **Draw / diagram / document / map the code** (a self-contained HTML doc from
  the graph) → `insrc_docgen`. For PROPOSED designs, use the workflow
  artifact definitions below; docgen describes existing code, not a future model.
- **Build / add / implement a feature** → do NOT hand-pick a stage and do NOT
  just start editing. Route it: `brainstorm` (if the idea is rough) →
  `insrc_triage` (sizes + routes) → the routed workflow → present → approve →
  build → validate → human approval → complete. Every feature, big or small, is tracked. See
  `insrc_guide({ workflow: 'triage' })` for the routing table. For a later Story
  of an Epic, the first activity of its design.story, plan and build is a
  complete impact analysis of what the Epic has already built (see those guides).
- **Fix a bug / defect** → same front door: `insrc_triage` classifies it
  `bugfix` (magnitude `small` or `sized`) and routes to the `issue` stage — a
  defect gets tracked exactly like a feature, never patched off-ledger. Small →
  issue → build; sized → issue → design.story → plan → build. On the approval of
  the tracked `issue`, the bugfix chain auto-advances to its next stage. See
  `insrc_guide({ workflow: 'bugfix' })`.
- **Produce a design artifact / decision / tracker push** (Epic, HLD, LLD,
  GitHub) → drive the workflow chain turn-by-turn with `insrc_workflow_step`.
  See the matching `insrc_guide` key.
- **The exact shape of a call** → `insrc_schema`.
- **A workflow's full procedure** → `insrc_guide({ workflow })`.

### Tool catalog (all registered insrc_* MCP tools)

Call `insrc_schema({ tool })` for any tool's exact input shape (add `phase` for
a multi-turn tool). Call `insrc_guide({ workflow })` for a workflow's procedure.

| Tool | Purpose |
|------|---------|
| `insrc_analyze` | One-shot 7-layer context bundle for a codebase question (Ollama pipeline). |
| `insrc_analyze_step` | Multi-turn context bundle — same queries, reasoning stays in-session (preferred). |
| `insrc_docgen` | Generate a self-contained offline HTML doc/diagram from the code graph. |
| `insrc_triage` | Size a feature request and return a pre-filled `nextCall` routing it to a start stage. |
| `insrc_workflow_step` | Drive one tracked workflow turn (define / design.epic / design.story / plan / brainstorm / tracker). **This is the ONLY supported way to run a workflow — always drive it turn-by-turn in-session.** |
| `insrc_workflow_run` | Daemon-side async run (START → POLL). **NOT recommended — do not use.** The async poll/handoff can stall in a resolution loop and error out on completion; drive workflows with `insrc_workflow_step` instead. |
| `insrc_build_step` | Drive the build stage (`implement` → `validate`) that turns an approved LLD/plan into code. |
| `insrc_review_step` | Retained endpoint; fails immediately: design review is being rewritten. |
| `insrc_code_review_step` | Retained endpoint; fails immediately: code review is being rewritten. |
| `insrc_security_review_step` | Run a dedicated two-round, dependency-advisory-aware security review over given targets; pauses with `confirm_wait` on a stale index. |
| `insrc_workflow_approve` | Approve a pending artifact by `artifactPath` (or `epicHash` to batch) — only on the user's explicit yes. |
| `insrc_workflow_correct` | Repair ONE lifecycle-managed artifact's stale `revision.contentHash` via the governed `'correct'` operation — only after `insrc_present` has opened it and the user gave an explicit in-chat yes naming this correction. Returns the artifact to `draft` (any stale approval/review no longer covers unverified content) rather than preserving it. |
| `insrc_workflow_end` | End ONE open record (draft, pending-review or rejected) as withdrawn (with a reason) or superseded (naming its replacement) — only after `insrc_present` has opened it and the user gave an explicit in-chat yes naming this end. Pass the record's `headDigests` entry as `expectedHeadHash`. Nothing follows an end. |
| `insrc_workflow_resume` | Start the bugfix chain of an ISSUE approved with `defer` — only after `insrc_present` has opened it and the user gave an explicit in-chat yes to resume. Pass its `headDigests` entry as `expectedHeadHash`; returns the chain's `nextCall`. |
| `insrc_workflow_revise` | Revise ONE authored record (Define, HLD, LLD, PLAN, ISSUE, extension, spec) with its complete new body and a reason — only after `insrc_present` has opened it and the user gave an explicit in-chat yes naming this revision. Pass its `headDigests` entry (a draft) or `revisionDigests` entry (an approved record, listed in `revisable`) as `expectedHeadHash`. Returns the record to `draft` with a new revision; it never approves. |
| `insrc_workflow_ack_drift` | Accept ONE design record's drift flag (a later approved amendment, build deviation or bugfix changed what it says) with a reason — only after `insrc_present` has opened it and the user gave an explicit in-chat yes naming this acknowledgement. Pass its `headDigests`, `revisionDigests` or `driftDigests` entry as `expectedHeadHash`. Status and content stay as they are; revise the record instead to bring it up to date. |
| `insrc_definition_note` | Propose ONE note rewording or retiring a constraint or acceptance criterion of an approved Epic definition, with a reason. It writes a pending amendment and never approves: declare it with `insrc_present` and approve it with `insrc_workflow_approve` only on the user's explicit in-chat yes. The stored definition text never changes. |
| `insrc_present` | Declare the documents (artifact ids or repo-relative paths) you are asking the user to review, so the chat opens them — call it before asking for approval. A CLI agent declares its `invoker` (`cli-claude` / `cli-codex` / `cli-vibe`) and `mode` (`desktop` / `remote`) and presents each entry per its `presentationHint`. |
| `insrc_temp_resolve` | Resolve the managed temp root and hash of a registered checkout. |
| `insrc_temp_readiness` | Check managed temp support and checkout admission without creating files. |
| `insrc_temp_allocate` | Allocate a classified managed temp entry and renewable lease for the checkout. |
| `insrc_temp_renew` | Renew the current verified owner's temp lease. |
| `insrc_temp_prepare_launch` | Reserve an owned supervised launch before the child starts. |
| `insrc_temp_run_launch` | Ask the host to approve the exact command and run it under the prepared reservation. |
| `insrc_temp_release` | Release a temp lease after its supervised work has stopped. |
| `insrc_temp_pin` | Hold evidence independently of its lease and return retirement authorization. |
| `insrc_temp_retire_pin` | Retire an authorized evidence hold with an explicit disposition. |
| `insrc_schema` | Return any insrc_* tool's registered input shape + accepted phases. |
| `insrc_guide` | Return one workflow's full step-by-step procedure from the canonical steering source. |

`insrc_analyze` / `insrc_analyze_step` / `insrc_docgen`: **repo** falls back to
`$INSRC_REPO`; the repo must be registered with the daemon and finished
indexing. The multi-turn tools (`*_step`, `insrc_triage`) hand you a `next` /
`guidance` / `prompt` / `schema` each turn — follow `next` verbatim and preserve
the opaque `state` token between calls. Do NOT use analyze to edit files, run
tests/builds, answer non-context questions, or do a plain text lookup (see the
decision tree above); when a returned bundle is empty or off-topic, fall back
to `Read` / `Grep` / `Glob`.

`insrc_docgen` `docType` values (each single-sources from the code graph — no
hallucinated paths): `type-structure` (classes/interfaces + inheritance in a
scope, `path?`), `component-dependency` (module dependency topology, `path?`),
`call-sequence` (call flow from an entry point — needs `symbol`, `maxDepth?`),
`narrative` (a base diagram + a graph-grounded walkthrough — needs `base` +
`question`).

### Relevant design artifacts

Authors, builders and reviewers must judge relevance from the change, not its
size or whether a definition already exists. An isolated class implementation
change with no entity/relationship impact needs no ERD. Relationship changes,
even simple ones, MUST document endpoints, direction, cardinality/ownership and
compatibility where applicable. Clear prose or a small table may suffice; add
an ERD when it materially clarifies the model. Use sequence/component diagrams
for interaction/dependency boundaries and UX mocks for changed layout, states
or flows when those visuals materially aid assessment. No blanket diagram rule.

For proposed designs author `erDefinition` (LinkML), `sequenceDefinition`,
`componentDependencyDefinition`, or `uxDefinition` (Adaptive Cards subset).
These structured definitions are the source of truth; the framework generates
and attaches `companions`. Do not hand-author companion references. Describe
what each relevant visual explains and retain source/element descriptions.

Reviewers independently assess necessary artifacts even when no definitions
are supplied. Inspect linked files, generated content and rendering against
the design; a definition alone is not proof of a working visual. Request author
correction/regeneration for missing, broken or inconsistent artifacts. If
rendering is unavailable, inspect source where possible and report the limit;
never claim a visual was verified. Material inadequacy is `does-not-hold` with
MED/HIGH and blocks; genuinely unavailable evidence is `could-not-verify`.
Optional improvements to an otherwise adequate design are narrative advice,
not a `warn` verdict or a false failure/unverified finding. Builders maintain
relevant artifacts when implementation changes documented relationships or UX.
Record which checks were actually performed and any unavailable evidence.

### Approval discipline (applies to every workflow artifact)

Never auto-approve and never send the user to the TUI. When a `done` response
carries a `pendingApproval` block — or any step you drove leaves a record
pending (check `insrc_workflow_step`'s done response and the pending list) —
the gate is the same every time: first DECLARE what you are about to show by
calling `insrc_present({ documents: [...] })` with each document's artifact id
(for example `LLD-<hash>-s1`) or repo-relative path, and require every name
to come back `presented`; then PRESENT a concise summary (give the document's
path in your message too) and ASK the user. A CLI agent must declare its
`invoker` and `mode` in the same call. Only then, on the user's explicit
in-chat yes **for that artifact** (the message names its id/path, or answers
"yes" to the summary you just presented), call
`insrc_workflow_approve({ artifactPath })`. A blanket "approve all" authorizes
only the artifacts you presented in that same turn. Never batch via
`{ epicHash }` without listing each artifact and getting a yes for the batch.
Never call `insrc_workflow_approve` through raw daemon IPC or a socket — only
through the MCP tool. Automated reviews are unavailable; present the artifact and obtain explicit human approval.

### Review availability

Automated design and code review functionality has been removed while it is being rewritten. Retained endpoints fail immediately; do not start or poll them. Historical review records remain readable. Human approval, build validation, integrity, task accounting, upstream and team/signoff gates still apply.

The chat opens exactly the documents you declare with `insrc_present`; it does
not work out what to open from tool output, so a document you do not declare is
not opened for the user. The answer lists each name as `presented` or
`notPending` (misspelt, already approved, or with no document file yet): correct
a `notPending` name and call again, and require every declared name to be
`presented` before you ask for approval. If `insrc_present` itself is
unavailable or errors, do not approve anything that turn — report the tool
failure and ask the user instead.

In a CLI session (`invoker` `cli-claude` / `cli-codex` / `cli-vibe`), the tool
returns one `presentationHint` per document and the presenting agent follows
it:

- `browser` — the document is an HTML artifact: give the user the file's full
  absolute path and open it in the detected default browser. Markdown
  artifacts also route here in `desktop` mode: open them in the browser and
  suggest a Markdown-viewer browser extension for the detected browser type —
  never build or inline a renderer.
- `conversation` — present the complete document inside the conversation in
  bounded sections; the host terminal's native markdown rendering is the
  viewer. Use this for Markdown in `remote` (SSH) mode, where no browser is
  assumed.
- `path-only` — no handler matched (no `invoker`, or a document with no
  retrievable file): print the full absolute path and nothing else.

Resolving a presentation hint is never approval — the artifact is approved
only through `insrc_workflow_approve` on the user's explicit in-chat yes.

### Keep the user informed during long work

Group long work into small batches rather than one long-running batch, and post
a short update to the chat after each batch: what finished and what comes next.

Do not chain activities such as reviews and test runs silently. Before starting
the next one, say in the chat what the last one found and what you are starting.

These updates need no answer. Carry on, and stop for the user only where the
rules above require it.
<!-- insrc:steering:end -->
