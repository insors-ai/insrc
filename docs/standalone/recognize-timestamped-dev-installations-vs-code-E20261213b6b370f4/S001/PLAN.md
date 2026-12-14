<!-- insrc:artifact PLAN-b6b370f4f118e5d7-s1 -->

# Plan: STORY-b6b370f4f118e5d7-s1

## Summary

**Epic:** `recognize-timestamped-dev-installations-vs-code`
**LLD run:** `wf-1797255442835-vujywj`
**LLD effective hash:** `6e6e26a1d6f5...`

Update the existing VS Code and JetBrains inspection guards for the verified timestamped dev layout. Extend each adapter’s control tests to cover compatible installs and reject inconsistent selections. Then verify native IDE dev installs and upgrades on OrbStack Linux and UTM macOS in separate runs.

## Contents

1. [Tasks](#1-tasks)
2. [Test-strategy coverage](#2-test-strategy-coverage)
3. [References](#3-references)

## 1. Tasks

| # | Task | Size | Status | Depends on | Tests | Derived from |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **`t1`** Recognize dev installation paths in VS Code | S | — | — | integration: VS Code inspection admits bundle, legacy dev, and timestamped dev selections; integration: VS Code inspection rejects invalid dev paths and unrelated owner frames | [[c1]] [[c2]] [[c3]] [[c4]] [[c5]] |
| 2 | **`t2`** Recognize dev installation paths in JetBrains | S | — | — | unit: JetBrains inspection admits bundle, legacy dev, and timestamped dev selections; unit: JetBrains inspection rejects invalid dev paths and unrelated owner frames | [[c1]] [[c2]] [[c3]] [[c4]] [[c6]] |
| 3 | **`t3`** Verify native IDE dev flows in isolated Linux | M | — | `t1`, `t2` | smoke: Linux OrbStack packaged VS Code dev install and upgrade; smoke: Linux OrbStack packaged JetBrains dev install and upgrade | [[c4]] [[c7]] [[c8]] |
| 4 | **`t4`** Verify native IDE dev flows in isolated macOS | M | — | `t1`, `t2`, `t3` | smoke: macOS UTM packaged VS Code dev install and upgrade; smoke: macOS UTM packaged JetBrains dev install and upgrade | [[c4]] [[c7]] [[c8]] |

### 1.1 TASK-b6b370f4f118e5d7-s1-t1 — Recognize dev installation paths in VS Code

Update the existing VS Code inspection guard and extend the focused installer-control test file.

**Acceptance checks:**
- Admit a valid dev manager in a direct, canonical daemon-YYYYMMddHHmm directory with its matching optional MCP path.
- Preserve bundles and older managed dev installations under releases/<releaseId>.
- Reject incompatible placement and preserve the existing runtime, endpoint, target, owner and launch checks through InstallerControl.inspect.
- Cover the valid UTC minute rule and a timestamped frame with no MCP path.

### 1.2 TASK-b6b370f4f118e5d7-s1-t2 — Recognize dev installation paths in JetBrains

Apply the same placement decisions in InstallerProtocol.installation and extend the focused Kotlin control tests.

**Acceptance checks:**
- Accept and reject the same timestamped, historical dev and bundle shapes as VS Code.
- Keep optional MCP handling and existing identity, endpoint, runtime and operation validation.
- Exercise the ordinary parser and control path through the current Kotlin fixtures.
- Cover valid UTC minute names, matching manager and MCP paths, rejection of timestamped paths in bundle mode, and compatibility of legacy dev paths.

### 1.3 TASK-b6b370f4f118e5d7-s1-t3 — Verify native IDE dev flows in isolated Linux

Stage exact corrected IDE packages and distinct managed predecessor and successor releases, then run the VS Code and JetBrains dev scenarios sequentially on OrbStack.

**Acceptance checks:**
- Run both native IDE dev install and upgrade through the actual packaged commands in its own guest with the other USB-backed VM inactive.
- Verify the predecessor's ready selection, the upgrade's native terminal and the successor's distinct ready instance through the ordinary IDE connection, then verify graceful fixture shutdown and owned-actor closure.
- Record source, package and runtime identities, test results and closure evidence.
- Record both VM states at each native case boundary. Start a case only after confirming previous case closure and that the other USB-backed VM is inactive.

### 1.4 TASK-b6b370f4f118e5d7-s1-t4 — Verify native IDE dev flows in isolated macOS

Use the same exact package and release evidence rules for the dev scenarios on UTM with the existing slow-VM profile.

**Acceptance checks:**
- Run both native IDE dev install and upgrade through the actual packaged commands in its own guest with the other USB-backed VM inactive.
- Verify the predecessor's ready selection, the upgrade's native terminal and the successor's distinct ready instance through the ordinary IDE connection, then verify graceful fixture shutdown and owned-actor closure.
- Record source, package and runtime identities, test results and closure evidence.
- Record both VM states at each native case boundary. Start a case only after confirming previous case closure and that the other USB-backed VM is inactive.

## 2. Test-strategy coverage

| LLD strategy item | Covered by |
| :--- | :--- |
| admit a verified timestamped dev frame with or without its matching MCP entry | `t1`, `t2` |
| preserve bundle and legacy managed dev inspection | `t1`, `t2` |
| reject invalid selected paths and preserve runtime, endpoint, identity and launch checks | `t1`, `t2` |
| qualify packaged dev install and upgrade through each IDE in isolated macOS and Linux guests | `t3`, `t4` |

## 3. References

- **[[c1]]** `prior-artifact` `docs/standalone/recognize-timestamped-dev-installations-vs-code-E20261213b6b370f4/S001/LLD.md`
- **[[c2]]** `prior-artifact` `docs/standalone/recognize-timestamped-dev-installations-vs-code-E20261213b6b370f4/S001/LLD.md#2-contract-details`
- **[[c3]]** `prior-artifact` `docs/standalone/recognize-timestamped-dev-installations-vs-code-E20261213b6b370f4/S001/LLD.md#3-data-model-changes`
- **[[c4]]** `prior-artifact` `docs/standalone/recognize-timestamped-dev-installations-vs-code-E20261213b6b370f4/S001/LLD.md#5-test-strategy`
- **[[c5]]** `analyze-bundle` `s1 analyze bundle on the VS Code adapter and its control tests`
- **[[c6]]** `analyze-bundle` `s1 analyze bundle on the JetBrains adapter and its control tests`
- **[[c7]]** `analyze-bundle` `s1 analyze bundle on retained native guest qualification and closure`
- **[[c8]]** `analyze-bundle` `s1 analyze bundle on exact native desktop packages and observations`
