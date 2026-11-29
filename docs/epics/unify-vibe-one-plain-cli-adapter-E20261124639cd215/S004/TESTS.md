<!-- insrc:artifact TESTS-639cd2159a87aedb-s4 -->

# Tests: 639cd2159a87aedb s4

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 22 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

## t1

Run at 2026-11-28T15:59:16.637Z on commit `2b5712227`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: defaultVibeConfigPath() returning the same string from every call site**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | defaultVibeConfigPath() returns the same string from every call site | `src/daemon/__tests__/mcp-register.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/mcp-register.test.ts` | 0 | 54 | 0.7 s |  |

## t2

Run at 2026-11-28T16:04:31.972Z on commit `03be7cd24`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: declaresServer/entries answering correctly against configs with quoted table names, inline tables, multiline strings and comments (carried from prior rounds)**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ac1: declaresServer/entries answer correctly against configs with quoted table names, inline tables, multiline strings and comments | `src/shared/__tests__/vibe-config-access.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/vibe-config-access.test.ts` | 0 | 6 | 0.5 s |  |

## t3

Run at 2026-11-28T16:19:32.650Z on commit `0730271e7`. Tests check: **passed**. 8 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: A paused-but-alive holder (live pid) is never reclaimed regardless of lock age**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A paused-but-alive holder (live pid) is never reclaimed regardless of lock age | `src/shared/__tests__/vibe-config-access.test.ts` |

**unit: A genuinely dead holder (process.kill throws ESRCH) is reclaimed via unlink-then-exclusive-create**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | A genuinely dead holder (process.kill throws ESRCH) is reclaimed via unlink-then-exclusive-create | `src/shared/__tests__/vibe-config-access.test.ts` |

**unit: Two simulated reclaimers racing the post-unlink exclusive-create: the loser refuses busy, never retries a steal in the same attempt**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the post-unlink exclusive-create on the main lock itself losing (e.g. a fresh acquirer winning the brief remove-to-create gap) refuses busy, never retries a steal in the same attempt | `src/shared/__tests__/vibe-config-access.test.ts` |
| pass | Two simulated reclaimers racing the post-unlink exclusive-create: the loser refuses busy, never retries a steal in the same attempt | `src/shared/__tests__/vibe-config-access.test.ts` |
| pass | a reclaimer never deletes a successor's freshly-created lock when the dead holder's content changed between the liveness check and the reclaim | `src/shared/__tests__/vibe-config-access.test.ts` |
| pass | end to end: two SEQUENTIAL real reclaim attempts against the same dead holder -- only the first succeeds, the second refuses, never both | `src/shared/__tests__/vibe-config-access.test.ts` |

**unit: release() refusing to unlink when the lock's token no longer matches what was written at acquisition**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | release() refusing to unlink when the lock's token no longer matches what was written at acquisition | `src/shared/__tests__/vibe-config-access.test.ts` |

**unit: Lock-file creation creating its parent directory first when absent**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | Lock-file creation creating its parent directory first when absent | `src/shared/__tests__/vibe-config-access.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/vibe-config-access.test.ts` | 0 | 14 | 0.5 s |  |

## t4

Run at 2026-11-28T17:24:56.477Z on commit `657caed9e`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: command/args retain (key absent) vs set (key present, defined) vs clear (key present, explicit undefined) as three distinct, correctly-ordered cases**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ac2: command/args retain (key absent) vs set (key present, defined) vs clear (key present, explicit undefined) as three distinct, correctly-ordered cases | `src/shared/__tests__/vibe-config-access.test.ts` |

**unit: an incoming property outside name/command/args is read by nothing and never errors**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | an incoming property outside name/command/args is read by nothing and never errors | `src/shared/__tests__/vibe-config-access.test.ts` |

**unit: upsertServer/removeServer hold acquireVibeConfigLock for their own edit window and release it regardless of outcome**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | upsertServer/removeServer hold acquireVibeConfigLock for their own edit window and release it regardless of outcome | `src/shared/__tests__/vibe-config-access.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/vibe-config-access.test.ts` | 0 | 41 | 0.6 s |  |

## t5

Run at 2026-11-28T17:33:37.809Z on commit `24eea4f48`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: createTomlMcpConfigWriter accepting an injected VibeConfigFs fixture distinct from its HostFileSystem parameter**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | createTomlMcpConfigWriter accepts an injected VibeConfigFs fixture distinct from its HostFileSystem parameter | `vscode-plugin/src/hosts/__tests__/writers.test.ts` |

**unit: writeInsrcServer/removeInsrcServer never-clobber behavior preserved through the new real-TOML path**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | toml writeInsrcServer/removeInsrcServer never-clobber behavior (preserves unrelated content, idempotent) is preserved through the new real-TOML path | `vscode-plugin/src/hosts/__tests__/writers.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `vscode-plugin/src/hosts/__tests__/writers.test.ts` | 0 | 16 | 0.5 s |  |

## t6

Run at 2026-11-28T17:39:41.880Z on commit `a1c09716c`. Tests check: **passed**. 2 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: registerOne's vibe branch acquiring the lock before its precheck and the external add call, and releasing it in a finally regardless of the subprocess outcome**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | registerOne's vibe branch acquiring the lock before its precheck and the external add call, and releasing it in a finally regardless of the subprocess outcome | `src/daemon/__tests__/mcp-register.test.ts` |

**unit: registerOne reporting busy/failed when the lock cannot be acquired, without attempting the precheck or the external add**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | registerOne reporting busy/failed when the lock cannot be acquired, without attempting the precheck or the external add | `src/daemon/__tests__/mcp-register.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/mcp-register.test.ts` | 0 | 56 | 0.7 s |  |

## t7

Run at 2026-11-28T18:38:39.452Z on commit `3daa55e29`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: removeVibeProjectServer preserves its absent/removed return shape (incl. empty-result-removes-the-file) through the new real-TOML path**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | removeVibeProjectServer on a real temp dir: deletes a config that held only the insrc entry; preserves one with more content | `src/daemon/__tests__/mcp-register.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/mcp-register.test.ts` | 0 | 64 | 0.7 s |  |

## t8

Run at 2026-11-28T19:13:33.875Z on commit `7a79763c4`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: no production or test file under src/ or vscode-plugin/src/ references moveInlineListToTables, TomlInlineListError, or toml-inline-list.ts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | no production or test file references the superseded inline-TOML-list helper's own module path or either of its exported symbols | `src/daemon/__tests__/mcp-register.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/mcp-register.test.ts` | 0 | 65 | 0.7 s |  |

## t9

Run at 2026-11-28T19:23:23.929Z on commit `80a321ad9`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: registerOne's full vibe branch against a real temp-file config.toml, confirming the lock is held across the precheck and the simulated external add, then released**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | registerOne's full vibe branch against a real temp-file config.toml, confirming the lock is held across the precheck and the simulated external add, then released | `src/daemon/__tests__/mcp-register.test.ts` |

**integration: A real-file race between registerOne's lock-wrapped registration and the plugin's own upsertServer against the same path, confirming no lost update**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a real-file race between registerOne's lock-wrapped registration and the plugin's own upsertServer against the same real temp-file path: a concurrent upsert attempted WHILE registerOne holds the lock is refused as busy (never a lost update), and the SAME upsert retried after registerOne releases succeeds and leaves both entries intact | `src/daemon/__tests__/mcp-register.test.ts` |

**integration: createTomlMcpConfigWriter with its default production VibeConfigFs against a real temp-file config on a freshly-created parent directory**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | createTomlMcpConfigWriter with its default production VibeConfigFs against a real temp-file config on a freshly-created parent directory | `vscode-plugin/src/hosts/__tests__/writers.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/daemon/__tests__/mcp-register.test.ts` | 0 | 67 | 0.7 s |  |
| `vscode-plugin/src/hosts/__tests__/writers.test.ts` | 0 | 17 | 0.5 s |  |
