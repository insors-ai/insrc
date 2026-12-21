<!-- insrc:artifact LLD-fde1255d81202437-s1 -->

# LLD: STORY-fde1255d81202437-s1 — Refresh shipped model definitions to the latest version of each supported model

## Summary

**Epic:** `refresh-shipped-model-definitions-latest-version`
**HLD base run:** `wf-1797081239932-jnzf9s`
**HLD effective hash:** `cd57d2edc449...`

The model picker in chat and every shipped default move to the latest usable version of each supported model, one version per model. This amendment records three things found during the build: Vibe keeps GLM 5.3, the two new Ollama cloud ids ship without a live run, and the unused 'off' effort leaves the security setting. Existing config files are not rewritten.

## Contents

1. [HLD context](#1-hld-context)
2. [Contract details](#2-contract-details)
3. [Data model changes](#3-data-model-changes)
4. [Error paths](#4-error-paths)
5. [Test strategy](#5-test-strategy)
6. [Migration](#6-migration)
7. [Alternatives considered](#7-alternatives-considered)
8. [References](#8-references)

## 1. HLD context

**Framework:** Standalone feature — no parent HLD. Design directly against the repo, grounded on the s1 analyze passes. There are no HLD shared contracts to honour.
**Rollout phase:** standalone

## 2. Contract details

**Surface level:** internal-shared

## 3. Data model changes

### 3.1 `cli-claude family` — field-remove

Remove claude-sonnet-5 and claude-fable-5-1. Keep claude-opus-5-5, claude-sonnet-5-5, claude-fable-5-2 and claude-haiku-5-5. Tier defaults are unchanged.

**Call sites:**
- `src/assets/models/cloud-model-catalog.json`

### 3.2 `cli-codex family` — field-modify

Models become gpt-6.3-astra, gpt-6.2-sol, gpt-6.1-terra and gpt-6-luna, each with the 1048576-char input limit; all other codex entries are removed. Tier defaults: core gpt-6.3-astra, mid gpt-6.2-sol, cheap gpt-6-luna. Summariser stays gpt-6-luna. Efforts: low to ultra for astra, sol and terra, low to max for luna. The 'persistent' effort Codex also lists for gpt-6.3-astra is not shipped.

**Call sites:**
- `src/assets/models/cloud-model-catalog.json`

### 3.3 `cli-vibe family` — field-modify

Models are mistral-large-4-0 (aliases mistral-large-4-0-3 and mistral-large-4), zai-glm-5-3 (alias glm-5-3, efforts low, high, max) and zai-glm-5-3-flash. The separate mistral-large-4 entry and mistral-medium-latest are removed. zai-glm-5-3 is kept because the account does not offer zai-glm-5-4. Tier defaults: core mistral-large-4-0, mid mistral-large-4-0 with effort medium, cheap zai-glm-5-3-flash.

**Call sites:**
- `src/assets/models/cloud-model-catalog.json`

### 3.4 `ollama-claude family` — field-modify

glm-5.3:cloud becomes glm-5.4:cloud and kimi-k3:cloud becomes kimi-k3.1-pro:cloud, each with its predecessor's efforts (low, high, max), shipped without a live run. The other four models are unchanged.

**Call sites:**
- `src/assets/models/cloud-model-catalog.json`

### 3.5 `ollama family` — field-modify

Remove qwen3.6:27b. Keep qwen3.8:27b and add qwen4:35b-a3b with no efforts, the 32768-token input limit and a memoryMb from a measured load. toolLoopModel becomes qwen3.8:27b. The embedding model is unchanged. qwen4 needs Ollama 0.40.21 or newer.

**Call sites:**
- `src/assets/models/cloud-model-catalog.json`
- `docs/daemon.md`

### 3.6 `defaults and settings outside the definitions file` — field-modify

The VS Code setting insrc.models.local.coreModel default becomes qwen3.8:27b. The security effort setting no longer offers 'off', which only mistral-medium-latest accepted. Both copies of the installer name qwen3.8:27b instead of qwen3-coder:latest in their closing advice; the two copies differ elsewhere already and that is not changed here.

**Call sites:**
- `vscode-plugin/package.json`
- `scripts/insrc-daemon-install.sh`
- `vscode-plugin/assets/insrc-daemon-install.sh`

## 4. Error paths

**Error cases**

- **A setting names a removed vendor model, for example gpt-6.1-sol** (recoverable)
  - Detection: The registry's lookup finds no listed id or alias in the family
  - Response: The family's tier default is used and the fallback is recorded as unlisted-model
  - User impact: A different model runs
- **A setting names glm-5.3:cloud or kimi-k3:cloud** (recoverable)
  - Detection: The lookup fails for a family that has a host
  - Response: Nothing is substituted; the reason is model-not-supported
  - User impact: The run is refused until a listed model is picked
- **glm-5.4:cloud, kimi-k3.1-pro:cloud or one of their efforts is refused once Ollama is signed in** (recoverable)
  - Detection: The run or the model check fails on that id or effort
  - Response: The existing failure is reported; the entry is corrected in a follow-up change
  - User impact: Runs on that Ollama-hosted model fail until corrected or another is picked
- **The installed Codex CLI is too old for gpt-6.3-astra, or Ollama is older than 0.40.21 for qwen4** (recoverable)
  - Detection: The CLI rejects the model, or the pull is refused
  - Response: The existing failure is reported
  - User impact: That model cannot run until the upgrade

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A setting naming mistral-large-4 | Resolves to mistral-large-4-0 through the alias |
| A setting naming mistral-medium-latest or one of its aliases | Falls back to the cli-vibe tier default |
| An existing config whose models.local.coreModel is qwen3.6:27b | Kept as written until the user changes it |
| An existing config whose security effort is off | The value is no longer offered in the setting; the user changes it with the model names |

**Invariants to preserve**

- The shipped file passes the structural validator the build gate runs. [[c1]]
- Every codex model carries the 1048576-char input limit. [[c2]]
- An Ollama-hosted family never substitutes a model for one it does not declare. [[c3]]
- The installer takes its tier defaults and tool-loop model from the shipped file. [[c4]]

## 5. Test strategy

**Test framework:** `node:test run through npm test`

**Test levels**

- **contract** — Pin the shipped file and every default to the agreed lists.
  - Subjects: `The shipped file validates and lists exactly the agreed models, aliases, efforts and tier defaults`, `The VS Code coreModel setting default equals the shipped tool-loop model`, `Removed ids are absent from every family`, `The offered effort values equal the shipped models' efforts`
- **unit** — Check resolution of names that changed.
  - Subjects: `mistral-large-4 resolves to mistral-large-4-0 with no fallback`, `A removed vendor id resolves to the tier default as unlisted-model`, `A removed Ollama-hosted id resolves to no model as model-not-supported`
- **live** — Prove the new or newly defaulted ids run on the upgraded CLIs, with a saved log for each.
  - Subjects: `gpt-6.3-astra and gpt-6.1-terra with their efforts on Codex`, `zai-glm-5-3, and mistral-large-4-0 at medium, on Vibe`, `qwen4:35b-a3b loads on local Ollama and its memory use is measured`
  - Fixtures: `Upgraded Codex and Vibe CLIs with signed-in accounts`, `Ollama 0.40.21 or newer and the qwen4:35b-a3b download`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `The shipped file validates and lists exactly the agreed models, aliases, efforts and tier defaults`, `The VS Code coreModel setting default equals the shipped tool-loop model` |

## 6. Migration

**State before:** Before this Story the shipped file listed several versions of some models. Codex core was gpt-6.2-astra, vibe mid was mistral-medium-latest, and the local tool-loop model and VS Code coreModel default were qwen3.6:27b.

**State after:** One version per model. Codex core is gpt-6.3-astra, vibe mid is mistral-large-4-0 at medium effort, vibe keeps zai-glm-5-3, and the local tool-loop model and VS Code coreModel default are qwen3.8:27b.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Upgrade the Codex CLI to 0.177.3 and Vibe to 3.2.3 on the build machine (done, with the user's agreement); Ollama to 0.40.21 or newer (done by the user) — ↩ rollbackable
2. Ship the edited definitions file, defaults, setting values, installer advice, tests and daemon guide — ↩ rollbackable
3. Run the live checks on Codex, Vibe and local qwen4 and save their logs — ↩ rollbackable
4. After deployment the user updates their own existing config, and can check the two cloud ids once Ollama is signed in — ↩ rollbackable

**Backward compat:** No format or API change. Saved selections of removed vendor models fall back to the tier default; saved selections of the two removed Ollama cloud models are refused until changed. A saved security effort of 'off' is no longer offered. Existing config files are not rewritten.

## 7. Alternatives considered

### 7.1 a1: Ship what the accounts offer, removed ids use existing fallback — **CHOSEN**

Edit the shipped file and defaults; Vibe keeps GLM 5.3; the two cloud models ship without a live run.

Replace entries, tier defaults and toolLoopModel in the definitions file, keep zai-glm-5-3 on Vibe, ship glm-5.4:cloud and kimi-k3.1-pro:cloud with their predecessors' efforts, change the VS Code coreModel default, drop off from the security effort setting and fix the installer advice. No schema or code change.

### 7.2 a2: Hold the two cloud models at their predecessors

Keep glm-5.3:cloud and kimi-k3:cloud until Ollama is signed in.

The same edits, but the ollama-claude family is left unchanged so that every shipped id has been run or was shipped before.

**Rejected because:** Avoids unverified ids but leaves two models one version behind.

## 8. References

- **[[c1]]** `code` `src/daemon/model-catalog.ts`
- **[[c2]]** `code` `src/daemon/__tests__/model-catalog-asset.test.ts`
- **[[c3]]** `code` `src/daemon/model-registry.ts`
- **[[c4]]** `code` `scripts/insrc-daemon-install.sh`
- **[[c5]]** `analyze-bundle` `s1 live-probe: Live checks on the upgraded CLIs, 2026-12-12`
