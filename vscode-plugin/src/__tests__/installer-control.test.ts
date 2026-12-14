import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { test } from 'node:test';
import { INSTALLED_MCP_ENTRY, MAX_CONTROL_BYTES } from '../../../src/installer/contracts.js';
import type { Target } from '../../../src/installer/contracts.js';
import type { InstallationInspection } from '../../../src/installer/manager-observation.js';
import { InstallerControl } from '../installer-control.js';
import { fixtureAssets, writeAssets } from './_installer-assets-fixture.js';

const target: Target = { os: process.platform as Target['os'], arch: process.arch as Target['arch'], baseline: 'fixture' };
const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";

async function setup() {
  const root = await mkdtemp(join(await realpath('/tmp'), 'ic-'));
  const home = join(root, "insrc Ω's $(false)");
  const control = new InstallerControl(root, { home, installationId: 'test-installation' });
  const directory = join(root, 'assets', 'installer');
  const baseline = fixtureAssets(target);
  await writeAssets(directory, baseline);
  const node = join(home, 'runtimes', 'verified', 'bin', 'node');
  const managerEntry = join(home, 'releases', 'release-1', 'manager.mjs');
  const endpoint = control.location.daemonEndpoint;
  const selected = { mode: 'bundle' as const, releaseId: 'release-1', node, managerEntry, endpoint };
  const frame = { schemaVersion: 1 as const, installationId: control.location.installationId, target };
  const mockObservation = async (observation: InstallationInspection, operationId = '') => {
    const files = fixtureAssets(target, 'qualified', source => source.replace(
      'if [ "$inspect_mode" -eq 1 ]; then inspect_installation; exit "$?"; fi',
      `[ "$inspect_mode" -eq 1 ] && [ "$home" = ${quote(home)} ] && [ "$identity" = test-installation ] && [ "$operation" = ${quote(operationId)} ] || exit 42
printf '%s\\n' ${quote(JSON.stringify(observation))}
exit 0`,
    ));
    await writeAssets(directory, files);
  };
  return { root, home, control, directory, selected, frame, baseline, mockObservation };
}

test('selected-control-discovery-matrix-and-read-only-missing-home', async () => {
  const { root, home, control, selected, frame, mockObservation } = await setup();
  try {
    // The real canonical read-only path classifies a fresh home before Node.
    assert.deepEqual(await control.inspect(), { ...frame, status: 'missing' });
    await assert.rejects(readdir(home), { code: 'ENOENT' });
    await mkdir(home);
    assert.equal((await control.inspect()).status, 'missing');
    assert.deepEqual(await readdir(home), []);
    await writeFile(join(home, 'daemon.pid'), 'legacy fixture');
    assert.equal((await control.inspect()).status, 'unmanaged');

    const daemon = { releaseId: selected.releaseId, instanceId: 'daemon-1', endpoint: selected.endpoint };
    const active = { operationId: 'upgrade-1', phase: 'blocked' as const, errorCode: 'hook-failed',
      hook: { id: 'graph-hook', version: '1.0.0', stage: 'test' as const } };
    const last = { operationId: 'previous', phase: 'ready' as const };
    const states: InstallationInspection[] = [
      { ...frame, status: 'stopped', selected, last },
      { ...frame, status: 'ready', selected, daemon, last },
      { ...frame, status: 'busy', selected, active: { operationId: 'drain-1', phase: 'quiescing' } },
      { ...frame, status: 'blocked', selected, active, retry: { kind: 'upgrade', operationId: active.operationId } },
      { ...frame, status: 'blocked', retry: { kind: 'install-cleanup', operationId: 'failed-install' } },
      { ...frame, status: 'uncertain', code: 'controller-corrupt' },
      { ...frame, status: 'unsupported', code: 'inspection-unsupported' },
    ];
    for (const state of states) {
      await mockObservation(state);
      assert.deepEqual(await control.inspect(), state);
    }
    const mcpEntry = join(home, 'releases', selected.releaseId, INSTALLED_MCP_ENTRY);
    await mockObservation({ ...frame, status: 'ready', daemon, selected: { ...selected, mcpEntry } });
    assert.equal((await control.inspect()).selected?.mcpEntry, mcpEntry);
    await mockObservation({ ...frame, status: 'ready', daemon,
      selected: { ...selected, mcpEntry: join(home, 'releases', 'other', INSTALLED_MCP_ENTRY) } });
    await assert.rejects(control.inspect(), { code: 'control-frame-invalid' });
    const correlated = { ...frame, status: 'ready', selected, daemon, last,
      launch: { operationId: last.operationId, match: 'last' } } as const;
    await mockObservation(correlated, last.operationId);
    assert.deepEqual(await control.inspect({ operationId: last.operationId }), correlated);
    await mockObservation({ ...correlated, launch: { operationId: 'unrelated', match: 'last' } }, last.operationId);
    await assert.rejects(control.inspect({ operationId: last.operationId }), { code: 'control-frame-invalid' });
    await mockObservation({ ...frame, status: 'ready', selected, daemon: { ...daemon, releaseId: 'other' } });
    await assert.rejects(control.inspect(), { code: 'control-frame-invalid' });
    await mockObservation({ ...frame, status: 'stopped', selected: { ...selected, node: process.execPath } });
    await assert.rejects(control.inspect(), { code: 'control-frame-invalid' });
    await rm(join(root, 'assets'), { recursive: true });
    await assert.rejects(control.inspect(), { code: 'control-unavailable' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('VS Code inspection admits bundle, legacy dev, and timestamped dev selections', async () => {
  const { root, home, control, selected, frame, mockObservation } = await setup();
  try {
    const releaseMcp = join(dirname(selected.managerEntry), INSTALLED_MCP_ENTRY);
    const version = join(home, 'daemon-202402291230');
    const dev = { ...selected, mode: 'dev' as const, managerEntry: join(version, 'manager.mjs') };
    const selections = [
      { ...selected, mcpEntry: releaseMcp },
      { ...selected, mode: 'dev' as const, mcpEntry: releaseMcp },
      dev,
      { ...dev, mcpEntry: join(version, INSTALLED_MCP_ENTRY) },
    ];
    for (const selection of selections) {
      const observation: InstallationInspection = { ...frame, status: 'ready', selected: selection,
        daemon: { releaseId: selection.releaseId, instanceId: 'daemon-1', endpoint: selection.endpoint } };
      await mockObservation(observation);
      assert.deepEqual(await control.inspect(), observation);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('VS Code inspection rejects invalid dev paths and unrelated owner frames', async () => {
  const { root, home, control, selected, frame, mockObservation } = await setup();
  try {
    const version = join(home, 'daemon-202402291230');
    const dev = { ...selected, mode: 'dev' as const, managerEntry: join(version, 'manager.mjs') };
    const daemon = { releaseId: dev.releaseId, instanceId: 'daemon-1', endpoint: dev.endpoint };
    const ready = { ...frame, status: 'ready' as const, selected: dev, daemon };
    const release = dirname(selected.managerEntry);
    const invalid: InstallationInspection[] = [
      { ...ready, selected: { ...dev, mode: 'bundle' } },
      { ...ready, selected: { ...dev, managerEntry: join(home, 'daemon-202602291230', 'manager.mjs') } },
      { ...ready, selected: { ...dev, managerEntry: join(version, 'nested', 'manager.mjs') } },
      { ...ready, selected: { ...dev, managerEntry: join(version, 'alternate.mjs') } },
      { ...ready, selected: { ...dev, mcpEntry: join(home, 'daemon-202402291231', INSTALLED_MCP_ENTRY) } },
      { ...ready, selected: { ...selected, managerEntry: `${release}/sub/../manager.mjs` } },
      { ...ready, selected: { ...selected, managerEntry: `${release}//manager.mjs` } },
      { ...ready, selected: { ...selected, mode: 'dev', mcpEntry: `${release}/out//bin/insrc-mcp.js` } },
      { ...ready, selected: { ...dev, node: process.execPath } },
      { ...ready, selected: { ...dev, endpoint: { ...dev.endpoint, installationId: 'unrelated' } } },
      { ...ready, daemon: { ...daemon, releaseId: 'unrelated' } },
      { ...ready, installationId: 'unrelated' },
      { ...ready, launch: { operationId: 'unrelated', match: 'last' } },
    ];
    for (const observation of invalid) {
      await mockObservation(observation);
      await assert.rejects(control.inspect(), { code: 'control-frame-invalid' });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('confirmed immediate control rechecks the complete drain before spawning the manager', async () => {
  const { root, control, selected, frame, mockObservation } = await setup();
  try {
    await mkdir(dirname(selected.node), { recursive: true });
    await writeFile(selected.node, `#!/bin/sh\nexec ${quote(process.execPath)} "$@"\n`, { mode: 0o700 });
    await mkdir(dirname(selected.managerEntry), { recursive: true });
    const proof = { operationId: 'existing-drain', releaseId: selected.releaseId, instanceId: 'daemon-1' };
    const request = { action: 'stop', shutdownMode: 'immediate', operationId: proof.operationId } as const;
    const active = { operationId: proof.operationId, phase: 'quiescing' as const };
    const busy = { ...frame, status: 'busy' as const, selected, active };
    const response = { protocolVersion: 1, operationId: proof.operationId, kind: 'progress', state: active, retryable: false };
    await writeFile(selected.managerEntry, `
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
assert.deepEqual(JSON.parse(readFileSync(0, 'utf8')), ${JSON.stringify({ ...request, protocolVersion: 1, installationId: frame.installationId })});
process.stdout.write(${JSON.stringify(JSON.stringify(response) + '\n')});
`);
    await mockObservation(busy);
    await assert.rejects(control.execute(request, { selected, expectedImmediate: proof }), { code: 'selection-changed' });
    await mockObservation({ ...busy, immediateStop: { ...proof, instanceId: 'stale' } });
    await assert.rejects(control.execute(request, { selected, expectedImmediate: proof }), { code: 'selection-changed' });
    await mockObservation({ ...busy, immediateStop: proof });
    assert.deepEqual(await control.execute(request, { selected, expectedImmediate: proof }), response);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('installed-manager-uses-verified-runtime-selected-home-and-bounded-identity-matched-frames', async () => {
  const { root, home, control, selected, frame, mockObservation } = await setup();
  try {
    await mkdir(dirname(selected.node), { recursive: true });
    await writeFile(selected.node, `#!/bin/sh
[ "${'$'}{NODE_OPTIONS-unset}" = unset ] && [ "${'$'}{NODE_PATH-unset}" = unset ] && [ "${'$'}{NODE_COMPILE_CACHE-unset}" = unset ] || exit 77
export VERIFIED_RUNTIME=${quote(selected.node)}
exec ${quote(process.execPath)} "$@"
`, { mode: 0o700 });
    await mkdir(dirname(selected.managerEntry), { recursive: true });
    const result = { protocolVersion: 1, operationId: 'task-1', kind: 'result', state: { operationId: 'task-1', phase: 'ready' }, retryable: false };
    const progress = { ...result, kind: 'progress', state: { operationId: 'task-1', phase: 'activating' } };
    const request = { operationId: 'task-1', action: 'start' } as const;
    const writeManager = (body: string) => writeFile(selected.managerEntry, body);
    await writeManager(`
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
assert.deepEqual(process.argv.slice(2), ${JSON.stringify(['--home', home, '--installation-id', frame.installationId])});
assert.equal(process.env.INSRC_HOME, ${JSON.stringify(home)});
assert.equal(process.env.INSRC_INSTALLATION_ID, ${JSON.stringify(frame.installationId)});
assert.equal(process.env.VERIFIED_RUNTIME, ${JSON.stringify(selected.node)});
const input = readFileSync(0, 'utf8');
assert.equal(input.split('\\n').length, 2);
assert.deepEqual(JSON.parse(input), ${JSON.stringify({ ...request, protocolVersion: 1, installationId: frame.installationId })});
process.stdout.write(${JSON.stringify(JSON.stringify(progress) + '\n')});
process.stdout.write(${JSON.stringify(JSON.stringify(result) + '\n')});
`);
    for (const mode of ['bundle', 'dev'] as const) {
      const choice = { ...selected, mode };
      await mockObservation({ ...frame, status: 'stopped', selected: choice });
      const received: unknown[] = [];
      assert.deepEqual(await control.execute(request, { selected: choice, onProgress: event => received.push(event) }), result);
      assert.deepEqual(received, [progress]);
    }
    await mockObservation({ ...frame, status: 'stopped', selected });
    await assert.rejects(control.execute(request, { selected: { ...selected, releaseId: 'other' } }), { code: 'selection-changed' });
    await assert.rejects(control.execute({ ...request, action: 'install' } as never, { selected }), { code: 'install-terminal-required' });
    await assert.rejects(control.execute({ operationId: 'task-1', action: 'retry-migration' }, { selected }), { code: 'selection-changed' });

    for (const payload of [
      JSON.stringify({ ...result, operationId: 'different', state: { ...result.state, operationId: 'different' } }) + '\n',
      JSON.stringify({ ...result, state: { ...result.state, operationId: 'different' } }) + '\n',
      (JSON.stringify(result) + '\n').repeat(2),
      'x'.repeat(MAX_CONTROL_BYTES + 1),
      '\n',
      JSON.stringify(progress) + '\n',
    ]) {
      await writeManager(`process.stdin.resume(); process.stdout.write(${JSON.stringify(payload)});`);
      await assert.rejects(control.execute(request, { selected }), { code: 'control-frame-invalid' });
    }
    await writeManager(`process.stdin.resume(); process.stdout.write(${JSON.stringify(JSON.stringify(result))});`);
    await assert.rejects(control.execute(request, { selected }), { code: 'control-unavailable' });
    await writeManager('process.stdin.resume(); setInterval(() => {}, 1000);');
    await assert.rejects(control.execute(request, { selected, timeoutMs: 150 }), { code: 'control-timeout' });

    const abort = new AbortController();
    await writeManager(`process.stdin.resume(); process.stdout.write(${JSON.stringify(JSON.stringify(progress) + '\n')}); setInterval(() => {}, 1000);`);
    await assert.rejects(control.execute(request, { selected, signal: abort.signal, onProgress: () => abort.abort() }), { code: 'control-cancelled' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
