const testCase = (file, title, parent) => ({ file: `src/installer/__tests__/${file}.test.ts`, title, ...(parent && { parent }) });

const activationTitle = 'the admitted manager activates the verified private runtime and reconciles only its exact ready incarnation';
const gracefulExit = testCase('lifecycle-peer', 'the real manager waits past a graceful acknowledgement for wrapper exit, and reconciliation needs the exact retained receipt');
const installedUpgrade = {
  bundle: testCase('installed-migration', 'Installed bundle predecessor upgrades and explicitly retries with representative state'),
  dev: testCase('installed-migration', 'Installed dev predecessor upgrades and explicitly retries with representative state'),
};
const noPreparation = {
  bundle: testCase('dev-manager', 'bundled manager metadata does not start source preparation'),
  dev: testCase('installed-dev', 'dev-open-verify-and-fresh-manager-reopen-never-fetch-or-build'),
};
const faults = {
  bundle: testCase('bundle', 'download digest target runtime cancellation and retry preserve incumbent'),
  dev: testCase('dev-manager', 'manager checkpoint rejects source mutation after durable acceptance'),
};

const scenarios = {
  'install-upgrade-private-node': mode => [installedUpgrade[mode], noPreparation[mode],
    testCase('dependencies', 'private-runtime-provenance-rejects-path-node-and-wrong-target')],
  'graceful-stop-restart': () => [testCase('lifecycle-activation', activationTitle), gracefulExit,
    testCase('lifecycle-peer', 'explicit restart recovery resumes the original drain and waits for exact exit before activating')],
  'migration-retry': mode => [installedUpgrade[mode],
    testCase('migration-recovery', 'Retry distinguishes exact pre-spawn failure from uncertain launch and never repeats a validated prefix'),
    testCase('upgrade-hooks', 'Repeated migration retries preserve the validated hook prefix and completed attempt receipts'),
    testCase('migration-journal', 'Atomic journal replacement preserves the validated prefix and run-started marker')],
  'dependency-consent': () => [
    testCase('dependencies', 'dependency-state-matrix-distinguishes-ready-stopped-missing-and-unavailable'),
    testCase('dependencies', 'inspect-and-decline-have-zero-mutation-or-process-side-effects'),
    testCase('dependencies', 'agent-zero-one-many-detection-never-spawns-auth-model-or-install'),
    testCase('dependency-integration', 'accepted-official-payload-is-user-only-and-discloses-install-and-start')],
  'archive-journal-offer-and-owner-faults': mode => [faults[mode],
    testCase('migration-journal', 'Migration journal rejects malformed or mismatched operation, module and session evidence'),
    testCase('expected-upgrade-offer', 'offer changed or disappeared after terminal consent is rejected under the owner lock'),
    testCase('expected-upgrade-offer', 'two terminal launches keep the original manager admission and one mutation'),
    testCase('expected-upgrade-offer', 'canonical POSIX asset rejects invalid flag mixes and hands one exact offer through the native terminal'),
    testCase('bootstrap', 'bootstrap reuses verified cached runtime and control offline with quoted Unicode paths'),
    testCase('migration-recovery', 'Manager death and activation admission replacement retain original validated journal and receipt')],
  'native-immediate-exit': () => [testCase('native-immediate', 'explicit immediate reply exits the calling process past a pending drain and bypasses a real C atexit hook')],
  'native-immediate-store-reopen': () => [testCase('lifecycle-activation',
    'macOS restarts the exact release after graceful and native immediate exit and reopens both stores', activationTitle)],
  'linux-immediate-refusal': () => [testCase('lifecycle-peer', 'Linux immediate shutdown refusal preserves the graceful owner until exact exit')],
};

export const lifecycleQualificationScenarioIds = Object.freeze(Object.keys(scenarios));

/** Resolve the manual fixture cases while retaining unavailable native rows for the target matrix. */
export function planLifecycleQualification({ platform, processArchitecture, translation }, mode, ids = lifecycleQualificationScenarioIds) {
  if (mode !== 'bundle' && mode !== 'dev') throw new Error('Select one lifecycle qualification mode');
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) throw new Error('Select distinct lifecycle qualification scenarios');
  return ids.map(id => {
    if (typeof id !== 'string' || !Object.hasOwn(scenarios, id)) throw new Error(`Unknown lifecycle qualification scenario: ${id}`);
    const key = { mode, surface: 'manual', id };
    if (platform === 'win32') return { ...key, status: 'deferred', reason: 'Windows is deferred', cases: [] };
    if (translation !== 'native') return { ...key, status: 'unavailable', reason: 'Native execution is required', cases: [] };
    if (id === 'native-immediate-exit' || id === 'native-immediate-store-reopen') {
      if (platform !== 'darwin' || processArchitecture !== 'arm64') {
        return { ...key, status: 'unavailable', reason: 'Native immediate shutdown is available only on macOS ARM64', cases: [] };
      }
    }
    if (id === 'linux-immediate-refusal' && platform !== 'linux') {
      return { ...key, status: 'unavailable', reason: 'This refusal must be observed on Linux', cases: [] };
    }
    return { ...key, status: 'selected', cases: scenarios[id](mode) };
  });
}

export function lifecycleQualificationArgs(rows) {
  const cases = rows.flatMap(row => row.cases);
  if (!cases.length) throw new Error('No runnable lifecycle qualification scenarios for this target');
  const files = [...new Set(cases.map(({ file }) => file))];
  const titles = [...new Set(cases.map(({ title, parent }) => parent ?? title))];
  const escaped = titles.map(title => title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return [`--test-name-pattern=^(?:${escaped.join('|')})$`, ...files];
}
