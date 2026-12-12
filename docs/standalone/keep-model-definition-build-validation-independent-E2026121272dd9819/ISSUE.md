<!-- insrc:artifact ISSUE-72dd981922705b78 -->

# Keep model-definition build validation independent of application paths

## Reproduction

At source commit 0b24f5379618e931447a3f5630831ea415cda573, create a fresh ext4 WSL Ubuntu-24.04 source candidate under the S1 owned-build driver with authenticated Node 22.22.1/npm and pinned headers. Run the candidate's npm ci then npm run build. npm ci installs 680 packages; build fails at scripts/check-model-definitions.mjs with 'WSL application paths require authenticated entry admission', through model-catalog -> getLogger -> getRoot -> buildCliTransport -> PATHS.agentLog. Expected: validate shipped model definitions structurally before application setup, rejecting invalid definitions without opening application paths. Native inventory and native qualification were not produced. Owned build actor cleanup reports confirmedClosed; failed fixtures retained. Related Epic b96c401021db48d8 S1/T17. [[c1]] [[c2]]

## Root cause

The build-check entry dynamically imports the daemon catalog validator before selecting a path-free logging context. Catalog import eagerly constructs its logger, whose default CLI transport resolves guarded application paths. The WSL application-path guard correctly refuses this pre-admission build process. This is a build-time validation side effect, not a missing right to run the application. Analyzer import coverage is incomplete; direct source reads and the actual WSL stack establish the dependency chain. [[c1]] [[c2]] [[c3]]

## Fix intent

Make the structural build check independent of runtime application paths, configuration and logging. Preserve shipped-catalog pinning, invalid-entry failure and WSL application admission. Add regression coverage for valid/invalid catalog checks with unusable application paths and inherited logging modes; verify no application state is created. Validate with the repository coordinator, typecheck and a new fresh WSL owned-runtime source build. T17 remains incomplete until the entire native matrix and closure checks pass. No production activation or S8 receipt. [[c1]] [[c3]]

## Citations

- **[[c1]]** `code` `scripts/check-model-definitions.mjs`
- **[[c2]]** `doc` `docs/epics/deliver-native-windows-daemon-E20261206b96c4010/S001/evidence/s1-t17-build-failure-2026-12-12/summary.json`
- **[[c3]]** `code` `src/config/__tests__/check-model-definitions.test.ts`
