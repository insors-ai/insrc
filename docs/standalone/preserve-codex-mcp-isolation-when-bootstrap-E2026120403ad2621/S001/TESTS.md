<!-- insrc:artifact TESTS-03ad2621402b6e23-s1 -->

# Tests: 03ad2621402b6e23 s1

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 25 pass, 0 fail, 0 skipped, 0 not found; 2 reported by the builder and not run by the gate.

## t1

Run at 2026-12-04T12:03:33.286Z on commit `f492ee6b2`. Tests check: **passed**. 13 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: TransportProjectionAndArguments**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | TransportProjectionAndArguments: discovery retains only required transport metadata | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | TransportProjectionAndArguments: malformed discovery refuses without leaking raw configuration | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | TransportProjectionAndArguments: discovery errors retain retry classification without sensitive output | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | TransportProjectionAndArguments: combined overrides round-trip literal names and commands | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | TransportProjectionAndArguments: direct callers cannot omit enabled peer exclusions | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | TransportProjectionAndArguments: unsupported discovery prevents judge execution | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | discoverCodexMcpServers places -C cwd before mcp list --json | `src/agent/providers/__tests__/cli-codex-mcp-discovery.test.ts` |
| pass | discoverCodexMcpServers reports a server as enabled unless explicitly marked otherwise | `src/agent/providers/__tests__/cli-codex-mcp-discovery.test.ts` |
| pass | discoverCodexMcpServers propagates a plain Error on a non-zero exit | `src/agent/providers/__tests__/cli-codex-mcp-discovery.test.ts` |
| pass | discoverCodexMcpServers propagates a plain Error on unparseable JSON | `src/agent/providers/__tests__/cli-codex-mcp-discovery.test.ts` |
| pass | discoverCodexMcpServers propagates a plain Error when the output is valid JSON but not an array | `src/agent/providers/__tests__/cli-codex-mcp-discovery.test.ts` |
| pass | discoverCodexMcpServers propagates on timeout | `src/agent/providers/__tests__/cli-codex-mcp-discovery.test.ts` |
| pass | discoverCodexMcpServers propagates on abort | `src/agent/providers/__tests__/cli-codex-mcp-discovery.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/agent/providers/__tests__/cli-codex-mcp-discovery.test.ts` | 0 | 7 | 1.3 s |  |
| `src/agent/providers/__tests__/cli-readonly-session.test.ts` | 0 | 52 | 44.8 s |  |

## t2

Run at 2026-12-04T10:04:18.770Z on commit `33a386847`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: NoRelaxedExclusionRecovery**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | NoRelaxedExclusionRecovery: rejected exclusions never consume queued success | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | NoRelaxedExclusionRecovery: unsupported metadata is terminal even with transient-looking server names | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |

**unit: ReadOnlyProviderRegression**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | ReadOnlyProviderRegression: normal transient retries preserve every exclusion and one total budget | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | ReadOnlyProviderRegression: a rejected Codex exclusion preserves capability policy without redispatch | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | runReadOnlySession rejects an unqualified provider's strict-read-analyze request before spawning any subprocess | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | readOnlySessionOnce throws CodexProjectMcpServersUnexcludableError and calls neither discoverCodexMcpServers nor runCodex when walkProjectMcpConfigLayers returns true | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/agent/providers/__tests__/cli-readonly-session.test.ts` | 0 | 51 | 44.5 s |  |

## t3

Run at 2026-12-04T12:06:27.425Z on commit `f492ee6b2`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

**integration: NativeCodexConfigurationIsolation**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | NativeCodexConfigurationIsolation | `src/agent/providers/__tests__/cli-codex-mcp-isolation.live.test.ts` |
| pass | NoRelaxedExclusionRecovery: unsupported hosted-app control never retries without it | `src/agent/providers/__tests__/cli-readonly-session.test.ts` |
| pass | NativeRpc rejects pending calls and closes on cancellation | `src/agent/providers/__tests__/cli-codex-native-rpc.test.ts` |
| pass | NativeRpc refuses pre-cancelled startup without spawning | `src/agent/providers/__tests__/cli-codex-native-rpc.test.ts` |
| pass | NativeRpc handles spawn failure without waiting for an RPC timeout | `src/agent/providers/__tests__/cli-codex-native-rpc.test.ts` |
| pass | NativeRpc disposes descendants retaining stdio after parent exit | `src/agent/providers/__tests__/cli-codex-native-rpc.test.ts` |

**live: NativeCodexToolSurface**

Reported by the builder, not run by the gate: **pass**. Evidence: Final owned run adb444ea-c901-408a-aa9e-dc4ceea70fd8:91/91 passed, zero skips, Node22.22.1/Codex0.172.0. Native exec positive/restricted calls and thread-correlated catalogs retained at /tmp/.insrc/codex-isolation-03ad2621-http-qualified and embedded in docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/review-fixes-final-evidence.json. Exactly insrc_analyze/insrc_analyze_step catalog; no peers/tools or hosted bridge; shared config unchanged, cleanup confirmed. Source hashes match final bytes; HTTP plugin parser test and owned NativeRpc lifecycle tests passed.

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/agent/providers/__tests__/cli-codex-mcp-isolation.live.test.ts` | 0 | 4 | 0.9 s |  |
| `src/agent/providers/__tests__/cli-codex-native-rpc.test.ts` | 0 | 4 | 0.7 s |  |
| `src/agent/providers/__tests__/cli-readonly-session.test.ts` | 0 | 52 | 44.7 s |  |

## t4

Run at 2026-12-04T12:10:19.108Z on commit `4e4d00095`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: ProviderRegressionAndRolloutReadiness**

Reported by the builder, not run by the gate: **pass**. Evidence: Final owned Node22.22.1 run adb444ea-c901-408a-aa9e-dc4ceea70fd8 built all required output, ran seven provider suites serially with91/91 passed and zero skips, including native positive/restricted calls, plugin-backed HTTP and correlated catalogs. Cleanup confirmed. Current source and compiled provider hashes retained in docs/standalone/preserve-codex-mcp-isolation-when-bootstrap-E2026120403ad2621/S001/review-fixes-final-evidence.json. Refreshed t1/t3 registered gates passed all checks/typecheck. Original t2 is unchanged and its tests passed. Complete cross-task self-review records both critical findings resolved, strict capability/native built-in limits, no global config/auth changes and controlled owner-aware activation; old rollout fingerprints explicitly superseded. Daemon not restarted; human BUILD approval is pending. Tracker binding/attachment failures remain separate.
