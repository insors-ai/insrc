# T17 native continuation qualification — passed, awaiting registered validation

## Scope and current status

T17 remains open pending fresh serial qualification and the registered validation gate. T18 actual installed-Code qualification and T19 final freeze/human BUILD approval remain outstanding. No production activation or real-user migration has occurred.

Qualification uses actual installed CLI/OAuth adapters and explicit selections: Claude `claude-sonnet-5-5/high`, Codex `gpt-6.1-sol/high`, Vibe `zai-glm-5-3/high`. Main Q&A scenarios use auto permission mode. A separate manual permission-denial observation does not qualify manual-mode Q&A. Existing imported uncertain work remains held; the native conversation contexts tested here are created after publication in a genuinely migrated private generation. No source native handle or historic tool approval is automatically inherited.

The current actor/coordinator is Node22.22.1 on Linux x64. Installed Code1.151.1 uses Node24.22.3/Electron43.8.13. These environments are distinct: T17 cannot by itself qualify the installed Code host. Catalog environment matching must remain exact.

## Fixes and environmental preparation

- Native selection now reads actual daemon model definitions and checks that the explicit model/effort was served. Catalog unavailability fails before waiting for a nonexistent provider request.
- Actual production queue-factory composition and full installed-runtime/payload measurements feed the candidate policy in a fresh private migrated domain. Candidate policy contains neither synthetic human approval nor invented passing qualifications.
- Expected interrupted requests count only when the explicit Stop intent, matching settled control, actual native child receipt and positive departed state agree. Authentication/quota/capability failures remain blocking. Raw failed/interrupted history is retained.
- The harness waits separately for the final session queue transition after the native CLI terminal before disposing its host. Imported sessions remain held.
- The user authorized hardening global runtime installations after reviewing T17-RUNTIME-BLOCKERS.md. Exact observations and applied journal are retained in T17-RUNTIME-PERMISSIONS.json.gz, T17-RUNTIME-HARDENING.json and T17-RUNTIME-HARDENING-OPERATIONS.jsonl.gz. 9,273 entries were hardened, including 6,123 independent byte-identical replacements for Vibe shared hardlinks; cache inodes were not chmodded. All inventoried file contents verified unchanged. Recovery copies remain private outside the checkout.
- Runtime discovery now measures the exact known Debian Python site-customization and shared-library files referenced by the standard library. It does not admit a containing /etc or /usr/lib tree or arbitrary external targets. Dangling links, unknown targets and writable artifacts still refuse.

## Local verification

- Regression run `4d2c7407-7667-4397-9cb3-4d70a27f2931`: native harness2/2 and release policy3/3, no fail/skip/cancel and complete cleanup.
- Regression run `94738ae2-7538-4096-bea3-1291849f51b8`: runtime layout1/1, runtime preparation2/2 and release policy3/3, no fail/skip/cancel and complete cleanup.
- Extension TypeScript no-emit check passed after the Python-layout change. Candidate packaging also passed host/webview typechecks, manifest check and bundle.
- Earlier run `eabcd3e4-f353-4aa7-9ad3-ce1b7b92ce09` passed Claude but refused Codex/Vibe before any provider call due to installed group-write permissions. This predates the runtime-layout product change and does not qualify the updated payload.
- Cancelled run `6f98a246-b49a-40fa-9e86-44f7d605e058` remains incomplete. Its owned namespace and coordinator positively confirmed closure; it is not counted as passed.

## Fresh payload and pending native results

Candidate VSIX: `/home/subho/.cache/insrc-qa-native/87a91f92d2c4ef0a/t17-package-ivgnd8ui/candidate.vsix`. SHA256 `dcc88d4fee6dc827b6f36e756d4c604e39f156937b787f1d19427ced679ff3f5`. Extracted application payload: `/home/subho/.cache/insrc-qa-native/87a91f92d2c4ef0a/t17-package-ivgnd8ui/extracted/extension`. 129 packaged files; extension version0.5.24. Full application manifest is independently measured by each native case.

Fresh three-provider run is still in progress. No new passing result is asserted here. Final raw records, namespace closure and canonical case accounting must be retained before gate validation.

## Checkpoint after fresh run

Canonical run `9f8f822e-ff63-4574-af94-8f130bd59f15` passed both Claude and Codex outer tests, each with both native inner cases and positive root0/waitpid ECHILD closure. Vibe launched one real call but exited1 with `Missing MISTRAL_API_KEY environment variable for mistral provider`. Its global configuration selects `zai-glm-5-3`, while its explicit model list contains `mistral-large-4`. No credential value was read/copied and no authentication/provider configuration was changed. The intended Vibe setup requires user input; Vibe remains unqualified.

The failed producer exposed a genuine disposal bookkeeping defect: recoveryBridge.running treated an ordinary unresolved producer lease as accepted recovery work, causing disposed polling to continue indefinitely despite no recovery flight/control. It now reports only retained flights or unfinished owned recovery controls. It neither clears an ordinary lease nor releases its attention barrier. Native outcome actors remain tracked separately by the dispatcher. The idle-lease regression passed in run `7cb7e559-2c3d-4f4d-b387-3739a985264a`; all four accepted native-disposal cases passed in `d46a2a9e-be62-41e9-b80b-535262ae2716`. Earlier idle regression attempts were invalid fixtures (outside a cold namespace, then missing required runConfig), and are not counted as passed. Extension typecheck passed after the product fix.

The overall native run was deliberately cancelled after the Vibe failure/idle loop: native namespace root1, adopted child8 exit-15, waitpid ECHILD; coordinator confirmedClosed=true. Complete Claude/Codex records and incomplete Vibe evidence are retained losslessly under `evidence/T17/retained-9f8f822e-ff63-4574-af94-8f130bd59f15/`, indexed by `T17-NATIVE-EVIDENCE.json`. The later product/harness change invalidates final qualification: rebuild/requalify affected cases after Vibe setup is resolved. No BUILD/task pass or production activation is claimed.

## Correction: Vibe setup was not the cause

Zero-turn native probes succeeded with the inherited environment both normally and inside the same owned namespace (exit3/turn_limit, no missing-key error). The same pinned interpreter/launcher with only PYTHONDONTWRITEBYTECODE reproduced exit1/Missing MISTRAL_API_KEY. The prepared adapter incorrectly replaced process.env with that one-variable invocation override. It now starts from mappedEnv when explicitly supplied, otherwise process.env, and overlays invocation overrides. Mapper-specific removals remain intact. Existing keyring access is preserved without reading, copying or supplying credentials or editing provider configuration. The earlier missing-key error and model-list observation remain historical evidence, not a request to repair the user's setup.

`T17-NATIVE-ENVIRONMENT-FIX.json` retains the three diagnostic results. Regression run `02b9d4f7-45c9-4d51-bbbe-61d09e27667d` passed125cases (adapter121, idle recovery1, release policy3) with zero fail/skip/cancel. A real functional child verifies inherited PATH/session-bus environment and the Python override. Extension typecheck passed. Rebuilt candidate at `/home/subho/.cache/insrc-qa-native/87a91f92d2c4ef0a/t17-package-jsh7mz1b/candidate.vsix` passed prepublish checks. Fresh Vibe-first qualification is in progress before serial Claude/Codex replay on the same frozen sources/payload.

## Final T17 native round

Runs `c50afa61-e894-4b07-a77e-fdf6ed37e932` (Vibe) and `24708ce8-c2e7-46a3-b6fc-a10915d11e2f` (Claude/Codex) passed all three named outer cases and all six native inner cases with zero skip/cancel/fail. All24scenario records are complete, containing93actualCLIcalls. Each namespace root exited0 with positive waitpid ECHILD, including reaped adopted descendants where present. Exact source and payload digests agree across all records and current source files were independently rehashed. Provider intervals prove serial order Vibe→Claude→Codex. All imported source sessions stayed held and runtime/payload measurements stayed unchanged. `T17-NATIVE-EVIDENCE.json` indexes the lossless retained records and exact runtime tuples/VSIX hash.

Main Q&A qualification covers the recorded auto permission tuples. The separate manual-mode native denial proves independent permission behavior; it does not authorize manual-mode Q&A authoring. Other modes/tuples remain unqualified. The Node22actor is recorded separately from actual installed CodeNode24; T18 must verify the real host. No synthetic approval, actual-user migration or production activation is claimed. Registered T17 validation remains the next gate.
