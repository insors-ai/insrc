<!-- insrc:artifact ISSUE-2199f0a64ccf33ad -->

# Defer Vibe logger initialization for safe extension imports

## Reproduction

Run the saved-daemon native authoring qualification in a private extension host with the production-shaped bundled chat/native modules and no shipped pino transport dependency: Node22.22.1, supported VSCode1.141.0, INSRC_NATIVE_SAVED_TESTS=1 INSRC_NATIVE_SAVED_TARGET=floor npm test -- --suite=vscode --concurrency=1 --file-ms=1200000 --test-name-pattern=authoring src/panels/__tests__/scratch-list-native-live.test.ts. Run4935a3f3-ca80-4799-9232-96dfb7a9edd1 exits before authoring evidence. The retained code.log reports 'unable to determine transport target for pino-pretty'; its stack enters getRoot/getLogger while evaluating the Vibe adapter imported through the chat CLI adapter. Expected: importing shared argv/export helpers must not start a backend transport or stop extension-host bootstrap. This blocks fresh native scratchpad qualification after S002 timing and deterministic checks pass. [[c1]] [[c2]]

## Root cause

src/shared/vibe-adapter.ts acquires getLogger('vibe-adapter') at module scope. Its pure shared helper exports are used in the VSCode chat path, so evaluating that module starts backend pino transport initialization even when no Vibe configuration read or CLI turn occurs. The VSCode package is self-contained and does not ship the pino-pretty transport, which the observed import stack cannot resolve. The only log.warn consumers in that module are the existing configuration-reader fallback diagnostics. This is an import-time dependency regression, distinct from scratchpad cache scheduling or the earlier reopen timeout. The analyzer located the existing config reader/helper symbols; ambiguous caller and failed text lookups were supplemented by direct source inspection. [[c1]] [[c2]] [[c3]]

## Fix intent

Make pure Vibe argv/export imports safe without backend logger/transport startup at import time; retain configuration-read warning behavior when the backend configuration reader actually runs. Preserve CLI argv, approval/allowlist behavior, read-only qualification/defaults, exported signatures and unrelated concurrent Vibe changes. Add a packaged/bundled-import regression that needs no pino transport and exercise existing Vibe configuration tests, then rerun actual native authoring with ordinary environment settings. Do not hide the problem by forcing probe-worker logging mode or shipping extra logger transports in the extension. Scope is a localized small bugfix; no schema, data migration or new feature. Human ISSUE approval is required before applying the prepared patch. [[c1]] [[c2]]

## Citations

- **[[c1]]** `code` `src/shared/vibe-adapter.ts` — "const log = getLogger('vibe-adapter');"
- **[[c2]]** `doc` `/home/subho/.insrc/q/s2/insrc-scratch-host-m9U9KV/authoring/code.log` — "Error: unable to determine transport target for "pino-pretty""
- **[[c3]]** `prior-artifact` `docs/epics/linked-scratchpads-vs-code-E202611162846f076/S002/qualification/NATIVE-SCHEDULING-DIAGNOSIS.json`
