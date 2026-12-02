import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withRun } from '../../../scripts/test-harness/process.mjs';
import type { Delivery, ManagerEvent } from '../contracts.js';
import { probeDataLease } from '../daemon-data-lease.js';
import { readMigrationExit } from '../lifetime-receipts.js';
import { InstallerManager } from '../manager.js';
import { readMigrationCompletion } from '../migration-completion.js';
import { productionPeers } from '../production-peers.js';
import { runTerminalInstall } from '../terminal-install.js';
import { ollamaFixture } from './_ollama-fixture.js';
import { privateRuntimeTest } from './_private-runtime-test.js';

import { bundleControls, controlRun, hook, prepareFixtureRelease } from './_installed-migration-fixture.js';

async function installedUpgrade(mode: Delivery['mode'], onlyHandoff = false): Promise<void> {
  const f = await ollamaFixture('fixture', { prefix: 'ism-' });
  const { location, target, home, root, capture } = f, { runtime } = f.options;
  const delivery: Delivery = mode === 'bundle'
    ? { mode, repository: 'insors-ai/insrc', channel: 'stable' }
    : { mode, repository: join(root, 'source'), branch: 'installer' };
  const request = (action: string, operationId: string) => ({ protocolVersion: 1, installationId: location.installationId, operationId, action });
  let manager: InstallerManager | undefined;
  const peers = productionPeers(target, location, runtime);
  async function installedManager(directory: string, action: string, operation: string, terminalCommand?: string): Promise<ManagerEvent> {
    // The actual installed manager resolves the exact operation, release,
    // runtime and production peers from the private home.
    const run = controlRun(root);
    const env = { ...run.environment(), PATH: '', HOME: root, USERPROFILE: root, NODE_OPTIONS: '', NODE_PATH: '' };
    const response = await withRun(run, scope => terminalCommand && target.os !== 'win32'
      ? scope.start('/bin/sh', ['-c', terminalCommand], { env })
      : scope.start(runtime.node, [join(directory, 'manager.mjs'), '--home', home, '--installation-id', location.installationId], {
      env,
      ownerChannel: { initial: JSON.stringify(request(action, operation)) + '\n', connect: channel => { channel.end(); } },
    }));
    const output = readFileSync(response.log, 'utf8');
    assert.deepEqual([response.code, response.signal], [0, null], output);
    const result = JSON.parse(output.trim().split('\n').at(-1)!) as ManagerEvent;
    assert.equal(result.kind, 'result');
    return result;
  }
  try {
    f.server.listen(f.port, '127.0.0.1');
    await once(f.server, 'listening');
    await bundleControls(f);
    const dependencies = join(home, 'node_modules');
    // Application dependencies come from the owned test workspace. The
    // immutable installed candidate directories contain no dependency links.
    symlinkSync(fileURLToPath(new URL('../../../node_modules', import.meta.url)), dependencies, 'junction');
    capture.allowFixtureSymlink(dependencies);
    const old = await prepareFixtureRelease(f, delivery, 'a');
    let available = old;
    const port = (mode === 'bundle' ? peers.bundle : peers.dev)!;
    // Control discovery and staging only. The test exercises original
    // production open/verify, dependency, preflight, lifecycle and migration.
    port.resolve = async () => available.offer;
    port.prepare = async (lease, offer) => {
      lease.assertHeld();
      assert.deepEqual(offer, available.offer);
      return available.candidate;
    };
    manager = new InstallerManager(location, target, peers);
    const answers = mode === 'bundle' ? ['bundle', '', '', 'yes'] : ['dev', delivery.repository, delivery.branch, 'yes'];
    const tty = { isTTY: true }, messages: string[] = [];
    const installed = await runTerminalInstall({ location, target, peers, operationId: 'initial', ui: {
      streams: { stdin: tty, stdout: tty, stderr: tty },
      ask: async () => { const answer = answers.shift(); assert.notEqual(answer, undefined); return answer!; },
      write: message => messages.push(message), close() {},
    } });
    assert.equal(installed.kind, 'completed', messages.join(''));
    assert.equal(readMigrationCompletion(location, old.candidate)?.kind, 'first-install');
    assert.equal(existsSync(join(home, 'hook-trace')), false);
    assert.deepEqual(JSON.parse(readFileSync(join(home, 'tui-started'), 'utf8')),
      { release: old.candidate.releaseId, node: runtime.node });
    const observed = await peers.lifecycle!.observe(location);
    assert.equal(observed.state, 'present');
    assert.ok(readFileSync(join(home, 'bin', target.os === 'win32' ? 'insrc.ps1' : 'insrc'), 'utf8').includes(old.candidate.releaseId));
    if (onlyHandoff) return;

    const next = await prepareFixtureRelease(f, delivery, 'b', old.candidate.releaseId);
    available = next;
    const upgradeMessages: string[] = [];
    const upgradeAnswers = ['yes', 'yes'];
    const failed = await runTerminalInstall({ location, target, peers, operationId: 'upgrade', ui: {
      streams: { stdin: tty, stdout: tty, stderr: tty },
      ask: async () => { const answer = upgradeAnswers.shift(); assert.notEqual(answer, undefined); return answer!; },
      write: message => upgradeMessages.push(message), close() {},
    } });
    assert.equal(failed.kind, 'failed', upgradeMessages.join(''));
    const blocked = failed.event;
    assert.ok(blocked);
    assert.equal(blocked.state.phase, 'blocked', blocked.state.message);
    assert.equal(blocked.state.errorCode, 'migration-hook-failed', blocked.state.message);
    assert.equal(blocked.state.hookId, hook.id);
    assert.equal(blocked.state.hookStage, 'run');
    assert.equal(probeDataLease(location), 'released');
    const state = manager.inspect();
    assert.equal(state.kind, 'present');
    assert.equal(state.snapshot.installation.activeReleaseId, old.candidate.releaseId);
    assert.equal(readMigrationCompletion(location, next.candidate), undefined);

    const diagnostic = /Migration hook graph-format@1 \(run\)/;
    assert.match(upgradeMessages.join(''), diagnostic);
    const command = upgradeMessages.find(line => line.includes('"action":"retry-migration"'))?.trim();
    assert.ok(command, upgradeMessages.join(''));
    assert.ok(command.includes('"operationId":"upgrade"'));
    assert.ok(command.includes(join(old.candidate.directory, 'manager.mjs')));
    assert.ok(command.includes(runtime.node));

    const retryMessages: string[] = [];
    const retry = await runTerminalInstall({ location, target, peers, operationId: 'new-install', ui: {
      streams: { stdin: tty, stdout: tty, stderr: tty },
      ask: async () => assert.fail('Blocked upgrade must not prompt for a different operation'),
      write: message => retryMessages.push(message), close() {},
    } });
    assert.equal(retry.errorCode, 'busy');
    assert.match(retryMessages.join(''), diagnostic);
    assert.ok(retryMessages.includes(command + '\n'));
    const restarted = await installedManager(old.candidate.directory, 'retry-migration', 'upgrade', command);
    assert.equal(restarted.state.phase, 'ready', restarted.state.message);
    assert.equal(restarted.state.candidateId, next.candidate.releaseId);
    assert.equal(restarted.state.hookId, undefined);
    assert.equal(restarted.state.hookStage, undefined);
    const proof = readMigrationCompletion(location, next.candidate);
    assert.equal(proof?.kind, 'upgrade');
    assert.equal(proof.outcome, 'migrated');
    assert.equal(proof.operationId, 'upgrade');
    assert.equal(proof.fromReleaseId, old.candidate.releaseId);
    assert.equal(readMigrationExit(location, proof.admission).exitCode, 0);
    const trace = join(home, 'hook-trace');
    const expected = ['check', 'run', 'check', 'test'].map(stage => stage + ' ' + runtime.node + '\n').join('');
    assert.equal(readFileSync(trace, 'utf8'), expected);
    const readyFile = join(home, 'application-ready'), before = JSON.parse(readFileSync(readyFile, 'utf8'));
    assert.equal(before.release, next.candidate.releaseId);
    assert.equal(before.node, runtime.node);

    const stopped = await installedManager(next.candidate.directory, 'stop', 'before-cold-start');
    assert.equal(stopped.state.phase, 'stopped', stopped.state.message);
    const cold = await installedManager(next.candidate.directory, 'start', 'cold-start');
    assert.equal(cold.state.phase, 'ready', cold.state.message);
    const after = JSON.parse(readFileSync(readyFile, 'utf8'));
    assert.equal(after.release, next.candidate.releaseId);
    assert.equal(after.node, runtime.node);
    assert.notEqual(after.instance, before.instance);
    assert.equal(readFileSync(trace, 'utf8'), expected);
    assert.deepEqual(readMigrationCompletion(location, next.candidate), proof);
  } finally {
    try {
      const observed = manager && await peers.lifecycle!.observe(location);
      if (observed && observed.state === 'present') {
        const stopped = await manager!.execute(request('stop', 'fixture-cleanup'));
        assert.equal(stopped.state.phase, 'stopped', stopped.state.message);
      }
      assert.ok(['absent', 'released'].includes(probeDataLease(location)), 'Fixture daemon must release its data lease before disposal');
    } catch (error) {
      capture.retain(error);
      throw error;
    } finally {
      await f.cleanup();
    }
  }
}

privateRuntimeTest(import.meta.url, 'Installed bundle predecessor upgrades and explicitly retries with representative state',
  () => installedUpgrade('bundle'));
privateRuntimeTest(import.meta.url, 'Installed dev predecessor upgrades and explicitly retries with representative state',
  () => installedUpgrade('dev'));
privateRuntimeTest(import.meta.url, 'Fresh installed terminal completes readiness and launches the TUI after lock release',
  () => installedUpgrade('bundle', true));
