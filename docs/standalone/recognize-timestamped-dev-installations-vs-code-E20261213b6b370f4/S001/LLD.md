<!-- insrc:artifact LLD-b6b370f4f118e5d7-s1 -->

# LLD: STORY-b6b370f4f118e5d7-s1 — Recognize timestamped dev installations in VS Code and JetBrains

## Summary

**Epic:** `recognize-timestamped-dev-installations-vs-code`
**HLD base run:** `wf-1797255442835-vujywj`
**HLD effective hash:** `6e6e26a1d6f5...`

VS Code and JetBrains will accept the canonical manager and optional MCP entry returned for a timestamped dev installation. The existing release-directory layout remains supported for bundles and older managed dev installations. The packaged installer continues to verify the active selection and installed files.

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

**Surface level:** internal

### 2.1 `validInspection`

```typescript
validInspection(result: InstallationInspection, location: InstallationLocation, host: string, operationId?: string): boolean
```

**Parameters:**
- `result: InstallationInspection` — Typed packaged inspection.
- `location: InstallationLocation` — Expected normalized home, endpoint and installation identity.
- `host: string` — Expected OS and architecture.
- `operationId: string` _(optional)_ — Expected launch correlation when requested.

**Returns:** `boolean` — Whether the frame is admissible for this installation and operation.

**Errors:**
- `control-frame-invalid` when InstallerControl.inspect retains its existing invalid-frame error for a rejected frame.

**Preconditions:**
- Use the existing typed result from the verified packaged inspector.

**Postconditions:**
- Bundle and legacy dev preserve the existing release-directory validation.
- Timestamped dev manager and optional MCP entry match one canonical version directory.

### 2.2 `InstallerProtocol.installation`

```typescript
fun installation(frame: String, location: InstallerLocation, target: InstallerTarget, launchId: String?): InstallerInspection
```

**Parameters:**
- `frame: String` — Packaged inspection JSON.
- `location: InstallerLocation` — Expected home, endpoint and installation identity.
- `target: InstallerTarget` — Expected native target.
- `launchId: String?` — Launch correlation when requested.

**Returns:** `InstallerInspection` — The typed verified selection and state.

**Errors:**
- `invalid-installer-frame` when A required path, identity, state or operation does not satisfy the existing parser and the mode-specific constraint.

**Preconditions:**
- Decode the packaged frame through the existing strict parser.

**Postconditions:**
- Apply the same placement rules as VS Code and return the canonical verified paths.

## 3. Data model changes

### 3.1 `InstallationInspection` — invariant-change

Keep all wire fields. Bundle and historical managed dev keep the existing manager containment in <home>/releases/<releaseId> and optional exact out/bin/insrc-mcp.js in the same release directory. For timestamped dev on supported POSIX targets require the manager to be exactly <home>/daemon-YYYYMMddHHmm/manager.mjs using the existing backend's valid UTC minute naming convention. Require a canonical absolute supplied path with the version directory an immediate child of the admitted home. If supplied, MCP must be exactly out/bin/insrc-mcp.js under that selected version. Only dev mode may use the timestamped layout. The packaged inspector keeps authority over the bound active symlink, ownership, verified runtime, receipt and contents. The adapter performs lexical path validation and consumes the verified paths without resolving the symlink again.

**Call sites:**
- `vscode-plugin/src/installer-control.ts:148`
- `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerProtocol.kt:73`
- `src/installer/discovery-entry.ts:103`
- `src/installer/installed-receipt.ts:101`
- `src/installer/dev.ts:205`

## 4. Error paths

**Error cases**

- **A timestamped dev selection has an invalid manager path.** (recoverable)
  - Detection: The absolute normalized path differs from the fixed manager entry under a direct child with a valid UTC minute name.
  - Response: Reject the frame through the existing adapter invalid-frame path.
  - User impact: The IDE keeps the existing failure handling without handing off that path to lifecycle or MCP consumers.
- **The optional MCP path points outside the selected directory or has an unexpected entry name.** (recoverable)
  - Detection: Compare it with the fixed out/bin/insrc-mcp.js path under the accepted directory.
  - Response: Reject the frame before binding the selection.
  - User impact: The IDE does not register unrelated MCP code.
- **The runtime path, endpoint, target, identity or operation correlation differs.** (recoverable)
  - Detection: Apply existing typed frame, containment and identity conditions independently of the directory decision.
  - Response: Reject using existing control errors.
  - User impact: The IDE will only reuse an admitted selection when a fresh matching frame is available.

**Edge cases**

| Input | Expected |
| :--- | :--- |
| A historical managed dev install beneath releases/<releaseId>. | Accept under the existing release-directory rule. |
| A verified timestamped dev selection omits the optional MCP entry. | Admit the lifecycle selection. Existing MCP absence handling applies. |
| Inspection during cutover returns an authenticated frame for the prior selected instance. | Keep current readiness and operation semantics. Existing fresh inspection pins subsequent lifecycle decisions. |

**Invariants to preserve**

- Runtime containment, target, installation identity, endpoint, live owner, and operation correlation are still evaluated by their existing checks. [[c1]]
- Packaged discovery owns file, receipt, directory and active-link verification. Both IDEs consume the same inspection without changing its shape. [[c1]]
- An omitted MCP entry preserves the existing managed MCP behavior. [[c2]]

## 5. Test strategy

**Test framework:** `VS Code Node test coordinator using the existing TypeScript control tests. JetBrains Gradle Kotlin control tests. Existing exact native installer qualification on UTM macOS and OrbStack Linux.`

**Test levels**

- **contract** — Exercise the normal native inspection entry points with the same accepted and rejected placements.
  - Subjects: `admit a verified timestamped dev frame with or without its matching MCP entry`, `preserve bundle and legacy managed dev inspection`, `reject invalid selected paths and preserve runtime, endpoint, identity and launch checks`
  - Fixtures: `Extend vscode-plugin/src/__tests__/installer-control.test.ts and jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerControlTest.kt.`, `Cover ready selection with canonical timestamp, omitted MCP, invalid timestamp, wrapped or nested manager path, inconsistent MCP path, bundle mode with a timestamped path and unrelated identity. Include existing runtime, endpoint and launch-correlation tests.`
- **smoke** — Validate the original reproduction with actual packaged control and ordinary IDE readiness or upgrade commands.
  - Subjects: `qualify packaged dev install and upgrade through each IDE in isolated macOS and Linux guests`
  - Fixtures: `Use exact packaged artifacts, distinct managed predecessor/successor releases and the existing per-case evidence and closure checks.`, `Use corrected adapter packages for the relevant install and upgrade invocations. Record package versions and digests. Run one VM at a time on the shared USB disk.`

**Acceptance mapping**

| Criterion | Proving tests |
| :--- | :--- |
| `ac1` | `admit a verified timestamped dev frame with or without its matching MCP entry`, `qualify packaged dev install and upgrade through each IDE in isolated macOS and Linux guests` |
| `ac2` | `preserve bundle and legacy managed dev inspection` |
| `ac3` | `reject invalid selected paths and preserve runtime, endpoint, identity and launch checks` |
| `ac4` | `qualify packaged dev install and upgrade through each IDE in isolated macOS and Linux guests` |

## 6. Migration

**State before:** Both adapters apply release-directory containment to selected manager and MCP paths. The installed-control resolver supports timestamped dev directories and historical release-directory placement [c1].

**State after:** Updated IDEs consume the existing verified inspection and recognize both supported managed dev placements and the bundle layout.

**Zero downtime:** yes — **Data rewrite:** no

**Steps**

1. Deliver the updated native IDE packages through their usual installation or update flows. The running daemon and its installation state require no conversion. — ↩ rollbackable

**Backward compat:** Existing inspection producers, bundle releases and historical managed dev releases remain supported. Reverting the IDE package restores its prior compatibility behavior, including the known timestamped dev rejection.

## 7. Alternatives considered

### 7.1 a1: Validate the existing canonical selection — **CHOSEN**

Keep the inspection fields and recognize timestamped dev directories at both IDE boundaries.

Use the existing authenticated mode, installation home, release ID and manager path to select the permissible directory. Verify the exact timestamped dev entry and related MCP entry while retaining the existing release-directory layout.

### 7.2 a2: Correlate with the active symlink in each IDE

Validate the existing fields and independently read the live daemon symlink for timestamped dev mode.

Keep the existing response shape and validate both placement forms. For timestamped dev installs also resolve the active daemon symlink from the IDE and compare it with the directory in the already authenticated frame.

**Rejected because:** The extra read can reject an otherwise valid authenticated response after a normal active-link change.

## 8. References

- **[[c1]]** `analyze-bundle` `s1 analyze bundle on managed selection producer and native IDE consumers`
- **[[c2]]** `analyze-bundle` `s1 analyze bundle on native control and MCP tests`
- **[[c3]]** `prior-artifact` `docs/standalone/recognize-timestamped-dev-installations-vs-code-E20261213b6b370f4/ISSUE.md`
- **[[c4]]** `code` `vscode-plugin/src/installer-control.ts:105`
- **[[c5]]** `code` `jetbrains-plugin/src/main/kotlin/ai/insors/insrc/jetbrains/installer/InstallerProtocol.kt:73`
- **[[c6]]** `code` `src/installer/installed-receipt.ts:101`
- **[[c7]]** `code` `src/installer/dev.ts:205`
- **[[c8]]** `code` `src/installer/discovery-entry.ts:103`
- **[[c9]]** `code` `vscode-plugin/src/__tests__/installer-control.test.ts:38`
- **[[c10]]** `code` `jetbrains-plugin/src/test/kotlin/ai/insors/insrc/jetbrains/installer/InstallerControlTest.kt:23`
- **[[c11]]** `step-output` `/private/tmp/.insrc/isolated-vms.mKuLDIdF/mac-jetbrains-dev-readiness-block.json`
- **[[c12]]** `step-output` `/private/tmp/.insrc/isolated-vms.mKuLDIdF/mac-vscode-dev-upgrade-block.json`
