> **Current status:** Automated design and code review functionality has been removed while it is being rewritten. Retained review endpoints fail immediately. Historical records remain readable. Use build validation and explicit human artifact approval; review procedures below are historical.

# insrc daemon — usage guide

The insrc daemon is a local, always-on background process that
indexes your codebases into a **code knowledge graph** and serves
that graph over a Unix-socket RPC surface. It's what makes the
`insrc_analyze` / `insrc_analyze_step` MCP tools work in Claude
Code and Codex CLI, and what powers the analyze framework's
citation-grounded context bundles.

Everything the daemon does happens **locally on your machine**:

- Tree-sitter parsing → entity graph (LMDB) + entity embeddings (LanceDB)
- Ollama-hosted embedding + core model calls (never leaves localhost)
- Data-driver queries against local databases + files (DuckDB)
- IPC over a Unix domain socket at `~/.insrc/daemon.sock` (only your user account can connect)

The daemon does **not**:

- Call cloud APIs directly. Cloud-model reasoning goes through the
  locally-installed `claude` / `codex` CLI binaries via
  `CliProvider`, so auth + quota stay with your CLI OAuth
  session. There are no API-key fields anywhere in the daemon
  config.
- Store secrets. There is no `.env` file, no keychain access,
  nothing to leak.
- Modify your workspace. It only reads.

---

## Contents

1. [Prerequisites](#prerequisites)
2. [Install & build](#install--build)
3. [Data + config layout](#data--config-layout)
4. [Starting, stopping, checking status](#starting-stopping-checking-status)
5. [Managing repos (add / remove / list / reindex)](#managing-repos)
6. [Configuration](#configuration)
7. [Usage via Ollama (one-shot analyzer)](#usage-via-ollama)
8. [Usage via Claude Code (MCP)](#usage-via-claude-code)
9. [Usage via Codex CLI (MCP)](#usage-via-codex-cli)
10. [What an answer says about its completeness](#what-an-answer-says-about-its-completeness)
11. [How a request's size is measured](#how-a-requests-size-is-measured)
12. [What a plan-tree run does about scope, failed tasks and runs that died](#what-a-plan-tree-run-does-about-scope-failed-tasks-and-runs-that-died)
13. [What a build records about its tests](#what-a-build-records-about-its-tests)
14. [The git tools](#the-git-tools)
15. [Calls that modify files name their repository](#calls-that-modify-files-name-their-repository)
16. [CLI reference](#cli-reference)
17. [Troubleshooting](#troubleshooting)
18. [Uninstall](#uninstall)

---

## Prerequisites

- **Shell bootstrap tools** (`bash`, `curl`, `tar`, `shasum`). Installed source daemons provision verified local Node/npm; no global Node or npm is required. Only release-qualified targets are enabled.
- **Git** on `PATH` (used at install time + by the indexer's
  `.gitignore` awareness).
- **~500 MB free disk** for `~/.insrc/` (grows with indexed repo
  size — see [Data + config layout](#data--config-layout)).
- **Ollama is OPTIONAL.** The daemon auto-detects Ollama at boot;
  if it's not reachable (or the configured embedding model isn't
  installed), the daemon falls back to an **in-process ONNX
  embedder** — `nomic-embed-text-v1.5` at 768-dim, ~140 MB
  quantised weights downloaded once to `~/.insrc/models/hf-cache`
  on first use. Vector search and doc retrieval keep working.

You can run in one of three modes:

| Mode | Embedder | Shaper narrow-LLM | Best for |
| :--- | :--- | :--- | :--- |
| Full Ollama | qwen3-embedding via Ollama | qwen3.8 via Ollama (`tiers.core = { runner: ollama, ... }`) | Local, offline, no CLI OAuth session |
| Hybrid | qwen3-embedding via Ollama | Claude Code / Codex session (`tiers.core = { runner: cli-claude / cli-codex }`, or via multi-turn `insrc_analyze_step`) | Best quality — big shaper LLM lives in the CLI |
| ONNX-only | nomic-embed-text-v1.5 in-process | Claude Code / Codex session (multi-turn only) | Minimal footprint — no Ollama install |

Recommended Ollama models (full or hybrid mode only):

```
ollama pull qwen3-embedding:0.6b     # embeddings (~700 MB)
ollama pull qwen3.8:27b              # core / indexer / analyze shaper (~20 GB, optional if you're only using cli-claude / cli-codex)
```

### Choosing ONNX-only mode

For ONNX-only mode, no Ollama install needed — the daemon boots,
detects Ollama is absent, and initialises the ONNX embedder
automatically. **BUT** the default `config.json` targets Ollama's
qwen3-embedding at 1024-dim, and ONNX (nomic) is 768-dim. On
first-time install this is fine (empty Lance store, no schema to
mismatch). If you're migrating an existing install from Ollama to
ONNX, update `~/.insrc/config.json` first:

```json
{
  "models": {
    "local": {
      "embeddingModel": "nomic-ai/nomic-embed-text-v1.5",
      "embeddingDim":   768
    }
  }
}
```

Then wipe the Lance store and reindex:

```bash
~/.insrc/daemon/scripts/daemon-ctl.sh stop
rm -rf ~/.insrc/lance
~/.insrc/daemon/scripts/daemon-ctl.sh start
# then repo remove + repo add for each registered repo
```

If you skip the migration, the daemon boots into `disabled` state
for vector operations (deterministic queries still work) and
logs a clear error explaining the dim mismatch + recovery steps.

---

## Install & build

The daemon lives in the standalone `insors-ai/insrc` repository. The default
installation is `~/.insrc/daemon/`.

### macOS installed lifecycle

Run the current `scripts/insrc-daemon-install.sh` for a fresh installation or
the first upgrade of an existing installation. The installer registers one
per-user supervisor. `--no-start` leaves it registered and idle. Updated
VS Code and JetBrains installations also use the bundled installer for the
first upgrade. Later updates preserve the daemon's running or stopped state.

The configured Git origin publishes a note under
`refs/notes/insrc-daemon-updates` for the exact target commit. Its JSON names the
configured origin and branch, the candidate's writable-format declaration,
and each qualified predecessor's declaration and independently captured
`priorFingerprint`. Qualification is specific to the installed build and
runtime bytes. If no matching qualification is available, the updater keeps
the incumbent in its current state and reports the preparation failure.

### First-time install

Use the installer shipped with the current VS Code/JetBrains client or the
project's authenticated packaged installer:

```bash
/bin/bash /path/to/insrc-daemon-install.sh -y
# Offline archive input is checked against the release's fixed digest:
/bin/bash /path/to/insrc-daemon-install.sh --runtime-archive /path/to/node-archive.tar.gz -y
```

The default source root is `~/.insrc/daemon`, and the daemon entry is
`out/daemon/index.js`. Explicit development remains separate: clone
`https://github.com/insors-ai/insrc.git`, use a supported Node 22, then run
`npm install`, `npm run build` and `npm run insrc`. Development sessions are not
silently re-executed under another interpreter.

### Updating an existing install

Use the ctl script bundled with the repo:

```bash
cd ~/.insrc/daemon/scripts
./daemon-ctl.sh update      # git fetch + fast-forward, npm install unless already installed, npm run build
./daemon-ctl.sh restart     # graceful stop (waits for full drain), then start
```

The install marker `node_modules/.insrc-install-ok` includes the lockfile
hash and exact toolchain identity. Old lock-only markers force installation;
a failed install cannot mark the candidate successful. Native dependencies use
`-std=c++17`, the matching absolute npm CLI, and the owned Node at the front of
lifecycle PATH. Candidate build/native checks precede source-binding publication
and the existing managed activation/recovery transaction.

The ctl script pins the target to `~/.insrc/daemon` regardless of
where you invoke it from (override with `INSRC_DAEMON_ROOT=/path`).
It handles the daemon's ~20 s queue-drain window on shutdown so
`restart` doesn't race the old process.

### Runtime ownership, migration and repair

The release policy is `src/assets/node-runtime-policy.json`. Its exact version,
official archive digest and qualification record govern each enabled target.
A private content-addressed object under
`~/.insrc/runtimes/node-v22.22.1-<target>/<archive-digest>/` owns the full Node/npm
distribution and retained archive. Reuse verifies its complete contents against a
fresh extraction of that trusted archive. An executable or success marker alone
is insufficient. Unsupported/unqualified targets fail without a system fallback.

Each source installation has one binding in `~/.insrc/source-runtimes/`, keyed
by its canonical root; several roots can reference the same runtime object.
Bound source installations are never rebuilt in place: an unmanaged source
control request that would modify one is refused with staged-migration guidance.
Managed installations continue through their existing controller.
Bindings contain the target, version, archive identity, distribution path and
inventory digest. They are published atomically after technical checks.
Existing managed descriptors, journals and signed bundle fingerprints remain the
activation and rollback authority; the source cache never replaces a signed
release's `tools/node`. Previous toolchains are retained; there is no automatic
runtime garbage collection or database migration.

Arbitrary `INSRC_NODE_BIN` overrides are retired. Remove an external override
before installation. For an old external `daemon-node` record, explicitly run
the authenticated packaged installer with `--migrate-runtime`; it retains that
record for rollback while staging with the verified toolchain. A valid modern
source binding takes precedence over the old global record. Bootstrap-only
resolution (`--print-runtime`, used by the IDE) does not select or activate a
daemon. `NODE_OPTIONS` and `NODE_PATH` are removed at owned execution boundaries.

For offline installation, provide the exact official archive using
`--runtime-archive`. A valid cache needs no network. An invalid cache is rejected;
the offline input does not silently overwrite an existing object. To repair it,
first settle any active recovery transaction and stop every installation that
references it through its lifecycle controller. Retain the invalid object by
moving it aside, then rerun the packaged installer with the trusted archive to
recreate and verify the canonical object. Never replace an active runtime, edit
a binding to point at a global binary, or delete rollback references. If a
publication lock remains after interruption, preserve it until its owner is
safely established as gone; PID absence alone does not authorize lock removal.

Runtime upgrades require an explicit policy and authenticated digest update,
regenerated client/bootstrap assets, native install/build qualification per
enabled target, and the existing source/release approval process. There is no
latest-version resolution or implicit Homebrew/system upgrade.

---

## Data + config layout

Everything the daemon owns lives under `~/.insrc/`:

```
~/.insrc/
├── config.json           ← your config (created on first `insrc daemon start`; safe to edit)
├── daemon.sock           ← Unix domain socket the daemon listens on
├── daemon.pid            ← PID file (cleaned up on graceful shutdown)
├── graph.lmdb/           ← LMDB: entities, relations, repos, sessions, todos, config
├── lance/                ← LanceDB: entity + session + turn + config vectors
├── daemon/               ← the git checkout the daemon runs from
├── templates/            ← optional user-authored config templates
├── feedback/             ← optional feedback logs
├── conventions/          ← optional convention overrides
└── tmp/                  ← ephemeral pane scratch files (safe to delete on daemon-stop)

/tmp/.insrc/
├── daemon.log            ← current daemon log (pino JSON, rotated)
├── agent.<N>.log         ← rotated older logs
└── insrc/                ← ctl-script logs, build logs
```

The `graph.lmdb` directory is a directory-form LMDB with a
sparse map size up to 1 TiB. Actual disk usage tracks the sum of
your indexed repo sizes — expect ~150-300 MB per medium repo.

---

## Starting, stopping, checking status

Everything routes through `daemon-ctl.sh`:

```bash
./daemon-ctl.sh start      # sync origin, install unless already installed, build, start
./daemon-ctl.sh stop       # graceful stop, waits for queue drain
./daemon-ctl.sh restart    # stop → wait → start
./daemon-ctl.sh update     # sync + install + build (no restart)
./daemon-ctl.sh status     # daemon dir + branch + HEAD + registered repos
./daemon-ctl.sh --help
```

#### Choosing the repository and branch the update follows

By default the update follows `origin` and the branch the installed checkout is on. To deploy a fork or another branch, set
two optional keys in `~/.insrc/config.json` (an empty string means unset):

```json
{ "daemonUpdate": { "repoUrl": "https://github.com/someone/insrc.git", "branch": "v2" } }
```

Both the in-daemon update (`daemon.update`) and the TUI update read them; `daemon-ctl.sh` takes the same as flags,
`--repo-url <url> --branch <name>`. The update refuses a dirty checkout and a checkout with commits no remote branch has, then
points `origin` at the URL, fetches the branch (the install is a single-branch clone, so the branch is fetched with an explicit
refspec), and switches to it or fast-forwards. A URL is https, ssh, git or file, `git@host:path`, or an absolute path.

Or drive the underlying CLI directly if you want more granularity:

```bash
cd ~/.insrc/daemon/src/insrc
npx --no-install tsx cli/index.ts daemon start
npx --no-install tsx cli/index.ts daemon stop
npx --no-install tsx cli/index.ts daemon status
npx --no-install tsx cli/index.ts daemon compact       # reclaim LMDB free pages
npx --no-install tsx cli/index.ts daemon backup <dir>  # snapshot LMDB + Lance to a directory
```

### Auto-start on login (macOS launchd)

Create `~/Library/LaunchAgents/ai.insors.daemon.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>ai.insors.daemon</string>
  <key>ProgramArguments</key><array>
    <string>/bin/bash</string>
    <string>-c</string>
    <string>~/.insrc/daemon/scripts/daemon-ctl.sh start</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><false/>
  <key>StandardOutPath</key><string>/tmp/.insrc/launchd.stdout.log</string>
  <key>StandardErrorPath</key><string>/tmp/.insrc/launchd.stderr.log</string>
</dict></plist>
```

Load with `launchctl load ~/Library/LaunchAgents/ai.insors.daemon.plist`.

### Auto-start on login (Linux systemd)

`~/.config/systemd/user/insrc-daemon.service`:

```ini
[Unit]
Description=insrc daemon
After=network.target

[Service]
Type=forking
ExecStart=%h/.insrc/daemon/scripts/daemon-ctl.sh start
ExecStop=%h/.insrc/daemon/scripts/daemon-ctl.sh stop
Restart=on-failure

[Install]
WantedBy=default.target
```

`systemctl --user enable --now insrc-daemon.service`.

---

## Managing repos

The daemon holds a **repo registry**: an explicit list of local
directories you want indexed. There is no auto-discovery. Every
`Entity` the storage layer writes must belong to a registered
repo, or the write fails with `UnregisteredRepoError`.

```bash
cd ~/.insrc/daemon/src/insrc

# Add a repo (indexing begins in the background):
npx --no-install tsx cli/index.ts repo add /path/to/my/repo

# List all registered repos + their status (ready / indexing / failed):
npx --no-install tsx cli/index.ts repo list

# Remove a repo (deletes entities + relations + sessions + turns):
npx --no-install tsx cli/index.ts repo remove /path/to/my/repo
```

### Re-indexing

The daemon watches every registered repo via `@parcel/watcher` and
re-indexes on file changes. If you want to force a full reindex
(e.g. after tightening `.gitignore` or fixing a parser bug):

```bash
npx --no-install tsx cli/index.ts repo remove /path/to/my/repo
npx --no-install tsx cli/index.ts repo add    /path/to/my/repo
```

### What gets indexed

- Files that `git ls-files --cached --others --exclude-standard`
  would return. `.gitignored` files are skipped by construction.
- Generated / minified files (`*.min.js`, `*.bundle.js`, etc.)
  are dropped early — see `indexer/index.ts` for the pattern
  list.
- Currently supported languages: TypeScript, Python, Go, Java,
  Scala. Everything else is captured as a `file` entity without
  structural sub-entities.

### The index is cleaned of files that are gone or ignored

Indexing adds and updates. A separate clean-up pass removes what
should no longer be in the index, so that a repo's index holds only
files that exist on disk and that the repo's ignore list
(`<repo>/.insrc/config.json`, key `ignore`) does not exclude.

**When it runs.**

- At daemon start, for every repo that is already indexed. It is
  queued like any other index job, so start-up does not wait for it.
- Inside every full index (a first index, or a re-index), after the
  files are indexed and before relations between files are resolved.

It does not run when the ignore list is edited while the daemon is
running; a directory added to the list is cleaned out at the next
daemon start or the next full index. You do not need to remove and
re-add a repo to get rid of stale files.

**What it removes.** For each file the index holds for the repo:

- a file that is no longer on disk (also one whose parent directory
  has been replaced by a file), and
- a file with a path segment, relative to the repo, that is in the
  ignore list (for example everything under `out/` once `out` is
  ignored), whether or not the file still exists.

The file's entities go with their relations, their unresolved
relations and their vectors. Only the cleaned repo's entities are
removed: where one registered repo lies under a directory that its
registered parent ignores, the parent's clean-up leaves the child's
entities for the same files. After a clean-up at daemon start that
removed something, the repo's cached exploration results are dropped
and relations are resolved once for the repo, so an analysis is not
answered from a result computed before the clean-up. If the store
fails part-way, both are still done for what was already removed,
and the job then fails; the next daemon start finishes the clean-up.

**What it keeps.**

- A file that exists and is not ignored, even if the file listing
  would not index it today (a minified file, a file git leaves out).
- A file whose presence cannot be determined (a permission or I/O
  error). The log line of the pass counts these as `notChecked`.
- Entities that belong to no file (external endpoints).
- Everything, when the repo looks to be away: its own directory is
  missing, or the directory is there but files look deleted and not
  one of the files the index holds for the repo is on disk (an
  unmounted volume often leaves an empty mount point behind). The
  pass removes nothing and logs a warning. The price of this caution:
  a repo whose every indexed file really was deleted is not cleaned
  by the pass; remove the repo, or index a file in it, to clear it.

The pass logs `index clean-up complete` with four counts:
`compared`, `removedAbsent`, `removedIgnored` and `notChecked`.

**An ignored file is not indexed by a file event.** A create or
update event for a file under an ignored directory indexes nothing,
whether it comes from the watcher or from an `index.file` request. A
delete event still removes what the index holds for the file.

**One limit.** When a kept file had a resolved relation to an entity
of a removed file, that relation goes with the removed entity and is
not tried again until the kept file is next indexed. A file deleted
while the daemon is watching behaves the same way.

Counts that come from the index fall when stale files are removed: a
repo's statistics, the size a request is measured as, and the files
an analysis or a search can return.

---

## Configuration

Config lives at `~/.insrc/config.json`. The daemon creates it on
first start with defaults; safe to edit while the daemon is
stopped (a restart picks up changes).

Minimal shape:

```json
{
  "models": {
    "tiers": {
      "core":  { "runner": "cli-claude", "model": "opus" },
      "mid":   { "runner": "cli-claude", "model": "sonnet" },
      "cheap": { "runner": "cli-claude", "model": "haiku" }
    },
    "shaper": {
      "structuredOutputRetries": 3,
      "maxToolTurns":             8
    },
    "local": {
      "host":           "http://localhost:11434",
      "embeddingModel": "qwen3-embedding:0.6b",
      "embeddingDim":   1024,
      "coreModel":      "qwen3.8:27b",
      "charsPerToken":  3
    }
  }
}
```

Key knobs:

| Field | Purpose | Default |
| :--- | :--- | :--- |
| `models.local.host` | Ollama HTTP endpoint | `http://localhost:11434` |
| `models.local.embeddingModel` | Embedding model for the entity vector store | `qwen3-embedding:0.6b` |
| `models.local.embeddingDim` | Vector dimensionality (pins the Lance schema — changing this requires a full reindex) | `1024` |
| `models.local.coreModel` | Local core/summariser model used by the indexer's embedder for structural summaries | `qwen3.8:27b` |
| `models.shaper.structuredOutputRetries` | Attempts for ajv-guided retry when the LLM emits malformed JSON | `3` |
| `models.shaper.maxToolTurns` | Cap on freeform.probe's tool-loop turns | `8` |

**Models are named in exactly one place — the three `models.tiers` entries**
(see [Model tiering](#model-tiering)). There is no separate `shaperProvider` /
`shaperModel` knob: the interactive shaper is **derived** from `tiers.core` and
the background summariser from `tiers.cheap`. `models.local.*` is the separate
local/embedder surface (not a reasoning tier).

> **Config shape note.** The config is a flat `models.*` surface. Older configs
> that used `models.analyze.*` / `models.providers.local` are **migrated
> automatically** on the next daemon boot / `daemon-ctl.sh update` — no manual
> edit needed (the boot reconcile relocates the keys and prunes the old
> nesting, reporting a `migrated`/`pruned` count in its log).

### Model tiering

Not every operation needs the strongest model. Design, review, build,
and validation are **accuracy-critical** and should run on a high-end
model; synthesis and grounding are fine on a mid model; classification,
narrow probes, tracker rendering, and summaries can run on a cheap model
(by default the Claude CLI's `haiku`, so no machine needs a local model). The daemon resolves a **model per reasoning role** through a single
`RoleRouter` choke point — no operation bypasses it, so cloud access is
always via the `claude`/`codex` CLI subprocess (never a direct REST call).

**Three tiers.** Each maps a `runner` (`ollama` \| `cli-claude` \|
`cli-codex` \| `cli-vibe` — no REST target) to a `model`:

| Tier | Built-in default | Serves |
| :--- | :--- | :--- |
| `core` (high) | `cli-claude` / `opus` | design, review, build, validate, define — the critical roles |
| `mid` | `cli-claude` / `sonnet` | synthesis, grounding/context assembly, HLD framework/rollout |
| `cheap` | `cli-claude` / `haiku` | classification, narrow probes, tracker rendering, summaries |

These built-in defaults apply out of the box — with **no** tiering config,
critical roles already resolve to `opus`, mid to `sonnet`, and peripheral
to `haiku`. The installer preconfigures `models.tiers` for your chosen CLI
(Claude → `opus`/`sonnet`/`haiku`; Codex → `gpt-6.3-astra`/`gpt-6.2-sol`/`gpt-6-luna`).
The background document summariser follows the `cheap` tier, so it makes one
CLI call per document; set `cheap` to `ollama` to keep summaries local.
Configs written before this default keep the tiers they name.

**Config shape** (flat under `models.*`; every key optional):

```json
"models": {
  "coreFloor": "core",
  "tiers": {
    "core":  { "runner": "cli-claude", "model": "opus" },
    "mid":   { "runner": "cli-claude", "model": "sonnet" },
    "cheap": { "runner": "cli-claude", "model": "haiku" }
  },
  "tasks": { "analyze.synthesize": "cheap" },
  "byRepo": {
    "/abs/path/to/repo": { "tasks": { "review": "core" }, "coreFloor": "core" }
  }
}
```

- `tiers.<core|mid|cheap>.{runner,model}` — the model backing each tier.
  **This is the only place a model is named**; the shaper (`tiers.core`) and
  summariser (`tiers.cheap`) are derived from it.
- `tasks.<roleId>` — pin a specific task/role to a tier, overriding its
  taxonomy default (e.g. run `analyze.synthesize` on `cheap`).
- `coreFloor` — the minimum tier for **critical** roles (default `mid`
  when unset). A critical role assigned below the floor is clamped **up**
  to it (peripheral roles are never clamped — they may run cheaper).
- `byRepo.<absPath>.*` — the same knobs (`tiers` / `tasks` / `coreFloor`)
  scoped to one repo; they win over the global values for that repo only.

**Resolution precedence** (the router applies this at one place):

1. **Tier for the role**: `byRepo.tasks[role]` → `tasks[role]` →
   the role's taxonomy `defaultTier`.
2. **coreFloor clamp**: if the role is critical and its tier ranks below
   the effective `coreFloor` (`byRepo.coreFloor` → global `coreFloor` →
   built-in `mid`), raise it to the floor and log the clamp
   (`reason: below-core-floor`).
3. **Model for that tier**: `byRepo.tiers[tier]` → global `tiers[tier]` →
   the built-in `DEFAULT_TIERS[tier]`.

Every resolved `runner` is one of `ollama` \| `cli-claude` \| `cli-codex`;
there is no path to a direct cloud REST provider at any tier. Each
workflow artifact records which model actually served each step — see
*Per-output model attribution* in [workflow.md](workflow.md).

### Environment overrides

- `INSRC_LOG_LEVEL` = `trace | debug | info | warn | error`
  (default `info`)
- `INSRC_REPO` = default absolute repo path the MCP server uses
  when the tool call omits `repo` (set per MCP registration)

---

## Usage via Ollama

With an all-local config (`tiers.core.runner = ollama`, no MCP client) it is
end-to-end local. Every analyze call from the CLI or from a
custom script routes through Ollama for embeddings + shaper LLM
work.

Concrete one-shot from an mjs script:

```javascript
import { spawn } from 'node:child_process';

const child = spawn('node', [
  '/Users/YOU/.insrc/daemon/out/insrc/bin/insrc-mcp.js'
], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env:   { ...process.env, INSRC_REPO: '/path/to/registered/repo' },
});

// Send an initialize + tools/call over stdio-JSON-RPC.
// (See scripts under scripts/ for a working smoke-test template.)
```

Or, for interactive local use, you can drive the same one-shot
through Claude Code / Codex if you have them installed — the
tool goes through Ollama for the inner LLM calls when the client
has no sampling capability.

The one-shot bundle typically takes 30-120 s end-to-end depending
on how many narrow-LLM steps the recipe emits and how big your
shaper model is. Ollama startup + first-inference is the
dominant cost.

---

## Usage via Claude Code

Claude Code discovers the daemon via **MCP** (Model Context
Protocol). One-time registration:

```bash
claude mcp add insrc \
  -e INSRC_REPO=/absolute/path/to/your/main/repo \
  -- node $HOME/.insrc/daemon/out/insrc/bin/insrc-mcp.js
```

Then verify:

```bash
claude mcp list
# insrc: node /Users/YOU/.insrc/daemon/out/insrc/bin/insrc-mcp.js - ✔ Connected
```

The MCP subprocess exposes two tools:

| Tool | When to use |
| :--- | :--- |
| `insrc_analyze_step` | **Preferred.** Multi-turn: each reasoning step (decompose plan, extract narrow-LLM output, synthesize bundle) stays in Claude's session. No subprocess spawns, no Ollama billing. |
| `insrc_analyze` | One-shot: Claude fires one tool call; the daemon runs the whole pipeline server-side, routing narrow-LLM calls to Ollama. Use when you want the Ollama path deliberately. |

### Steering Claude Code to prefer the analyzer

Add the block from `src/insrc/mcp/steering-template.md` to your
project's `CLAUDE.md`. It tells Claude:

- For code-structure / conventions / adherence / capability
  questions → call the analyzer FIRST, before manual Read/Grep.
- Prefer `insrc_analyze_step` (multi-turn) by default.
- Fall back to Read/Grep when the returned bundle is empty or
  clearly off-topic.

The steering block includes the multi-turn loop shape so Claude
knows how to preserve the opaque `state` token verbatim across
turns.

### Pre-approve the tools (optional)

To skip per-call permission prompts, add to
`.claude/settings.local.json`:

```json
{
  "permissions": {
    "allow": [
      "mcp__insrc__insrc_analyze",
      "mcp__insrc__insrc_analyze_step"
    ]
  }
}
```

### Analyzing multiple repos from one Claude session

`INSRC_REPO` is the *default* repo; the tool accepts an
explicit `repo` argument to override:

```
insrc_analyze_step({
  phase: 'start',
  focus: '...',
  repo:  '/path/to/some/other/registered/repo'
})
```

Every repo you name this way must be registered with the daemon
(`insrc repo add`) and finished indexing.

---

## Usage via Codex CLI

Same shape as Claude Code, different registration command:

```bash
codex mcp add insrc \
  --env INSRC_REPO=/absolute/path/to/your/main/repo \
  -- node $HOME/.insrc/daemon/out/insrc/bin/insrc-mcp.js
```

Confirm:

```bash
codex mcp list
# insrc  ... enabled  Unsupported
```

Codex reads its steering from **`AGENTS.md`** in the current
working directory (not `CLAUDE.md`). Copy the same block as
above into each project's `AGENTS.md` where you want Codex to
reach for the analyzer.

**A subtle gotcha** worth knowing: Codex only walks up from `cwd`
looking for `AGENTS.md`, and does NOT read `CLAUDE.md`. If you
skip the `AGENTS.md` step, Codex will happily use `shell` /
`file_read` and never touch the analyzer, even though the MCP is
registered.

### Codex + explicit repo argument

Because Codex sessions often span multiple projects, and
`INSRC_REPO` is baked into the MCP registration, **best
practice** is to pass `repo` explicitly on every tool call:

```
insrc_analyze_step({
  phase: 'start',
  focus: '...',
  repo:  '/absolute/path/to/repo/you/want/analyzed'
})
```

The per-project `AGENTS.md` should call this out so Codex learns
the pattern.

---

## What an answer says about its completeness

Every answer states whether it is complete, and code writes that statement,
never a model. Each lookup, and each task of a plan-tree run, returns a
*completeness record* for its own result (no lookup stops at a count or cuts an
item any more: it returns every result and reads every item whole, and a result
too large for one model call is divided and combined): how many items it returned, how
many exist where that is known, everything it
skipped, every item it read only in part, and what the result is based on
(the stored graph, a text search, the documentation index, the file system,
a data source, or a model's own choice of what to look at). A lookup that
cannot run is reported as **failed**, with its reason; it is not reported as
an empty result.

### The report on the bundle

The bundle (`AnalyzeContextBundle`, schema version 2) carries an optional
`report` beside its seven layers and `meta`. It is derived from the records
of the lookups that ran for the request:

```jsonc
"report": {
  "completeness": {
    "complete":   false,
    "incomplete": [{ "sourceId": "db.tables.list [e2]", "sourceKind": "lookup",
                     "reason": "skipped namespaces outside the listing (the store has no namespaces; they are derived from a sample of its keys, which are not scanned in full)" }],
    "failed":     [{ "sourceId": "symbol.locate [e3]", "sourceKind": "lookup",
                     "reason": "the graph store is closed" }],
    "basisNotes": ["…"]          // optional: each distinct note of the sources, once
  },
  "answerFailure": "…"           // set only on a failed answer step (see below)
}
```

- `complete` is true only when every source is complete and none failed.
- A source is named `<lookup type> [<lookup id>]`; in a plan-tree run a task
  is named by its path (`t02.t01` is task `t01` of the child plan of `t02`),
  and the sources of the run's first step are prefixed `run context / `.
- A model is never shown a schema that contains `report`, and a bundle in
  which a model or an agent supplied one is rejected (`bundle-schema` from
  `insrc_analyze_step`).
- Only a run-mode bundle carries a `report`: it is the one built from
  lookups. A classification or a task bundle has none. A run-mode bundle or
  a run record lacks it in one case only, when it was stored before the
  report existed. No report is invented for those.

A plan-tree run (`analyze.run.start`) returns the same `report` on its result
and stores it in the run record.

### The completeness line

The text form of an answer starts with one line written from the report:

```
Complete.
Incomplete: 1 incomplete: db.tables.list [e2] — skipped namespaces outside the listing (the store has no namespaces; they are derived from a sample of its keys, which are not scanned in full). 1 failed: symbol.locate [e3] — the graph store is closed.
```

It is the first line of the markdown `insrc_analyze` and `insrc_analyze_step`
return, and the first line of a plan-tree run's final report (`summary`). Where
there is no report, the line reads `Completeness was not recorded for this
answer.` (or `… for this run.`). Read this line before the findings: an answer
that starts with `Incomplete:` names what it leaves out, and a statement such
as "X is not used anywhere" is only as strong as the lookups behind it.

### Note for the IDE repository

The IDE mirrors these types and is not changed from here. It needs:

- the optional `report` on its mirrored bundle type, and on the result of
  `analyze.run.start` (a mirror that rejects unknown fields rejects a
  version-2 bundle until then);
- `SCHEMA_VERSION` 2 for the bundle;
- the `data` member of the error payload for `answer-step-failed` and
  `shaper-prompt-missing` (see the error-code table under Troubleshooting);
- the optional `error.data` on the output of `insrc_analyze_step`.

---

## How a request's size is measured

Every request has a size: `XS`, `S`, `M`, `L` or `XL`. The size decides how
many tasks a plan may have, how deep a plan tree may go, and what the planning
call and the answer step are told about the request. The size is **counted by
code from what the request touches**. No model picks it, no caller sets it and
there is no default.

### The table

Two counts are taken, and each maps to a size by its own row. The request's
size is the **larger** of the two.

| Count | XS | S | M | L | XL |
|---|---|---|---|---|---|
| Files | up to 1 | up to 20 | up to 200 | up to 1,500 | more |
| Entities or items | up to 50 | up to 500 | up to 5,000 | up to 20,000 | more |

So a directory of 30 files and 60 entities is `M` (by its files), and one file
that holds 600 entities is `M` too (by its entities).

### What is counted

A request is measured twice, at two different moments, from two different
things.

**The area the request names**, before anything is planned. This is the size
the planning call is given, and for a plan-tree run it is the size of the run.

| Kind of source | Scope | What is counted |
|---|---|---|
| code, docs, generic | repo | the stored entities of the repo, and the distinct files they lie in |
| code, docs, generic | module, manifest directory, or a workspace inside a registered repo | the stored entities whose file lies under the directory |
| code, docs, generic | file | the stored entities of that file |
| code, docs, generic | symbol | the one entity |
| generic | a workspace that no registered repo contains | the sum over the registered repos under it |
| infra | repo, workspace, manifest directory | the files on disk that the infra tasks' own walk visits under the directory, walked to the end. The stored graph is not used: the infra tasks do not read it |
| data, generic | connection | the objects of the live source, through the driver's listing in its complete mode: tables of a relational source, namespaces of a document or wide-column store, files of a file source |
| data | repo, workspace, manifest directory | the sum over the connections registered at that path, each counted as above |

The objects of a data source (tables, collections, files) are compared with the
**files** row of the table: a table is the unit a data analysis reads, as a file
is for code. So a source of 40 tables is `M`.

**What the lookups returned**, after the plan of lookups has run. This is the
size the answer step is given, and it is the measure in the answer's report.
Items are the sum of what the lookups returned; files are the distinct files
those results name. The length of the results in characters is recorded beside
the counts and does not take part in the size.

A plan tree measures each **child plan** from the area that child names, when
the child is spawned. Its task band is that of its own measured size. The depth
a tree may reach is always read for the root's measured size.

### A size a caller states is a hint

A caller can state a size: the `scope` input of `insrc_analyze` and
`insrc_analyze_step`, the `scopeHint` of a run request, the `sizeHint` of a
run-level context request, the size on the intent of a plan request, and the
figure a planner model writes for a child plan. Each is recorded on the measure
as `sizeHint` and **never changes the size**. It is there so a reader can see
what was asked for beside what was found.

The classifier states no size at all: its answer has no such field, and an
answer that carries one is rejected.

### When the size cannot be determined

A count that cannot be taken is not read as zero, which would size the request
as the smallest. The measure then says `determined: false`, its size is `XL`,
the largest, its counts are 0, and its `note` gives the reason. This is the
case for:

- a scope that does not resolve, or a kind of scope its source does not accept;
- a path the index does not hold: no registered repo contains it, or the repo
  holds no stored entity;
- a read of the registry or the store that fails;
- a directory that cannot be read, or one below it (the files counted in the
  rest are in the note, not in the counts);
- a data source that cannot be reached, whose driver has no listing or answers
  that listing is not supported, or whose listing reports that it was cut;
- Redis, Valkey, KeyDB and etcd, whose listing is a sample of keys and not a
  list of what exists;
- a data request over several connections when any one of them could not be
  counted;
- a live data source that does not answer within its time limit (see below);
- a request that was cancelled while it was being measured;
- an answer whose lookups all failed or are not supported.

An empty directory inside an indexed repo is different: it is a count of zero,
so it is `XS` and determined.

Measuring does not refuse a request. A request that was refused for its scope
is still refused where it was, with the same code (see
[the scope is checked once before planning](#the-scope-is-checked-once-before-planning)).

### A live data source is given a time limit

Measuring a data request asks each live source for the complete list of its
tables, its namespaces or its files. That used to wait for as long as the
source took, with no way to stop it. Now:

- each source is given a time limit to be reached and listed, **120 seconds**
  by default. The setting is `analyzer.dataSourceListingTimeoutMs` in
  `~/.insrc/config.json`, in milliseconds; it is read each time a source is
  measured, so a change needs no restart. A value that is not a number greater
  than 0 is ignored and the default is used; a value above 2147483647 (about
  24.8 days, the longest a timer waits) is taken as that;
- a source that does not answer in time is not counted: the size is `XL`, not
  determined, with the note `the listing of '<id>' timed out: the source did
  not answer within <n> seconds`. The request goes on. Raise the setting for a
  source whose full listing is known to take longer;
- the limit is **per source**. A data request on a repository with several
  connections gives each its own, one after another: two connections that do
  not answer cost twice the limit. The other connections are still counted,
  and the note names the ones that timed out;
- a request that is cancelled stops measuring at once. Its measure is not
  determined, with a note that says the request was cancelled, and the
  connections not yet asked are not asked;
- the wait is given up, not the source's own call. The data drivers cannot be
  cancelled, so a listing that timed out may go on in the background until the
  source answers or fails. The connection may stay busy until then;
- a source whose listing is still out is not asked again. A later measure of
  it (a child plan, another request) waits for the same call under its own
  time limit, and is given the count if it arrives in time. So a source that
  does not answer has one call out, not one per request. Once the call ends
  the source is asked afresh.

A child plan that names a source its parent also named measures it again,
within its own limit: it asks the source afresh when the parent's call has
ended, and waits on the parent's call when it is still out.

### A run measures the area it names once

A run measures its request and then builds its context. The context builder
used to measure the same area a second time for its own planning call, at a
later moment, so the two sizes could differ and a slow data source was waited
on twice. The run now hands its measure to the builder, which uses it and
takes none of its own; the plan request (`analyze.plan`) does the same. A
caller that hands none, such as the one-shot `insrc_analyze` tool, is measured
by the builder as before.

### What is read for a symbol or a file

For a request scoped to one symbol the measure reads that one entity, and for
one scoped to a file the entities of that file; it no longer builds every
stored entity of the repository to pick them out. The counts are the same.

Two things are not saved yet, and are filed as `ISSUE-61045de91faef1a0`. The
store has no index by file, so reading one file's entities still passes over
the rows of the whole entity table. And the check that a code or docs scope
lies in an indexed repository still reads every entity of that repository,
once when the request is measured and again when the run builds its context
and checks its scope before planning.

### The measure in the report, and the measure line

The answer report (see [the report on the bundle](#the-report-on-the-bundle))
carries the measure:

```jsonc
"measure": {
  "source":     "lookup-results",  // or "named-area", "data-source"
  "items":      40,
  "files":      25,
  "characters": 5120,              // null for the other two sources
  "size":       "M",
  "determined": true,
  "sizeHint":   "L",               // only when a caller stated a size
  "note":       "…"                // only when there is something to say
}
```

On an answer from the lookup pipeline (`insrc_analyze`, `insrc_analyze_step`,
a workflow step's grounding) the measure is the one from what the lookups
returned. On a plan-tree run it is the measure of the area the request names;
it is also on the run's `classified` event and in its run record. A report or a
run record stored before the measure existed has none and is read as it is.

The text form of an answer has one line for it, directly under the completeness
line:

```
Complete.
Size: M, measured from what the lookups returned: 25 files, 40 items, 5,120 characters. The caller asked for L.
```

```
Size: L, measured from the area the request names: 1,204 files, 18,330 entities.
Size: M, measured from the data source: 40 objects.
Size: XL, not determined: the index holds nothing for the path /srv/app: no registered repository contains it.
```

### Note for clients

- The run-level context request (`analyze.context.buildRun`) needs no size on
  its intent. One that is sent is checked and not read; a stated size goes in
  the optional `sizeHint`. The plan and task requests still carry a whole
  intent, with its size.
- The plan and classify requests return the measure beside their result, and
  the intent or plan they return carries the measured size.
- The cached run context does not depend on a stated size: two callers that
  state different sizes for one scope share it.
- The role `analyze.scope.pick` no longer exists. A tier stored for it under
  `models.tasks`, or under a repo's `models.byRepo.<repo>.tasks`, is dropped
  when the daemon reconciles its configuration. The VS Code extension no longer
  declares a setting for it.
- The step tool's state token carries the stated size as an optional field; a
  token minted before the change still decodes.

---

## What a plan-tree run does about scope, failed tasks and runs that died

A plan-tree run (`analyze.run.start`) classifies the request, builds a run
context, plans a list of tasks, runs them and writes one final report. The
rules below hold from 2026-10-09.

### The kinds of scope each family of tasks accepts

Every plan task turns its scope into a repo, a path, an entity or a
connection through one function, and accepts exactly the kinds its family's
row gives:

| Family | Kinds of scope accepted |
|---|---|
| code | `repo`, `module`, `file`, `symbol`, `manifest-dir`, `workspace` |
| docs | `repo`, `module`, `file`, `workspace` |
| infra | `repo`, `manifest-dir`, `workspace` |
| data | `connection`, `repo`, `manifest-dir`, `workspace` |

Before, the code and docs tasks accepted `repo` and `manifest-dir` only, and
no data task accepted a `connection`.

A plan is held to the same rows before it runs. The catalog shown to the
planner lists, for each task that takes a scope, only its family's kinds, and a
plan in which a task carries another kind fails validation, so the planner
plans again:

```
task t02 (infra.inventory.ci): scopeRef.kind='file' is not a kind of scope the 'infra' family accepts. Accepted kinds: repo, manifest-dir, workspace.
```

Before, such a plan was accepted and the task failed when it ran, with
`scope-ref-kind-target-mismatch`. A task still refuses the kind itself when it
runs. The scope of a child plan (`childIntent.scopeRef` of a subrun task) is
held to the row of the child intent's own `target` in the same way.

- A code or docs task keeps to the **area** the scope names: for a `module`
  scope the entities or documents whose file lies under that directory, for a
  `file` scope that file's, for a `symbol` scope the one entity. For a
  `repo`, `manifest-dir` or `workspace` scope the area is the directory, as
  before.
- The docs constraint and decision tasks keep to the area when they retrieve:
  sections are selected, ranked and counted within it, by keywords and by
  vector search alike.
- A data task with a `connection` scope works on that connection alone. For
  the other kinds it opens the connection pool at the scope's own directory,
  as before.
  The connection-listing task's optional `scopeRefValue` parameter decides
  where the pool is opened and nothing else: the scope's kind is still
  checked, and under a `connection` scope the task still lists that
  connection alone.
- A code or docs task needs its scope indexed. An infra or data task does not
  read the stored graph and is not checked for an index.

### What a module is for the code tasks

No parser stores a module entity for a repository's own directories: each
stores one only for an imported module. So the module list
(`code.discovery.modules`), the module tree (`code.structure.module-tree`)
and the functional-surface task (`code.surface.functional`) derive a
repository's modules from what the index does store. A module is one of:

- a stored entity of kind `module` whose file lies in the area. It owns every
  source file under the directory of its file, at any depth;
- a directory that directly holds at least one **source file** (a stored
  entity of kind `file` that is not an artifact) and lies neither in nor
  under a stored module entity's directory.

The list is flat: one entry per such directory, sorted by directory, named by
its path relative to the repo (`.` for the repo's own directory). A directory
that holds source only in its sub-directories, such as `src`, is not listed;
its sub-directories are. A directory whose files the index does not hold is
not listed either. Each entry's `fileCount` counts the source files directly in
the directory within the scope's area, so under a `file` scope on a stored
module entity's own file it is 0, which does not say the directory is empty. Before, the list and the tree held stored module entities
only, which on a repository like this one is none.

The functional-surface task's `module` value has three forms:

| Form | Read as |
|---|---|
| an absolute directory path | that directory |
| a path relative to the repo (the `directory` or `name` the module list gives) | the directory under the repo that was read |
| the id of a stored module entity | that entity, exactly as before: its own repo is read whole and no scope is resolved |

A path's `.` and `..` segments are resolved first, so `src/pay/../ship` is the
directory `src/ship`.

The surface of a directory is every function, method and class of the stored
source files under it, sub-directories included, so a directory that is not in
the list (`src`) is still a valid value. A directory path is tested against
the run's scope:

- a directory outside the scope's area is refused;
- a directory under which no stored source file lies fails the task with a
  reason that says so and names the repo that was read. It is a failed task,
  not an empty module. A source directory in which no function, method or
  class is stored is an empty module, and complete.

Under a `file` or `symbol` scope the area is smaller than any directory: the
module list and the module tree hold no directory (a `file` scope that names a
stored module entity's own file still returns that entity), and the
functional-surface task refuses a directory path. An entity id is accepted
under every kind of scope.

### The code on a failed task

A task that refuses its scope fails with the scope error's own code. The task
record (`tasks/<taskId>.json`) and each entry of `tasksFailed`, on a plan's
result, on the run's result, in the run record and in the daemon's response,
carry an optional `code`:

```jsonc
"tasksFailed": [
  { "taskId": "t01", "reason": "Scope /r/app/src produced an empty graph closure.", "code": "scope-not-indexed" },
  { "taskId": "t02", "reason": "runtime-threw: the graph store is closed" }
]
```

`code` is one of `scope-ref-kind-target-mismatch`, `scope-ref-unresolved`,
`scope-not-indexed` and `connection-outside-scope`, and is present only for
those four. Such a task's `reason` is the error's message with no
`runtime-threw:` in front. Every other failure has no `code`, and an entry
without one has no `code` key at all. A record written before the change has
none, and nothing requires one.

`connection-outside-scope` is a task's code only: under a `connection` scope, a
task that names another connection is refused before the pool hands that
connection over. No request fails with it, so it is not in the table of a
request's error codes.

A task whose record cannot be written fails with
`task-record-unwritable: <the error>`; the tasks after it still run.

A task of a child plan keeps its own record, in its plan's directory and under
its full task path: the task `t01` of the child plan of `t02` is at
`tasks/t02/tasks/t02.t01.json`. The root plan's records stay at
`tasks/<taskId>.json`.

A planner task whose child plan wrote no report fails with the child's cause:
`child-plan-unavailable: child aggregator produced no report: its aggregate
task t02.t05 (<template>) failed: <that task's reason>`, followed by every
other task of the child that did not complete, each with its task path and its
reason.

### How an adherence check gets its constraints

An adherence check (`code.adherence.check`, `data.adherence.check`,
`infra.adherence.check`) compares a subject with the constraints the documents
state. It is given those constraints in one of three ways, read in this order;
the first that is given is used alone:

| Parameter | What the check does |
|---|---|
| `constraints` | Uses the inline list. An empty list counts as not given. |
| `constraintIds` | Uses the stored key constraints of the summarised documents with those ids. |
| `constraintTopic` | Looks the constraints up itself: it enumerates, from the documents of the repository it reads, the constraints on that topic. Every matching section is read. |

The topic is a subject in the documents' own words ("build and test rules for
CI workflows"), not a file path. The documents read are those of the whole
repository the check reads, whatever the check's own scope: for a scope that is
a manifest directory it is the repository that contains the directory, for a
connection the repository that declares it.

A plan must give each check one of the three. A plan whose check gives none
fails validation, so the planner plans again:

```
task t12 (infra.adherence.check): an adherence check needs constraints to check against, and this task gives none. Give `constraintTopic` (the subject to look up in the repository's documents; the check finds the constraints itself), `constraints` (a non-empty inline list), or `constraintIds` (a non-empty list of ids of summarised documents); or leave the task out of the plan.
```

A check is never given its constraints by another task. The parameter
`constraintsSource`, which named an upstream task's output, was removed: plan
validation refuses it in every plan, with a message that says to give
`constraintTopic` instead.

**One lookup per topic in a run.** The first check of a run that asks for a
topic makes the lookup and writes it to
`~/.insrc/analyze/<runId>/constraints/<key>.json`; every later check of the
run on the same topic (letters and spacing aside) reads that file, so the checks of one run judge against
the same list. The plans of a tree share it. The file holds the repository, the
topic, the task that made the lookup and the lookup's whole result. A lookup
that fails is not written, and the next check tries again.

**What the report carries.** The `adherence-report` holds, beside its findings,
`constraints` (the list the check judged against, each with its source
document) and `constraintSource`: `{ kind: 'documents', topic, repoPath,
retrievedSectionCount, record }`, `{ kind: 'inline' }` or
`{ kind: 'stored-documents', ids }`. What the lookup left out (a section it
read only in part, a search by meaning that did not run) is in the task's completeness record.

**Why a check fails.** Each cause has its own reason on the failed task:

| Reason | Cause |
|---|---|
| `the documents of <repo> state no constraint on "<topic>" (...)` | The lookup finished and found nothing: no section matches the topic, or the sections read state no constraint. The check is not shown as passed. |
| `the constraints on "<topic>" could not be enumerated from the documents of <repo>: <cause>` | The lookup could not be made (the model that reads the sections could not be called). |
| `params.constraints holds no usable constraint` / `none of the <n> ids in params.constraintIds names a summarised document with a constraint` | An override was given and yields nothing. The topic is not tried in its place. |
| `the model call that judges adherence failed: ...` | The constraints were found and the judging call failed. The lookup's record stays. |

### The final report is written from the inputs that exist

The last task of every plan writes the report. It used to be skipped as soon
as one task before it had failed, so a run with one failed task returned no
report at all. Now:

- it is skipped in one case only: it consumes at least one input and **none**
  of them was produced. The run then fails with `executor-aggregator-failed`,
  as before;
- otherwise it runs on the inputs that exist, and is told which are absent:
  each one's name, the task that should have produced it and why it did not.
  It is instructed to state nothing about an absent input except that it is
  absent;
- every other task with a missing input is skipped as before
  (`skipped-dependency-unavailable`).

So a report can now be written although a task failed. Read its first line:
the completeness line (see above) names every failed and skipped task, by its
path for a task of a child plan, and it is written by code, not by the model.
A child plan with a failed task still returns its report to its parent.

#### Several tasks may produce the same output

A plan often has several tasks that produce an output under one name: one
`functional-surface` per directory, one `inventory` per file, one `report` per
child plan. A task that consumes the name is handed **every** output produced
under it by the tasks that finished, in plan order, each with the task that
produced it (its id, its template and its parameters). It used to be handed
the last one only, so a report was written from one directory of eight and a
root report from one child plan of four, and neither said so.

- In the report task's input, a name one task produced is one section,
  `### <name>`, as before. A name several tasks produced is a section
  `### <name> (<n> outputs, one per task)` holding one sub-section per task,
  `#### <name> from task <taskId> (<template>)`, with a `params:` line that
  tells the tasks apart (it holds the directory, the file or the area).
- When one of several producers of a name failed or was skipped, the report
  task runs on the others and is told that this task's output under the name
  is absent, with the task's id and its reason, and that the other outputs
  under the name are available. It used not to be told: the name counted as
  present. When only one output of the name is left, it is still shown in the
  per-task form (`### <name> (1 output, one per task)`), so the report can say
  which task it came from.
- A task that is not the report task runs when a name it consumes has at least
  one output, and receives all that exist. It is not told which producers
  failed; that list goes to the report task only.
- `metadata.tasksAnalyzed` of a report is the number of outputs it was written
  from, summed over the names.
- A plan in which every name has one producer gives its report task the same
  input as before, byte for byte.

The report task's input now grows with the number of producers. A plan large
enough can therefore fail at its report task with the model's own reason
(`Prompt is too long`) where it used to return a report written from one
output of many. That report was wrong. An input too large for one pass is the
subject of Story s3 of the analyzer Epic (`b9d5c5c4`), which is to bound it;
nothing here shortens or splits the input.

### A run that stops says so

- An error that nothing inside the run catches no longer leaves the run
  record reading `in-progress`: the record is written as `failed` at the stage
  the run had reached, with `internal-error` and the error's message, and that
  failure is the run's result. An error before any stage has started is
  reported at `classify`. A record that already says how its run ended
  (`ok` or `failed`) is left as it is, and so is a record shared with another
  run still going under the same id: that run writes it.
- `run-abandoned`: a run record that is `in-progress` means a run is live in
  the daemon. A record left `in-progress` with no live run behind it (the
  daemon was restarted, or the run's process died) is **abandoned**. The
  status request (`analyze.run.status`) rewrites it as `failed` with
  `run-abandoned` at the stage it had reached and returns it so; the purge
  request (`analyze.run.purge`) removes it without `force`. A record of a run
  that is live is returned unchanged and its purge is refused with
  `run-in-progress`, as before. A record that is `ok` or `failed` is never
  changed by a reader.
- Starting a run under the id of a record left `in-progress` replaces that
  record with the new run's first record; a completed run asked for again
  returns its stored result, as before.
- For an error that escapes the run altogether, the daemon's response carries
  the stage of the run record where it used to say `classify` always.

### The scope is checked once before planning

After the run context is built and before the planner is asked, the run
resolves its scope for its kind of source. In practice this ends one case
early: a **docs** run on a scope that no registered repo contains, or one
with no stored entities, now fails at stage `plan` with `scope-not-indexed`
and no plan is made. Before, it was planned and then failed in every task. A
generic run is not checked here. A pairing the table refuses still fails at
stage `classify` with `scope-ref-kind-target-mismatch`.

### A request with no prompt

`analyze.run.start` accepts the empty string as `userPrompt` when `targetHint`
states the kind of source: the run is then unfocused. With no `targetHint` the
empty string is refused with `invalid-params`, and the message says a kind of
source must be stated, because there would be nothing to classify. A prompt of
only white space is not empty and is accepted in both cases, as before.

### Note for clients that mirror these types

The plan of this work called this the note for the IDE repository. That
repository is no longer maintained; the clients are the VS Code and JetBrains
plugins in this repository, and neither calls the plan-tree run requests
today. A client
that mirrors the daemon's types needs:

- the optional `code` on each entry of `tasksFailed` and on a task record (a
  mirror that rejects unknown fields rejects an entry that carries one);
- `run-abandoned` and `internal-error` as codes a run record's `error` can
  carry when the status request returns it;
- `invalid-params` for an empty `userPrompt` with no `targetHint`, and an
  empty `userPrompt` being valid with one.

---

## What a build records about its tests

When a Task (or a standalone Story) is submitted to the build validation gate
(`insrc_build_step`, `phase: 'validate'`), the daemon runs the typecheck and the
tests itself, and keeps what the tests did in the Story's **test record**:
`TESTS.md` in the Story's folder, beside `PLAN.md` and `BUILD.md`, with its
data in `.insrc/artifacts/TESTS-<epicHash>-<storyId>.json`.

### Telling the gate which tests carry each planned test

A plan names its tests in prose. At the validate turn the builder passes
`tests`, one entry per named test:

```json
{ "name": "<the test's text, exactly as the plan states it>",
  "cases": [ { "file": "src/x/__tests__/x.test.ts", "title": "<the test's title, as the file declares it>" } ] }
```

The daemon runs each mapped file on its own and reads a result for every case:

| Result | Meaning | Does the Task pass the tests check? |
|---|---|---|
| `pass` | the test of that title ran and passed | yes |
| `fail` | it ran and failed | no |
| `skipped` | the runner skipped it (a skip or a todo) | no: a skipped test proves nothing |
| `not found` | no test of that title ran in that file | no |

The check also fails when a file exits with a non-zero code, times out, or
when a named test has no case at all. A title is matched at any depth of
nesting, by its own title.

For a `live` or `smoke` test the daemon cannot run (it needs a model, a running
daemon or a person), the entry carries `reported` in place of, or beside, its
cases: `{ "result": "pass" | "fail", "evidence": "<where the proof is>" }`. It
is recorded as reported by the builder, not run by the gate, and is shown apart
in the record. A reported `fail` fails the check. A reported result on a test of
any other level is refused.

Other rules:

- A later validate turn of the same Task may omit `tests`: the mapping stored
  in the record is used. A supplied mapping replaces it.
- Without a mapping, a test name that begins with `<file>.test.ts:` is run by
  that file, as before; any other name has nothing to run and fails the check.
- A wrong mapping (a name the Task does not have, a file that is not a tracked
  `.test.ts` file of the repository, an empty title, a key the shape does not
  have) is refused with the error `invalid-test-mapping`, which lists every
  fault. Nothing is run and nothing is written.
- A Trivial standalone build names no tests: `tests` is ignored and the test
  files its commit touched are run.

### The settings file: repo-config.json

The daemon keeps each registered repository's settings (its tracker, its build commands, its git hooks) in
`~/.insrc/repo-config.json`, a file of the shape `{ default?, repos? }`. The daemon is the only writer; the terminal, VS Code and
JetBrains edit it through the `repo.settings.*` methods. GitHub is only one of the repo types it serves, which is why the file
is not named after it. `INSRC_REPO_CONFIG` overrides the location (the tests use it); the older `INSRC_GITHUB_CONFIG` is no
longer read.

The file was `~/.insrc/github.json`. At the first boot of an updated daemon, straight after its directories are ensured and
before anything reads the file, an existing `github.json` is moved to `repo-config.json`. The new name is published
atomically and without replacing anything, as a hard link (the file system refuses it when the destination exists; NTFS and
ReFS support hard links, so this holds on Windows) or, for a symbolic-link `github.json`, a new symbolic link to the same target
(on Windows that needs the privilege to create links, and without it the move fails and is retried). Nothing is copied. Then the
old name is removed by claiming it: `github.json` is renamed to a name only the daemon knows, and only that name is ever
deleted, so a `github.json` that an editor saves at any moment is never deleted by mistake. If what was claimed is not the file
that was published, an editor had replaced it, and it is linked back under `github.json` so both files are kept; `github.json`
is briefly absent while it is claimed. The daemon never deletes `repo-config.json`, and a `repo-config.json` that another process creates at any point
before it is published is never replaced. On a volume without hard links (FAT, exFAT, some shares) the move fails, is logged
with a note to rename the file by hand, and is tried again at the next boot; a copy would be neither complete nor
non-replacing with the calls the daemon has, so it is not attempted. This is the same on Linux, macOS and Windows. If both files
exist, whatever they hold, neither is touched, `repo-config.json` is the one the daemon reads, and the boot logs that both
exist; this is also what an interrupted move leaves, or one where Windows refuses to delete a file another program has open,
and the leftover `github.json` is harmless and can be deleted by hand. A move that fails is logged and tried again at the next
boot, and never stops the daemon starting. The move is skipped when `INSRC_REPO_CONFIG` is set.
A `github.json` created by hand afterwards is ignored: the settings now live in `repo-config.json`, and the settings methods are
the way to change them. To go back to an older daemon, rename the file back by hand, because the older daemon reads
`github.json` and would see no settings.

#### The schemaVersion at the root, and the migration it decides

`~/.insrc/repo-config.json` may carry an integer `schemaVersion` beside `default` and `repos`. It records which one-time
migrations this install has had, so each runs once, however many commits an update skips: the stored number decides, never a
commit id. The daemon is the only writer; it stamps the field through the same queue and the same verified write as every other
setting, keeps `default`, `repos` and any other root key, and never lowers the value. A repository setting written later (with
`repo.settings.set` or at `repo.add`) keeps it.

At every boot, after the registry is loaded, the daemon starts a pass in the background and does not wait for it, so it never
delays startup and a failure never stops the daemon (the boot log carries its result). The work of one repository is synchronous file
I/O, so step 1 hands the event loop back before each repository, and a large registry or a slow file system leaves timers and the rest
of boot running. The pass compares the stored value with the
one this daemon expects, which is currently 1 (step 1: apply the build defaults to every registered repository, the same function
`repo.buildDefaults.migrate` runs):

| Stored `schemaVersion` | What the pass does | Result `status` |
|---|---|---|
| absent, `null` or `0` (also a missing file) | runs every step numbered above it, in order, and stamps the highest version whose steps ran clean | `applied` |
| below the expected version | runs the steps above it, in order, and stamps the highest clean version | `applied` |
| equal to the expected version | nothing is run and nothing is written | `up-to-date` |
| above the expected version (written by a newer daemon, then rolled back) | nothing is run and nothing is written; the value is never lowered | `newer-schema` |
| present but not a non-negative integer | nothing is run and nothing is written; it is not taken as 0, which would run the migration again | `schema-version-invalid` |
| the file cannot be read (malformed JSON, a non-object top level, `default` or `repos`) | nothing is run and the file is not overwritten | `file-unreadable` |

Other outcomes: a step that reports a failed write for any repository (`not-clean`) or throws (`failed`) stops the pass, and only
the highest earlier clean version is stamped, so the step runs again at the next boot; repositories that already hold commands
report `already-set`, so running it again is harmless. A registry that cannot be listed (`registry-unreadable`) runs nothing, and a
stamp that cannot be written (`failed`) leaves the version unstamped, so the steps run again at the next boot. The migration may run
again at each boot until the stamp can be written, and a command you cleared in between could be applied once more.

At the first boot of the updated daemon on an existing install the version is absent, so step 1 runs once over every registered
repository and 1 is stamped; a fresh install creates the file with `schemaVersion` 1. Later boots find it current and do nothing.
A command you clear on purpose afterwards is not applied again at boot, because the version is current; only a manual
`repo.buildDefaults.migrate` applies it again, and that method neither reads nor writes `schemaVersion`, so it can neither cause
nor suppress the boot run. Removing the value, or lowering it by hand, makes the pending steps run once more at the next boot. Two
daemons that boot at nearly the same time may both run step 1; it never overwrites an entry that sets a key and the stamp is an
atomic write, so the result is the same, and the window is not locked.

### Build commands

The gate runs the typecheck and the tests itself, and the prompts name them to the builder. Which commands those are depends on
the project, which the daemon tells from the files at the repository root:

| Root file | Project type |
|---|---|
| `package.json` | node |
| `pyproject.toml`, `setup.py` | python |
| `go.mod` | go |
| `Cargo.toml` | rust |
| `pom.xml`, `build.gradle`, `build.gradle.kts`, `build.sbt` | jvm |

Several types at the root, or none, is `unknown`; a file in a subdirectory is never read.

- **A Node project with no setting** is gated as it always was: `npx tsc --noEmit` (also in each other tsconfig project that
  owns a touched file) and `npx tsx --test-force-exit` per test file, read as TAP, with a result for every named case.
- **A project of another type with no setting** gets no gate run: the typecheck and tests checks are reported as `ok: false`
  with the note "the gate ran nothing", so the build does not read as passed. A repository registered with `repo.add` does not
  stay in this state for a type that has typical commands: see [Defaults at repo add](#defaults-at-repo-add). The builder's prompt names the commands typical
  for the type (for example `go vet ./...` and `go test ./...`) as guidance only, and the judge is told the daemon ran nothing.
- **A project that states its commands** gets an independent run. The commands are settings of one registered
  repository, so there is no global default: each repository sets its own, in its entry of `~/.insrc/repo-config.json`, through
  `repo.settings.set` (the terminal settings screen, the VS Code Repo Configuration page and the JetBrains repo settings each list
  them as a "Build" section of their own; the daemon is the only writer of the file):

```json
{ "repos": { "/home/me/work/svc": {
  "typecheckCommand": "mypy src",
  "testCommand": "pytest -q",
  "resultFormat": "exit-code"
} } }
```

| Key | Meaning |
|---|---|
| `typecheckCommand` | the typecheck command line, split on spaces (no shell quoting); run in the repository root |
| `testCommand` | the test command line, split on spaces; each test file is appended and run on its own |
| `resultFormat` | `exit-code` (the default): a file passes when its command exits 0, and a named test's cases take their file's exit code, which the record says; or `tap`: the command must print TAP (it is given `--test-reporter=tap` and a report destination, as the Node runner is) |

The two commands are set together. A key that is absent is not set (`repo.settings.set` with `null` removes one); a command
that is empty is refused when it is set, and so is a result format other than `tap` or `exit-code`. If a repository's
entry still holds a bad value, or `repo-config.json` cannot be read, the build phase returns the error `invalid-command-setting`,
naming the key, before any prompt is built, check is run or record is written; a build never falls back to a default on a
setting it could not read. The keys are rows of the repo settings table (`REPO_TRACKER_FIELDS`, group `Build`), not rows of the
daemon's settings catalog, and only a registered repository can set them. The extra tsconfig projects are checked only for
the Node default.

#### Defaults at repo add

`repo.add` stores the project type's typical commands for the new repository, with no client prompt (registration is mostly
non-interactive, so the terminal, VS Code and JetBrains do nothing extra at add). After the repository is registered and
indexing has started, the daemon reads the repository's own entry of `~/.insrc/repo-config.json`; when the entry sets none of
`typecheckCommand`, `testCommand` and `resultFormat`, and the type has typical commands, it writes all three in one write, so a
lone command is never left:

| Project type | `typecheckCommand` | `testCommand` | `resultFormat` |
|---|---|---|---|
| python | `mypy .` | `pytest` | `exit-code` |
| go | `go vet ./...` | `go test ./...` | `exit-code` |
| rust | `cargo check` | `cargo test` | `exit-code` |
| jvm | `mvn -q compile` | `mvn -q test` | `exit-code` |

A Node project is left alone (it already has the Node default), and so is an `unknown` type, which has no typical commands.
Nothing is ever overwritten: an entry that sets any one of the three keys is kept as it is. The `repo.add` reply carries the
outcome as `buildDefaults`: `{ applied: true, projectType }`, or `{ applied: false, reason }` with the reason `already-set`,
`node-default`, `no-typical-commands` or `write-failed` (with a `note`). A failure, including an unreadable `repo-config.json`,
is logged and never fails the add; the repository is registered regardless and keeps today's behaviour of no gate run.

A default is a typical command, not a verified one: the daemon does not check that `mypy`, `go`, `cargo` or `mvn` is
installed or that it fits the project. If it does not, the gate fails with that command's output until the setting is edited,
in the repository's "Build" section of the Repo Configuration page (or with `repo.settings.set`; `null` clears a key).

#### Record format at repo add

The `repo.add` reply also carries `conversion`, which says what format the repository's workflow records are in (Story
e1bfe4a4 s4). The daemon works it out after registering the repository and never fails the add because of it:

| `schema` | `conversion` | When |
|---|---|---|
| `current` | `not-needed` | `.insrc/schema.json` names version 2. The preview is not run. |
| `none` | `not-needed` | No marker and no workflow record under `.insrc/artifacts`. Such a repository is admitted straight away; its marker is written with its first record. |
| `older` | `offered` | Records without a version-2 marker, and the read-only conversion preview found nothing blocking. `changes` is the number of changes the preview lists. |
| `older` | `failed` | The preview found problems, or refused the repository (not a git repository, a merge in progress, uncommitted changes under `.insrc/artifacts` or `docs/epics`), or could not run. `failures` lists `{ path, reason }`, one per problem or uncommitted path; a refusal that names no path is one entry with path `.`. An unreadable marker is one entry naming `.insrc/schema.json`. |

`repo.add` never reports `converted`: it writes no file in the repository (the preview opens no store, sidecar or tracker).
The client offers the conversion on the user's yes and runs it with `repo.convert` (`mode: 'apply'`). An apply that fails
part-way restores the record files to their committed state from git and answers `{ error, failures }`, where `failures`
lists each record it could not convert as `{ path, reason }` with the path relative to the repository. When that restore
itself fails, the error names the commands that undo it by hand. A conversion that stopped part-way under an older build is
refused until its changes are restored or committed.

An already-registered repository is converted from the IDE: `insrc: Convert workflow records` in VS Code, or Tools >
Convert insrc Workflow Records in JetBrains. Both run `repo.convert` preview first. Its reply carries `needed`: true while the
repository is below the current schema, so a repository whose only change is its version-1 marker (no workflow record) is
still offered the conversion although `plan.changes` is empty. The refusal of an unconverted repository names these commands.

#### buildSetup and the Build section

`repo.settings.get` (and the reply of `repo.settings.set`) carries a read-only `buildSetup` beside the values:

```json
{ "projectType": "python", "commandsSource": "none",
  "suggestion": { "typecheckCommand": "mypy .", "testCommand": "pytest", "resultFormat": "exit-code" } }
```

`commandsSource` is what the gate would use: `node-default`, `repo-setting`, `none` (no commands), or `invalid` (the stored
commands are refused, with a `note`). `suggestion` is present only for a repository with `none` whose type has typical commands, for
example one registered before the add-time defaults, or whose commands were cleared. A daemon that sends no `buildSetup` is
shown as before.

Each client shows the Build rows (`typecheckCommand`, `testCommand`, `resultFormat`) as a section of their own on its Repo
Configuration page, beside the Tracker rows. For a repository with `none` the suggestion is the placeholder of each unset row
and the page offers a "Use suggested build commands" action; it is never offered for a repository that has commands. The action
writes the three keys through `repo.settings.set` only when it is used, one consent in VS Code, and clears the keys already
written when one is refused, so no lone command is left. In the terminal, press `u` on the settings screen; in VS Code and
JetBrains it is a button in the Build section.

#### Migrating repositories registered before the defaults

`repo.add` stores the defaults only for a repository added from now on, so a repository registered earlier has none of the three
keys. The daemon applies them once by itself, at the first boot after the update (see the schemaVersion above), so running `repo.buildDefaults.migrate` is no longer needed; the method stays for running it by hand (it takes no parameters). It
walks the registered repositories in registry order, calls the same function `repo.add` uses for each, one at a time, and returns

```json
{ "ok": true,
  "repos": [ { "repo": "/home/me/work/svc", "outcome": { "applied": true, "projectType": "python" } },
             { "repo": "/home/me/work/web", "outcome": { "applied": false, "reason": "node-default" } } ],
  "counts": { "applied": 1, "already-set": 0, "node-default": 1, "no-typical-commands": 0, "write-failed": 0 } }
```

`counts` has a key for every outcome and adds up to the number of repositories. The rules are those of the add-time defaults:
a repository whose entry sets any one of the three keys is kept as it is (`already-set`), Node and unknown repositories are not
written, and a failed write (including an unreadable `repo-config.json`, which fails every repository and leaves the file as it was)
is that repository's `write-failed` outcome and does not stop the others. Running it again changes nothing for the repositories
it already set. If the registry cannot be listed the reply is `{ "ok": false, "error": { "code": "registry-unreadable", "message": "..." } }`
and nothing is written. Only `~/.insrc/repo-config.json` is written, through the daemon's writer; no file of a repository is.

Two limits. A command you cleared on purpose (with `repo.settings.set` and `null`) is applied again the next time the method
is run, because nothing records a clear; the boot pass does not do this once its version is stamped. And the function reads a repository's entry and then writes it, as separate steps, so a
`repo.settings.set` that lands between the two can be overwritten; that is the same window as at `repo.add`.

A build phase reads a repository's setting once, when it starts, and uses that one profile for its mapping check, its check
plan and its prompts, so an edit made while a build runs takes effect from the next phase. The builder's instructions for the
`tests` mapping follow the profile too: they name the test files the project may map (native ones for a configured non-Node
project) and say whether each case is checked on its own (`tap`, and the Node default) or takes its file's exit code
(`exit-code`; the record says so), or that the gate runs nothing when the repository states no commands.

Test file names follow the commands. For a project that is not a Node one and whose commands a repo setting states, a case of the `tests` mapping may
name any tracked file of the repository (not only a `.test.ts` file), and a Trivial build runs the test files its commits
touched by the project type's own naming: `test_*.py`, `*_test.py` (python), `*_test.go` (go), `tests/*.rs` (rust), files under
`src/test/` (jvm), or a `tests/` or `__tests__/` directory (unknown). Everywhere else, a Node project with commands of its own included, the rule is as before: a case's file is a
tracked `.test.ts` file, and a Trivial build runs the `.test.ts` files in `__tests__` directories.

### What the record holds

One section per Task, replaced when that Task is validated again: the commit
and time of the run, whether the tests check passed, each named test with its
cases and their results, the results reported by the builder with their
evidence, each file run with its exit code, and any test that failed in those
files outside the named cases. The whole output of each file's run is written
to a file under the system's temporary directory, and its path is returned in
the verdict's evidence; nothing is cut from it.

The record is written straight after the tests are run, before the verdict is
judged, so it is there also when the judging session fails. `BUILD.md` links to
it and holds no results of its own.

The test record is a record of what was run. It cannot be approved or rejected:
`insrc_workflow_approve` returns its path in `skipped[]` with a reason that
begins `not-approvable:`.

## Typed tool results and failure kinds

The daemon's tool registry is the one layer that runs git, gh, Jira and the other external tools. Code that calls a tool (a workflow stage, a daemon service) does not parse text: it gets a typed result, or a typed failure.

### Only tools that code calls need an output schema

A tool may declare an `outputSchema` (a typebox schema) beside its `inputSchema`. The rule:

- A tool that **code** calls must declare both schemas. `callTool(tool, input, deps)` takes the tool *definition*; the input and the result are typed from its schemas with no cast, and a tool with no `outputSchema` does not compile (`src/daemon/tools/call-tool.type-test.ts` proves it, and `npm run build` checks it).
- A tool that only an **agent** calls (the model reads its text) needs no output schema and is run and returned exactly as before. Registration is unchanged.

For a tool that declares an `outputSchema`, `executeTool` checks the input before the tool runs (a bad argument is reported by field name and nothing is run) and checks `ToolResult.data` after it. A result that does not fit is never passed on: it comes back as a failed result with `failure.kind` `schema-mismatch`, the failing paths in the message, the data dropped and the tool's own output, truncated, in `failure.original`.

### Text-only CLIs: `convertText`

A tool whose CLI gives no structured output turns its text into the declared shape with `convertText` inside the tool. It never trusts the model:

1. The first two attempts run on the `tools.convert` role (default tier `cheap`). Only if both fail, two more run on `tools.convert.escalate` (default `mid`). Both roles can be reassigned with `roleTiers` like any role.
2. Every value must fit the schema **and** every key value the caller names (identifiers, numbers, paths, status words) must occur in the raw text (case and whitespace ignored, token boundaries respected, so `12` is not found in `123`). A value that fails is retried with the problem named, and a made-up value never reaches the caller.
3. Conversions run one after another, never in parallel.
4. With no conversion provider configured, or a failure on every attempt, the tool fails with `conversion-failed` and the raw text in `failure.original`. There is no fallback to unconverted text.

### Failure kinds

A failed result carries `failure: { kind, message, original?, denial? }`. `kind` is one of `missing-tool`, `missing-signin`, `unreachable`, `timed-out`, `rejected`, `conversion-failed`, `schema-mismatch`, `denied`. A `denied` failure also names why: `declined`, `timed-out`, `no-client` or `cancelled`. The `output`, `success` and `error` fields keep their old meaning, so the agent loop reads what it always read. The tracker adapters map these onto the tracker port's four kinds with `toPortFailure` (`src/daemon/tools/failure-mapping.ts`).

## Asking before a tool runs

Every tool declares an **approval class**, and the executor asks the user before it runs a call that needs a yes. There are three classes:

| Class | Asks | Example |
| :--- | :--- | :--- |
| `none` | never | reading a file, `git status` |
| `common` | per the setting below | `git commit`, `gh pr create`, `ssh_exec`, an HTTP `POST` |
| `destructive` | **every time, in every mode** | `k8s_delete`, `cloud_aws_s3_rm`, `cloud_aws_ec2_terminate` |

A tool's class is the `approval` field on its definition: a class, or a function of the input that gives the class of that one call (`git_branch` is `none` for `list` and `common` for anything else). A tool with no field is `none`. Today the eight builtins that were marked destructive (`cloud_aws_cloudformation_delete`, `cloud_aws_ec2_terminate`, `cloud_aws_s3_rm`, `cloud_az_vm_delete`, `cloud_gcp_compute_delete`, `cloud_gcp_run_delete`, `cloud_gcp_storage_rm`, `k8s_delete`) are `destructive`; every other tool that used to need approval is `common`. Later work marks individual git, gh and Jira operations destructive.

### When a common call asks

The effective mode decides: it is the chat session's **edits mode** when the call came from a chat (`Manual`, `Edit Automatically`, `Auto`), and otherwise the global setting `tools.commonApproval` in `~/.insrc/config.json` (`manual`, `edit-auto` or `auto`; default **`auto`**). `manual` and `edit-auto` ask; `auto` does not. The setting is read on each call, so a change applies without a restart; an unknown value reads as `auto` and is logged.

A destructive call ignores all of this: no setting, chat mode, argument or caller identity skips the question, and the daemon is the only place the question is held, so no caller can supply or replace it.

`permissions.mode` (`validate` or `auto-accept`) is retired. Nothing read it; `tools.commonApproval` is the one tool-approval setting, and a daemon boot strips the old key from an existing config.

### How the question reaches you

The daemon holds each pending request, with a 300 second wait. A client (the terminal client, the editor) opens the `approval.subscribe` stream when it attaches and receives each request as a `gate` frame: the tool, the repository, the exact arguments (long values truncated for display), a preview and the time left. It answers with one `approval.answer` call (`{ requestId, decision: "approve" | "decline" }`, reply `{ accepted }`). The first answer wins; the others see their prompt close.

The arguments in a request are a display copy: values under keys that look secret (password, token, api key, credential, authorization, cookie and the like) are shown as `[redacted]`, strings over the display limit are cut with their full length noted, and cyclic or very deep values are summarised. The call that runs is the original, untouched. A client answers a request only when the answer carries its own `requestId`, and an answer that arrives after the 300 second expiry is not accepted (`{ accepted: false }`); the client then tells you the request is no longer open. If the client cannot send your answer, the prompt comes back with the reason.

The call is **denied, and the tool does not run**, when you decline, when nobody answers in time, when no client has the stream open, or when the caller cancels. The caller gets a failed result with kind `denied` and a reason (`declined`, `timed-out`, `no-client`, `cancelled`). Closing the last client resolves every pending request as `no-client`; pending requests are not kept across a daemon restart, and the clients reopen the stream by themselves.

In the terminal client the question appears above the panes and takes the keys until answered (`y` approve, `n` decline). In the editor it is a warning toast with Approve and Decline; VS Code cannot dismiss a toast programmatically, so after a cancel the old toast stays on screen but a click on it sends nothing. The toast also has **Show details**, which opens the full call as JSON and then asks again.

## Rules that follow a tool

A rule that must follow an operation, such as refreshing tracker status after a push, is registered once against the tool and runs after every successful call of it, whoever made the call (an agent, the daemon or a workflow). Callers cannot attach rules; they are registered in code at daemon start-up with `registerToolHook({ id, toolId, run })` from `src/daemon/tools/hooks.ts`.

- **When it runs.** `executeTool` runs the rules at its two success exits: after the tool succeeded and, where the tool declares an output schema, after the result fit it. A failed, denied, rejected or schema-mismatch call runs no rule. Rules run one at a time, in registration order.
- **The report.** A rule signals failure by throwing or rejecting. The call stays a success; its result gains `hookFailures` (`[{ hookId, message }]`, the message cut to 500 characters) and one `[hook failed] <hookId>: <message>` line per failure at the end of `output`, so a caller that reads only the text is told too. `callTool` carries `hookFailures` onto its typed success result. With no rule registered, or none failing, the result is the very object the tool returned.
- **Canonical ids.** A rule is registered under the tool's canonical id. A call through an alias runs the same rules, once. `registerToolHook` throws at start-up on a duplicate `toolId` and rule id, an empty id, or an alias of an already registered tool.
- **A copy per rule.** Each rule is given its own `structuredClone` of the input and the result, so nothing it does to them, nested data included, reaches the caller or the next rule. A result that cannot be copied is reported as that rule's failure, and the rest still run. The rule's context is `{ toolId, input, result, caller }`; `caller` is the call's `deps.caller` and can be unset.
- **No cancellation bound.** The stage awaits each rule. A rule that never settles holds the call until it does; neither `executeTool` nor `callTool` races the call against cancellation. Rules are repository code, so a hanging rule is a defect in that rule.

## The git tools

The daemon has 34 git tools. The 22 that existed keep their ids and inputs; each now declares a typed result that the
executor checks, returns a failure kind on every failed result, and decides its approval class from the call.

- **Twelve tools are new** and let code stop running git itself: `git_rev_parse`, `git_rev_list`, `git_ls_files`,
  `git_ls_tree`, `git_cat_file` (one rev or many through `cat-file --batch`, bytes as utf8 or lossless base64,
  isolated from the environment by default), `git_for_each_ref` (`contains`, `merged`, `noMerged`, `pointsAt`),
  `git_symbolic_ref` (get, set, delete), `git_show_ref` (with `exists`), `git_merge_base`, `git_hash_object`,
  `git_path_history` and `git_fetch_refs`.
- **Destructive calls ask in every mode**, including auto: a hard reset, a forced push (any force flag, a `+` refspec) and
  a push that deletes a remote ref (`:dev`), branch and tag delete, stash drop and clear, a forced worktree remove, a
  checkout of a path or with discard, `git_symbolic_ref` delete, and `git_fetch_refs` with a forced refspec into a ref that
  is not under `refs/remotes/`. Reads are none.
- **A lookup made after a change keeps its placeholder and says so**: the result stays a success and `data.warnings` names
  the read that could not run. A read that decides the call (the current branch, the staged count, whether a reset needs a
  force push, whether a commit was already pushed) stops the call before anything is changed.
- **A ref goes before the option terminator and a path after `--`**; a ref that starts with `-` or any argument with a NUL
  is refused.
- **Failure text is not a compatibility surface**; the tool ids, the input schemas and the `success` and `error` fields are.

### What of git each tool covers

Story s4 covers the rows marked `covered`; the rows marked `assigned` belong to Story s8, which adds the tools for them;
`excluded` ones are not offered, with the reason. The table is rendered from `src/daemon/tools/builtins/git/coverage.ts`
and a test keeps this copy equal to it.

<!-- git-coverage:start -->
| Command | Operation | Owner | Tools or reason |
| --- | --- | --- | --- |
| add |  | covered | git_stage |
| annotate |  | covered | git_blame |
| blame |  | covered | git_blame |
| branch |  | covered | git_branch |
| cat-file |  | covered | git_cat_file |
| checkout |  | covered | git_checkout |
| cherry-pick |  | covered | git:cherry-pick |
| commit |  | covered | git_commit, git_amend |
| config |  | covered | git_config (built by s7) |
| diff |  | covered | git_diff |
| diff-tree |  | covered | git_diff_tree (built by s9) |
| fetch |  | covered | git_fetch, git_fetch_refs |
| for-each-ref |  | covered | git_for_each_ref |
| hash-object |  | covered | git_hash_object |
| log |  | covered | git_log |
| ls-files |  | covered | git_ls_files |
| ls-remote |  | covered | git_ls_remote (built by s7) |
| ls-tree |  | covered | git_ls_tree |
| merge |  | covered | git_merge |
| merge-base |  | covered | git_merge_base |
| merge-tree |  | covered | git_merge_tree (built by s9) |
| pickaxe |  | covered | git_path_history |
| pull |  | covered | git_pull |
| push |  | covered | git_push |
| rebase |  | covered | git_rebase |
| refs |  | covered | git_for_each_ref, git_show_ref, git_refs |
| remote |  | covered | git_remote |
| reset |  | covered | git_reset |
| rm |  | covered | git_rm (built by s7) |
| rev-list |  | covered | git_rev_list |
| rev-parse |  | covered | git_rev_parse |
| revert |  | covered | git_revert |
| show |  | covered | git_show |
| show-ref |  | covered | git_show_ref |
| stage |  | covered | git_stage |
| stash |  | covered | git_stash |
| status |  | covered | git_status |
| switch |  | covered | git_branch |
| symbolic-ref |  | covered | git_symbolic_ref |
| tag |  | covered | git_tag |
| update-ref |  | covered | git_update_ref (built by s7) |
| unpack-file |  | covered | git_cat_file |
| whatchanged |  | covered | git_path_history |
| worktree |  | covered | git_worktree |
| stash | list | covered | git_stash |
| stash | show | covered | git_stash |
| stash | push | covered | git_stash |
| stash | pop | covered | git_stash |
| stash | apply | covered | git_stash |
| stash | drop | covered | git_stash |
| stash | clear | covered | git_stash |
| stash | branch | covered | git_stash |
| stash | create | covered | git_stash |
| stash | store | covered | git_stash |
| stash | export | covered | git_stash |
| stash | import | covered | git_stash |
| stash | save | excluded | deprecated spelling of stash push |
| worktree | list | covered | git_worktree |
| worktree | add | covered | git_worktree |
| worktree | move | covered | git_worktree |
| worktree | remove | covered | git_worktree |
| worktree | prune | covered | git_worktree |
| worktree | lock | covered | git_worktree |
| worktree | unlock | covered | git_worktree |
| worktree | repair | covered | git_worktree |
| remote | list | covered | git_remote |
| remote | get-url | covered | git_remote |
| remote | add | covered | git_remote |
| remote | rename | covered | git_remote |
| remote | remove | covered | git_remote |
| remote | set-url | covered | git_remote |
| remote | show | covered | git_remote |
| remote | prune | covered | git_remote |
| remote | update | covered | git_remote |
| remote | set-head | covered | git_remote |
| remote | set-branches | covered | git_remote |
| remote | set-url --add | covered | git_remote |
| remote | set-url --delete | covered | git_remote |
| branch | list | covered | git_branch |
| branch | create | covered | git_branch |
| branch | delete | covered | git_branch |
| branch | merged | covered | git_for_each_ref |
| branch | no-merged | covered | git_for_each_ref |
| branch | points-at | covered | git_for_each_ref |
| branch | contains | covered | git_for_each_ref |
| branch | show-current | covered | git_rev_parse |
| branch | rename | covered | git_branch |
| branch | copy | covered | git_branch |
| branch | set-upstream-to | covered | git_branch |
| branch | unset-upstream | covered | git_branch |
| branch | edit-description | covered | git_branch |
| tag | list | covered | git_tag |
| tag | create | covered | git_tag |
| tag | delete | covered | git_tag |
| tag | verify | covered | git_tag |
| tag | sign | covered | git_tag |
| refs | list | covered | git_for_each_ref |
| refs | exists | covered | git_show_ref |
| refs | verify | covered | git_refs |
| refs | migrate | covered | git_refs |
| refs | optimize | covered | git_refs |
| reflog | show | covered | git_reflog |
| reflog | list | covered | git_reflog |
| reflog | exists | covered | git_reflog |
| reflog | expire | covered | git_reflog |
| reflog | delete | covered | git_reflog |
| reflog | write | covered | git_reflog |
| reflog |  | covered | git_reflog |
| am |  | covered | git_patch |
| apply |  | covered | git_patch |
| archive |  | covered | git_patch |
| backfill |  | covered | git_maintenance |
| bisect |  | covered | git_tree |
| bugreport |  | covered | git_patch |
| bundle |  | covered | git_patch |
| check-attr |  | covered | git_inspect |
| check-ignore |  | covered | git_inspect |
| check-mailmap |  | covered | git_inspect |
| check-ref-format |  | covered | git_inspect |
| checkout-index |  | covered | git_tree |
| cherry |  | covered | git_inspect |
| clean |  | covered | git_tree |
| clone |  | covered | git_setup |
| column |  | covered | git_text |
| commit-graph |  | covered | git_maintenance |
| commit-tree |  | covered | git_objects |
| count-objects |  | covered | git_inspect |
| describe |  | covered | git_inspect |
| diagnose |  | covered | git_patch |
| diff-files |  | covered | git_inspect |
| diff-index |  | covered | git_inspect |
| diff-pairs |  | covered | git_inspect |
| fast-export |  | covered | git_patch |
| fast-import |  | covered | git_objects |
| fmt-merge-msg |  | covered | git_text |
| format-patch |  | covered | git_patch |
| fsck |  | covered | git_inspect |
| fsck-objects |  | covered | git_inspect |
| gc |  | covered | git_maintenance |
| get-tar-commit-id |  | covered | git_inspect |
| grep |  | covered | git_inspect |
| index-pack |  | covered | git_objects |
| init |  | covered | git_setup |
| init-db |  | covered | git_setup |
| interpret-trailers |  | covered | git_text |
| last-modified |  | covered | git_inspect |
| mailinfo |  | covered | git_text |
| mailsplit |  | covered | git_text |
| maintenance |  | covered | git_maintenance |
| merge-file |  | covered | git_tree |
| merge-octopus |  | excluded | a merge strategy driver that git merge runs itself (git merge -s octopus); a person does not run it directly |
| merge-ours |  | excluded | a merge strategy driver that git merge runs itself (git merge -s ours); a person does not run it directly |
| merge-recursive |  | excluded | a merge strategy driver that git merge runs itself (git merge -s recursive); a person does not run it directly |
| merge-recursive-ours |  | excluded | a merge strategy driver that git merge runs itself (git merge -s recursive -X ours); a person does not run it directly |
| merge-recursive-theirs |  | excluded | a merge strategy driver that git merge runs itself (git merge -s recursive -X theirs); a person does not run it directly |
| merge-resolve |  | excluded | a merge strategy driver that git merge runs itself (git merge -s resolve); a person does not run it directly |
| merge-subtree |  | excluded | a merge strategy driver that git merge runs itself (git merge -s subtree); a person does not run it directly |
| mktag |  | covered | git_objects |
| mktree |  | covered | git_objects |
| multi-pack-index |  | covered | git_maintenance |
| mv |  | covered | git_tree |
| name-rev |  | covered | git_inspect |
| notes |  | covered | git_objects |
| pack-objects |  | covered | git_objects |
| pack-redundant |  | covered | git_inspect |
| pack-refs |  | covered | git_maintenance |
| patch-id |  | covered | git_text |
| prune |  | covered | git_maintenance |
| prune-packed |  | covered | git_maintenance |
| quiltimport |  | excluded | applies a quilt patch series; no program needs it (the user's decision, 2026-11-02) |
| range-diff |  | covered | git_inspect |
| read-tree |  | covered | git_objects |
| repack |  | covered | git_maintenance |
| replace |  | covered | git_objects |
| replay |  | covered | git_tree |
| repo |  | covered | git_inspect |
| request-pull |  | excluded | prints a summary for an email and changes nothing; no program needs it (the user's decision, 2026-11-02) |
| rerere |  | covered | git_tree |
| restore |  | covered | git_tree |
| shortlog |  | covered | git_inspect |
| show-branch |  | covered | git_inspect |
| show-index |  | covered | git_inspect |
| sparse-checkout |  | covered | git_tree |
| stripspace |  | covered | git_text |
| submodule |  | covered | git_tree |
| subtree |  | excluded | a contrib script, not part of core git and not always installed; git merge -s subtree covers the merge (the user's decision, 2026-11-02) |
| unpack-objects |  | covered | git_objects |
| update-index |  | covered | git_objects |
| var |  | covered | git_inspect |
| verify-commit |  | covered | git_inspect |
| verify-pack |  | covered | git_inspect |
| verify-tag |  | covered | git_inspect |
| version |  | covered | git_inspect |
| write-tree |  | covered | git_objects |
| checkout--worker |  | excluded | internal helper, not an operation |
| credential |  | excluded | credential helper |
| credential-cache |  | excluded | credential helper |
| credential-cache--daemon |  | excluded | internal helper, not an operation |
| credential-store |  | excluded | credential helper |
| daemon |  | excluded | server or transport role |
| difftool |  | excluded | needs a person at a terminal or a GUI |
| difftool--helper |  | excluded | internal helper, not an operation |
| fetch-pack |  | excluded | server or transport role |
| filter-branch |  | excluded | runs an arbitrary command (raw passthrough); confirmed by the user on 2026-11-02 |
| for-each-repo |  | excluded | runs an arbitrary command (raw passthrough); confirmed by the user on 2026-11-02 |
| fsmonitor--daemon |  | excluded | internal helper, not an operation |
| help |  | excluded | needs a person at a terminal or a GUI |
| hook |  | excluded | runs an arbitrary command (raw passthrough); confirmed by the user on 2026-11-02 |
| http-backend |  | excluded | server or transport role |
| http-fetch |  | excluded | server or transport role |
| http-push |  | excluded | server or transport role |
| imap-send |  | excluded | mail |
| instaweb |  | excluded | needs a person at a terminal or a GUI |
| merge-index |  | excluded | internal helper, not an operation |
| merge-one-file |  | excluded | internal helper, not an operation |
| mergetool |  | excluded | needs a person at a terminal or a GUI |
| receive-pack |  | excluded | server or transport role |
| remote-ext |  | excluded | server or transport role |
| remote-fd |  | excluded | server or transport role |
| remote-ftp |  | excluded | server or transport role |
| remote-ftps |  | excluded | server or transport role |
| remote-http |  | excluded | server or transport role |
| remote-https |  | excluded | server or transport role |
| send-pack |  | excluded | server or transport role |
| sh-i18n--envsubst |  | excluded | internal helper, not an operation |
| shell |  | excluded | server or transport role |
| submodule--helper |  | excluded | internal helper, not an operation |
| update-server-info |  | excluded | server or transport role |
| upload-archive |  | excluded | server or transport role |
| upload-archive--writer |  | excluded | internal helper, not an operation |
| upload-pack |  | excluded | server or transport role |
| web--browse |  | excluded | needs a person at a terminal or a GUI |
<!-- git-coverage:end -->

## Calls that modify files name their repository

A daemon call that writes files in a user repository must name that repository: an **absolute path of a registered repository**. The daemon
refuses mutation when the repo is missing, empty, relative, not a directory or not registered, and it never falls
back to its own `INSRC_REPO`, to the session workspace or to its own working directory. Every file or artifact path in the call is
resolved against the named repo (a relative path is joined to it) and must stay inside it, symlinks included. The MCP server and the
terminal client resolve the session workspace on their side and always send the absolute repo and absolute paths. Read-only calls keep their
session-aware resolution. The methods and step phases that write only the daemon's own stores under `~/.insrc` (`config.*`, `keys.*`,
`session.*`, `todos.*`, `db.*` and the like) are outside this rule: see `docs/plans/repo-call-audit.md` for the audit of every method.

The common gate answers `{ error, code }` (a stream call throws; a step tool answers its error envelope) with one of these codes:
`repo-missing`, `repo-not-absolute`, `repo-not-directory`, `repo-not-registered`, `path-outside-repo` and, for a later phase of a run
whose `repo` differs from the repo its state token recorded, `repo-mismatch`.

Two adapters preserve their existing validation order and result shapes. `repo.settings.set` checks the exact registered path and returns its structured `{ ok: false, error }` response before changing settings or repository hooks. `tools.call` keeps structural errors, unknown-tool and input-schema failures, cancellation and approval denial ahead of repository authorization. An otherwise admitted tool call checks the registered canonical `repoPath` immediately before execution; refusal returns an unsuccessful `ToolResult` in the normal `done` frame, with the repo refusal code in its error text. No capability or success hook runs after refusal. Caller-supplied fields cannot replace the daemon's authority check.

Retired design/code review endpoints remain callable compatibility boundaries that return the rewrite error without review work. They are read-only refusals, not repository-mutating operations. `daemon.qualificationState` reads the existing diagnostic state through the full daemon runtime and is ordinary session-class work; it is not an admin-board endpoint.

The calls the rule covers (`src/daemon/repo-call-gate.ts` builds this table from `src/daemon/repo-call-audit.ts`; a test keeps this list in step with it):

| Method or step phase | Repo param | Path params | Repo for a later phase |
| :--- | :--- | :--- | :--- |
| `artifact.feedback.add` | `repo` | — |  |
| `artifact.feedback.append` | `repo` | `artifactPath` |  |
| `build-step.implement` | `repo` | — |  |
| `build-step.validate` | `repo` | — |  |
| `mcp.register` | `path` | — |  |
| `repo.convert` | `repo` | — |  |
| `repo.gitHooks.install` | `repo` | — |  |
| `repo.gitHooks.uninstall` | `repo` | — |  |
| `repo.settings.set` | `repo` | — |  |
| `security-review-step.start` | `repoPath` | — |  |
| `team.claim` | `repoPath` | — |  |
| `team.park` | `repo` | — |  |
| `team.refresh` | `repoPath` | — |  |
| `team.release` | `repoPath` | — |  |
| `team.resume` | `repo` | — |  |
| `team.settle` | `repo` | — |  |
| `tools.call` | `repoPath` | — |  |
| `tracker.attach` | `repo` | — |  |
| `tracker.setup` | `repoPath` | — |  |
| `tracker.sync` | `repoPath` | — |  |
| `tracker.syncComments` | `repo` | — |  |
| `workflow-step.park` | `repo` | — |  |
| `workflow-step.plan` | `repo` | — | the run's state token |
| `workflow-step.resolve_question` | `repo` | — |  |
| `workflow-step.resume` | `repo` | — |  |
| `workflow-step.start` | `repo` | — |  |
| `workflow-step.step` | `repo` | — | the run's state token |
| `workflow-step.synthesize` | `repo` | — | the run's state token |
| `workflow.ackDrift` | `repo` | `artifactPath` |  |
| `workflow.approve` | `repo` | `artifactPath` |  |
| `workflow.end` | `repo` | `artifactPath` |  |
| `workflow.correct` | `repo` | `artifactPath` |  |
| `workflow.approvePipeline` | `repo` | `artifactPath` |  |
| `workflow.proposeDefinitionNote` | `repo` | — |  |
| `workflow.resolveComment` | `repo` | — |  |
| `workflow.resumeDeferred` | `repo` | `artifactPath` |  |
| `workflow.revise` | `repo` | `artifactPath` |  |
| `workflow.reviewDecision` | `repo` | `mdPath` |  |
| `workflow.run` | `repo` | — |  |
| `workflow.run.start` | `repo` | — |  |

A client that used to rely on the daemon's `INSRC_REPO` (a cron job, a script, an editor plugin that called `artifact.feedback.append` with
only an artifact path) must send `repo`.

## CLI reference

All CLI subcommands live under `~/.insrc/daemon/src/insrc/`.
Drive them with `npx --no-install tsx cli/index.ts <subcommand>`
(or wrap in your shell aliases).

### `daemon`

| Subcommand | Effect |
| :--- | :--- |
| `daemon start` | Start the background daemon. Writes `~/.insrc/daemon.pid`. |
| `daemon stop` | Send graceful shutdown RPC. Waits up to 5 s. |
| `daemon status` | Print running status, queue depth, model pull progress, LMDB size, and every registered repo's state. |
| `daemon backup <dir>` | Snapshot LMDB + Lance to `<dir>`. Safe on a running daemon (LMDB copy is transactional). |
| `daemon compact` | Reclaim LMDB free pages after heavy churn. Runs online. |

### `repo`

| Subcommand | Effect |
| :--- | :--- |
| `repo add <path>` | Register `<path>` and start indexing. Idempotent. |
| `repo remove <path>` | Unregister + purge entities, relations, sessions, turns. |
| `repo list` | List registered repos + last-indexed timestamps. |

---

## Troubleshooting

### `daemon start` says `already running — exiting`

An old daemon process is still on the socket. Two causes:

- Your last `daemon stop` timed out and the process is still
  draining (see next entry). Wait 20 s and try again.
- A pid file is stale (daemon crashed without cleanup). Remove
  `~/.insrc/daemon.pid` and `~/.insrc/daemon.sock`, then start.

`daemon-ctl.sh restart` handles both cases automatically.

### Analyze calls return empty bundles

Almost always: the repo isn't finished indexing, or the wrong
repo path was passed.

```bash
npx --no-install tsx cli/index.ts daemon status
# → [ready   ] means indexing finished
# → [indexing] means still working
# → [failed  ] means the indexer errored (check /tmp/.insrc/daemon.log)
```

Confirm `INSRC_REPO` (in the MCP registration) and any explicit
`repo` argument match a `[ready]` path exactly.

### An analyze request fails: what its error code means

A request that cannot proceed reports the actual cause. `shaper-llm-unavailable`
is reported only when a call to a model failed, and its message names the
call (`planning` or `answer writing`) and carries the provider's own words,
whichever provider served it (Ollama, the `claude` or `codex` CLI, or an MCP
sampling client).

| Code | Meaning |
|---|---|
| `scope-ref-kind-target-mismatch` | The kind of scope does not go with the kind of source (for example a code request on a data connection). The message lists the kinds allowed. |
| `scope-ref-unresolved` | The scope does not resolve: a path that does not exist; a symbol not written as `<absolute file path>#<entity name>`, or whose name matches no stored entity (or several); a connection registered in no repo (or in several). |
| `scope-not-indexed` | The scope's repo is not registered or has no indexed entities. A symbol scope always needs the index. |
| `shaper-prompt-missing` | A prompt file is missing from the install. The message names the file. When it is the answer prompt, the lookups have already run: `data` is `{ results, report }`. A missing planning prompt carries no `data`. |
| `shaper-schema-unrecoverable` | The tool loop's structured output could not be produced in the required shape. |
| `shaper-llm-unavailable` | The planning call to a model failed. No lookup has run. |
| `shaper-tool-loop-exhausted` | A free-form search reached its turn limit. What its tool calls returned is not cut and is not sent with the failure: it is written in full to a temporary JSON file (an array of `{ source, content }`), the message names the file, and `data` is `{ toolResultsFile, toolResultCount, toolResultChars }`. Only if the file could not be written does `data` carry the results themselves, as `{ toolResults }`. |
| `invalid-input` | The request was built wrongly (unknown kind of source, no intent). |
| `no-plan-for-request` | The plan for the request has no lookups. |
| `answer-step-failed` | The lookups ran and the answer could not be written. `data` is `{ reason, results, report }`: `reason` is `model-failed` (the answer-writing call failed), `invalid-answer` (its output was not in the required shape) or `invalid-bundle` (the assembled bundle failed validation); `results` is what each lookup returned; `report` is the answer report with `answerFailure` set. No other way of answering is tried. |
| `run-abandoned` | On a run record returned by `analyze.run.status`: the record was left `in-progress` and no live run stands behind it (the daemon was restarted, or the run died). The record is rewritten as failed at the stage it had reached. Raised from 2026-10-09. |

`no-plan-for-request`, `answer-step-failed` and `run-abandoned` were added on
2026-10-07 to both of the daemon's code lists (`RunErrorCode` and
`AnalyzeRpcErrorCode`). A client that mirrors those lists (the IDE repository)
needs the three new members. Two behaviours also changed for a client that
matches on codes: failures that used to arrive as `shaper-llm-unavailable`
without a model having been called now arrive under their own code, and a
plan-tree run reports the validator's own code where it used to report
`classifier-validation-exhausted`.

`answer-step-failed` is raised from 2026-10-08. Three failures changed their
code with it: a failed answer-writing call used to arrive as
`shaper-llm-unavailable`, and an invalid answer or an invalid bundle as
`shaper-schema-unrecoverable`. A client that matched the old codes for those
cases must match the new one. What the lookups found is in `data`: the
one-shot tool prints the completeness line and the reason before the code and
message, and a workflow run fails its step with the code, the reason and the
report. `insrc_analyze_step` reports a missing answer prompt under its own
code `answer-prompt-missing`, not retryable, with `error.data = { results,
report }` and a message that starts with the completeness line; no other error
of that tool has a `data` member.

### Ollama-backed calls hang for 30+ s

First inference on a model always cold-starts. If it never
returns, check that Ollama is actually running:

```bash
curl http://localhost:11434/api/tags
# should list your installed models
```

If the shaper tier runs on `ollama` and Ollama is down, adherence-check
/ prose-retrieval / capability-discovery pipelines all block on
the shaper. Structural-map runs fine — it uses only deterministic
graph queries.

### `ReadOnlyToolRegistryMismatch` at boot

Was a real bug fixed in commit `f194a57`. If you still see it,
your install is outdated:

```bash
./daemon-ctl.sh update
./daemon-ctl.sh restart
```

### LMDB grew past a few GB

Occasional heavy indexing (large repos, many edits) can bloat
the LMDB file. Reclaim with:

```bash
npx --no-install tsx cli/index.ts daemon compact
```

Runs online; typically takes < 10 s.

### Where are the logs?

- **Current session:** `/tmp/.insrc/daemon.log` (pino-JSON, one
  event per line, tail with `tail -f /tmp/.insrc/daemon.log |
  npx pino-pretty --colorize`).
- **Rotated:** `/tmp/.insrc/agent.<N>.log`. The live file is the
  one with the most recent `mtime`, NOT necessarily `.1`.
- **daemon-ctl.sh:** `/tmp/insrc/daemon-ctl-YYYYMMDD-HHMMSS-<pid>.log`
  per invocation.

Increase verbosity with `INSRC_LOG_LEVEL=debug ./daemon-ctl.sh restart`.

### Provision an existing managed temp parent

The managed allocator requires the installation user to own
`<temp>/.insrc`.
An existing parent with group or other write access, such as mode `0775`,
reports `failed` readiness. Check that existing writers run as the
installation user before removing shared write access.

From the built backend root, run this as the daemon installation user with
the daemon's temp and authority settings. The command verifies the bound
directory and removes only its group and other write bits. Existing file
permissions, logs and evidence stay in place.

```bash
node --input-type=module -e '
  import { daemonTempAuthority } from "./out/daemon/managed-temp-resolve.js"
  import { provisionManagedTempParent } from "./out/shared/managed-temp-authority.js"
  await provisionManagedTempParent(await daemonTempAuthority())
'
```

Use `insrc_temp_readiness` with `operation: "launch"` before supervised
work. It checks the daemon's launch protocol, the host supervisor and the
host's command approval capability without allocating payload. Omitting the
operation checks direct allocation.

### Multi-turn state token seems corrupted

The `insrc_analyze_step` server holds run state in memory keyed
by a 22-char opaque token. State evaporates if:

- The MCP subprocess restarted between turns.
- Run TTL (60 min) expired.
- LRU eviction fired (>100 concurrent runs — extremely rare).

Restart with `phase='start'`. Not a bug in your prompt — it's
the state-store contract.

---

## Uninstall

```bash
# Stop the daemon:
~/.insrc/daemon/scripts/daemon-ctl.sh stop

# Remove the MCP registrations:
claude mcp remove insrc     # if you registered with Claude Code
codex  mcp remove insrc     # if you registered with Codex

# Remove auto-start plumbing (if you added any):
launchctl unload ~/Library/LaunchAgents/ai.insors.daemon.plist   # macOS
rm -f              ~/Library/LaunchAgents/ai.insors.daemon.plist
systemctl --user disable --now insrc-daemon.service              # Linux

# Delete everything:
rm -rf ~/.insrc          # daemon install, LMDB, Lance, config, sockets, pid files
rm -rf /tmp/.insrc       # logs
```

That fully removes the daemon and every trace of its data. Your
indexed repos on disk are untouched — the daemon never wrote to
them.

### Code-review JSON storage limit

`review.maxJsonBytes` in `~/.insrc/config.json` sets the maximum serialized size
of a code-review packet, checkpoint, final-scope snapshot, response schema and
permanent CR record. The default is 4194304 bytes (4 MiB). For example:

```json
{ "review": { "maxJsonBytes": 33554432 } }
```

The setting is a positive safe integer in bytes and is read live. Raising it
allows larger retained review histories without rewriting or deleting earlier
attempts. Lowering it can make existing larger records unreadable until the
limit is raised again. Each new attempt still checks that its complete terminal
records fit. This does not change model token limits, the Git diff read limit,
source/projection work limits or the 32 KiB diagnostic-retention policy.

### Dedicated review workers and recovery

Each code or design review has a dedicated worker, keyed by canonical project,
review family and review-id. Attempts retain that review identity. Chat sessions
and unrelated reviews continue independently, including when expensive admission
work is running. `daemon.threads.enabled` controls optional session routing; it
does not move reviews back onto a session or the main thread. There is no review
activation flag or fallback engine.

A start acknowledges a durably saved, **unverified pending admission** before
source/subject qualification. Pending admission is not a valid review or a pass.
Progress and daemon thread views use the last validated cached observation;
`observedAt` and freshness distinguish live from stale data. Observation never
starts work. Native CLI and Git/tool processes belong to main-owned leases, with
an open intent saved in the checkpoint before spawn and closure saved only after
confirmed disposal. Losing one worker cannot cancel another review's processes.

Daemon-owned reviews survive observer disconnects. Losing the reviewing
controller ends only that controller's review work. A restart does not resume
reviews automatically. Retain `.insrc/tmp/` checkpoints and explicitly submit
code `resume` or design `recover` for interrupted resumable work. Failed attempts
require a separate, sequential **new attempt**; never rewrite or resume failed
feedback. A new attempt may follow a failed attempt after its resource fence is
cleared.

If progress reports `resource_recovery_required`, verify the exact prior native
resources have ended, then request `resourceRecovery` with a reason and optional
exact `leaseIds` through code `resume` or design `recover`. The existing local
approval broker displays the review key, retained-history guard digest and lease
set. A valid local client, including an automated local client, may answer that
broker; no new trust keys or human-only provenance rule is added. Callers cannot
supply approval receipts. Stale or foreign receipts/lease sets cannot grant
clearance. Clearance changes resource metadata only. Submit a **separate explicit
recovery or new attempt** afterward; clearance never dispatches a model.

Publication retry uses saved feedback without a model. Approval cleanup deletes
only inactive checkpoints whose complete attempt history and resource audit are
preserved permanently. Retained files or cleanup errors require investigation
and an explicit retry, not another review. Design history reads after cleanup
need the exact `artifactPath` when no checkpoint mapping remains.

Worker isolation does not fix TU1 S1's separate **64 MiB source/projection
limit** failure. It makes that work observable and isolates its execution; TU1
still needs a separately valid bounded scope or implementation correction.
Changing JSON capacity does not change this projection limit.

#### Review-worker release order

1. Finish source, compiled-package and supported-client qualification. Compiled
   fixtures provide pre-deployment evidence; do not claim a deployed smoke yet.
2. Complete the independent whole-story code review against the committed packet
   and final source pin.
3. Obtain human BUILD approval after presenting BUILD and CR.
4. Coordinate active reviews: let them finish or explicitly interrupt their own
   owners, retaining checkpoints and unresolved resource guards.
5. Only then push/publish the qualified changes and update the daemon and clients.
6. Restart the daemon and reconnect MCP clients so discovery uses the new schema.
   Recover interrupted work explicitly; do not promise in-flight completion.
7. Run a controlled deployed smoke: acknowledge pending admission, observe
   concurrent code/design reviews on distinct worker threadIds, and check cached
   progress/status plus targeted recovery. Use paused or fake-provider fixtures
   for isolation rather than repeated cloud reviews. Resume TU1 only with its
   separately valid bounded source-projection scope.

Once version-2 admission records exist, retain compatible checkpoint readers.
An operational rollback must preserve readable history; do not blind-downgrade,
delete checkpoints or clear another session's resources to force a restart.


### Linux CPU source installation (OrbStack-qualified)

Linux arm64 and x64 source runtimes are qualified on Ubuntu24.04 OrbStack
machines. Install the native build prerequisites (Git, curl, CA certificates,
a C/C++ toolchain, Python3, pkg-config, libsecret development headers and Perl).
No global Node/npm is required. Full OrbStack native builds were tested with
8 GB per machine; 4 GB runs hit the memory limit. For a CPU-only installation,
run the canonical packaged installer:

```sh
bash insrc-daemon-install.sh --embedder onnx -y
```

Owned shell and TUI/build environments default ONNXRUNTIME_NODE_INSTALL_CUDA to
`skip` only when it is absent. Explicit values, including an empty value, are
preserved. This skips only the optional CUDA provider download by default; CPU
ONNX Runtime and normal native package lifecycle scripts remain installed. The
locked ONNX package's optional Linux x64 CUDA URL currently returns HTTP404. CUDA/GPU installation is not qualified
by these tests. The x64 proof uses OrbStack emulation on Apple Silicon; it does
not claim physical x86 or signed release-bundle qualification. See
[the Linux qualification record](plans/node-runtime-evidence/qualification-linux-orbstack.md).
Owned build boundaries disable Python bytecode cache writes so node-gyp cannot
modify the archive-verified Node/npm distribution. Existing source updates that
lack a qualified staged migration still refuse in-place mutation.
