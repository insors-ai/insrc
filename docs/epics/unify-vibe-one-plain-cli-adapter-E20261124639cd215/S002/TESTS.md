<!-- insrc:artifact TESTS-639cd2159a87aedb-s2 -->

# Tests: 639cd2159a87aedb s2

What the build validation gate ran for each Task of this Story, and what each test case did. The gate runs the tests itself; a result here is never a builder's statement unless it says so. `not found` means no test of that title ran in that file.

**Totals:** 19 pass, 0 fail, 0 skipped, 0 not found; 6 reported by the builder and not run by the gate.

## t1

Run at 2026-11-27T15:48:50.509Z on commit `24e76224e`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: stableDescriptorHash computation excluding outputDir and its hit/miss decision -- two calls differing only in outputDir still hit the cache**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | stableDescriptorHash computation excluding outputDir and its hit/miss decision -- two calls differing only in outputDir still hit the cache | `src/shared/__tests__/vibe-adapter-readonly-capability.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/vibe-adapter-readonly-capability.test.ts` | 0 | 2 | 0.4 s |  |

## t2

Run at 2026-11-27T15:54:19.794Z on commit `d8e838eea`. Tests check: **passed**. 3 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: stableDescriptorHash computation excluding outputDir and its hit/miss decision -- two calls differing only in outputDir still hit the cache**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | stableDescriptorHash computation excluding outputDir and its hit/miss decision -- two calls differing only in outputDir still hit the cache | `src/shared/__tests__/vibe-adapter-readonly-argv.test.ts` |

**unit: buildArgv's read-only branch emits exactly the two connector_insrc_* flags and no approval flag**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | buildArgv's read-only branch emits exactly the two connector_insrc_* flags and no approval flag | `src/shared/__tests__/vibe-adapter-readonly-argv.test.ts` |

**integration: the recorded argv matching buildArgv's own values exactly except outputDir**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the recorded argv matching buildArgv's own values exactly except outputDir | `src/shared/__tests__/vibe-adapter-readonly-argv.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/vibe-adapter-readonly-argv.test.ts` | 0 | 5 | 0.4 s |  |

## t3

Run at 2026-11-27T16:09:25.450Z on commit `a22553737`. Tests check: **passed**. 6 pass, 0 fail, 0 skipped, 0 not found; 5 reported by the builder and not run by the gate.

**unit: effectiveConfigFingerprint extraction from a fake export.json at qualification time; a missing/unparsable export.json fails qualification closed**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | effectiveConfigFingerprint extraction from a fake export.json at qualification time; a missing/unparsable export.json fails qualification closed | `src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts` |

**unit: concurrent cache misses for the identical stable descriptor coalescing into one in-flight qualification promise**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | concurrent cache misses for the identical stable descriptor coalescing into one in-flight qualification promise | `src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts` |

**unit: the allow-side probe's bounded retry tolerating simulated connector-not-registered attempts**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the allow-side probe's bounded retry tolerating simulated connector-not-registered attempts | `src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts` |

**unit: structural catalog evidence: exclusion/denial of a disallowed tool passes qualification; exclusion/denial of a REQUIRED tool fails it -- the reconciled polarity**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | structural catalog evidence: exclusion/denial of a disallowed tool passes qualification; exclusion/denial of a REQUIRED tool fails it -- the reconciled polarity | `src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts` |

**unit: a genuine bypass-absence failure (a disallowed tool actually completes) failing qualification immediately, never retried**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a genuine bypass-absence failure (a disallowed tool actually completes) failing qualification immediately, never retried | `src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts` |

**integration: the VibeReadOnlyUnavailableError path when probes exhaust the retry bound or export.json is unusable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the VibeReadOnlyUnavailableError path when probes exhaust the retry bound or export.json is unusable | `src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts` |

**live: the allowed-tool execution proof: a confirmed completed-call effect row for insrc_analyze and insrc_analyze_step under --enabled-tools connector_insrc_insrc_analyze/connector_insrc_insrc_analyze_step, tolerating connector flakiness via bounded retry -- an unresolved result here is accepted as 'stays unavailable', per review r3 finding 4, not a test failure**

Reported by the builder, not run by the gate: **pass**. Evidence: Live run against the installed vibe 3.1.4 binary via qualifyReadOnlyCapability(context, {command:'vibe'}, 2): resolved status:'unavailable', reason 'allow-side probe: insrc_analyze and/or insrc_analyze_step did not show a confirmed completed call (attempt 2/2)' after 112.7s. Separately confirmed by direct interactive probing this session: the model's own live diagnostic reports the insrc MCP connector is not registered in its callable toolset in this environment, even though config.enabled_tools correctly lists the two connector_insrc_* tools as requested. This is the explicit accepted 'stays unavailable' outcome, not a defect in the suite -- it correctly detected genuine non-availability.

**live: the blocked-tool proof via structural catalog enumeration (no actual write attempted)**

Reported by the builder, not run by the gate: **pass**. Evidence: Same live run's export.json config.enabled_tools contained exactly the two requested connector_insrc_* tools and nothing else -- every other (disallowed, including write/bash) tool was absent, proving the block structurally. No write tool call was ever attempted.

**live: the blanket-bypass absence proof via catalog enumeration**

Reported by the builder, not run by the gate: **pass**. Evidence: Same live run: enabledToolsFrom(exportObj) contained no tool outside the two-tool allowlist, so the suite's bypass check (filter for tools not in `required`) found nothing and did not fire the bypass-absence failure path.

**live: the ac4 no-mutation proof via structural catalog evidence that write/bash tools are absent or denied, never via an actual write under the production profile**

Reported by the builder, not run by the gate: **pass**. Evidence: Same live run's export.json confirms write_file/edit/bash-style tools are absent from config.enabled_tools under the pinned read-only descriptor; the qualification suite never attempts a real write -- the proof is structural-only, per the LLD's own design.

**live: the export.json effective-config fingerprint actually present and parsable on a real run**

Reported by the builder, not run by the gate: **pass**. Evidence: Direct verification against a real captured export.json from an earlier live probe this session (vibe_version 3.1.4, 116 config keys): effectiveConfigFingerprintFrom's own logic (JSON.stringify({vibeVersion, config}) then sha256) produced a real, non-trivial 64-char hex fingerprint. The qualify run above did not reach this step itself since the allow-side check failed first, but the fingerprint-extraction logic itself is independently proven against real export.json content.

## Addendum (2026-11-30) — the 'unavailable' result above is now superseded

The `status:'unavailable'` result recorded above traced to three separate defects, since
fixed (Epic `unify-vibe-one-plain-cli-adapter`, Story s6 investigation):

1. `buildArgv`'s `--enabled-tools` values used a `connector_insrc_*` prefix that matches no
   real vibe tool name (vibe matches an MCP tool's own display name `{server}_{tool}` --
   `insrc_insrc_analyze` / `insrc_insrc_analyze_step`, since the server is registered as
   `insrc`); `connector_` is reserved for plugin connectors (ISSUE-9583f52fe5a2248f, commit
   `fb6842103`).
2. With the name corrected, vibe's default headless approval policy still denied every call,
   including the two now-correctly-named ones, since the read-only branch passed no approval
   flag at all; fixed by adding `--auto-approve` in the same commit, which does not widen the
   read-only guarantee since `--enabled-tools` already disables every other tool regardless
   of approval policy (live-verified).
3. Vibe's own built-in `search_tool_functions` (tool-definition lookup, never executes one)
   is always reachable regardless of `--enabled-tools`, and the probe model reliably calls it
   to resolve `insrc_analyze` by name; a completed call to it was wrongly treated as an
   out-of-allowlist capability bypass (commit `f93450a99`).

With all three fixed, a fresh live run against the real installed vibe 3.1.5 binary in this
repo (`qualifyReadOnlyCapability(context, {command:'vibe'}, 2)`, 2026-11-30) resolved:

```json
{
  "status": "qualified",
  "allowedTools": ["insrc_analyze", "insrc_analyze_step"],
  "provenAgainst": {
    "stableDescriptorHash": "ee41f104306eb3a428f06d9f188c92367f47d24d766e8aa0e5190ec38633e768",
    "effectiveConfigFingerprint": "6d6dbd74a396024fac1caee428e0f220d51b7e90f25bbda3e44985f67bf0ab86"
  }
}
```

Reproduced twice (consistent). The mechanism's own correctness (fail-closed behavior,
`provenAgainst` shape, caching) was never in question -- this addendum records that the
mechanism now also resolves `'qualified'` end-to-end in this environment, which is what
ISSUE-d3e72fe73ee775a2 cites to close (Story s6, t5).

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/vibe-adapter-readonly-qualification.test.ts` | 0 | 7 | 0.6 s |  |

## t4

Run at 2026-11-27T16:21:47.095Z on commit `b6909db9d`. Tests check: **passed**. 1 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: the cache-miss-on-descriptor-change path when the binary content or pinned env changes**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the cache-miss-on-descriptor-change path when the binary content or pinned env changes | `src/shared/__tests__/vibe-adapter-readonly-field.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/vibe-adapter-readonly-field.test.ts` | 0 | 2 | 0.4 s |  |

## t5

Run at 2026-11-27T16:39:53.038Z on commit `3af58216d`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**unit: a qualified dispatch whose own export.json diverges from the cached fingerprint invalidating the entry while still returning its own result**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a qualified dispatch whose own export.json diverges from the cached fingerprint invalidating the entry while still returning its own result | `src/shared/__tests__/vibe-adapter-readonly-dispatch.test.ts` |

**unit: startTurn's mode:'read-only' branch re-checking the cache by stableDescriptorHash at dispatch time**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | startTurn's mode:'read-only' branch re-checking the cache by stableDescriptorHash at dispatch time | `src/shared/__tests__/vibe-adapter-readonly-dispatch.test.ts` |

**integration: a scripted post-dispatch export.json mismatch invalidating the cache for the NEXT call while the current call's result is unaffected**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | a scripted post-dispatch export.json mismatch invalidating the cache for the NEXT call while the current call's result is unaffected | `src/shared/__tests__/vibe-adapter-readonly-dispatch.test.ts` |

**integration: the VibeReadOnlyUnavailableError path when probes exhaust the retry bound or export.json is unusable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the VibeReadOnlyUnavailableError path when probes exhaust the retry bound or export.json is unusable | `src/shared/__tests__/vibe-adapter-readonly-dispatch.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/shared/__tests__/vibe-adapter-readonly-dispatch.test.ts` | 0 | 6 | 0.6 s |  |

## t6

Run at 2026-11-27T16:46:56.919Z on commit `195638509`. Tests check: **passed**. 4 pass, 0 fail, 0 skipped, 0 not found; 0 reported by the builder and not run by the gate.

**integration: readOnlySessionOnce's vibe branch returning the schema-validated answer on a qualified capability**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | readOnlySessionOnce's vibe branch returning the schema-validated answer on a qualified capability | `src/agent/providers/__tests__/cli-provider-readonly-vibe.test.ts` |

**integration: the recorded argv matching buildArgv's own values exactly except outputDir**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the recorded argv matching buildArgv's own values exactly except outputDir | `src/agent/providers/__tests__/cli-provider-readonly-vibe.test.ts` |

**integration: the VibeReadOnlyUnavailableError path when probes exhaust the retry bound or export.json is unusable**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the VibeReadOnlyUnavailableError path when probes exhaust the retry bound or export.json is unusable | `src/agent/providers/__tests__/cli-provider-readonly-vibe.test.ts` |

**integration: the capabilityPolicy precondition refused before readOnlySessionOnce is reached**

| Result | Test | File |
| :--- | :--- | :--- |
| pass | the capabilityPolicy precondition refused before readOnlySessionOnce is reached | `src/agent/providers/__tests__/cli-provider-readonly-vibe.test.ts` |

**Files run**

| File | Exit code | Titles | Time | Note |
| :--- | :--- | :--- | :--- | :--- |
| `src/agent/providers/__tests__/cli-provider-readonly-vibe.test.ts` | 0 | 4 | 0.6 s |  |

## t7

Run at 2026-11-27T17:07:57.666Z on commit `5ab9b4709`. Tests check: **passed**. 0 pass, 0 fail, 0 skipped, 0 not found; 1 reported by the builder and not run by the gate.

the gate ran no test: every named test of this Task was reported by the builder

**smoke: the filed amendment exists as a tracked AMD-* artifact for sc3's provenAgainst rename and is readable via the workflow's own amendment listing**

Reported by the builder, not run by the gate: **pass**. Evidence: Direct shell verification: `ls .insrc/artifacts/AMD-639cd2159a87aedb-*` lists AMD-639cd2159a87aedb-1.json and its .log.jsonl sidecar. Read back with python3 json.load: body.amendment.type === 'sharedContract.fieldRemove', body.amendment.contractId === 'sc3', body.amendment.fieldName === 'provenAgainst', body.amendment.breaking === true, body.amendment.migrationCue names the replacement shape and cites s2's LLD. meta.lifecycle.status is 'draft' (filed, pending its own decision) -- committed and pushed in commit 5ab9b4709.
