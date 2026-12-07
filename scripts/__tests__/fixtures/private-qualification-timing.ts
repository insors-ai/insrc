import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { promisify } from 'node:util';
import { qualificationDeliveryHint } from '../../../src/installer/qualification-delivery.js';
import { openInstallerPrivateDelivery } from '../../installer-private-delivery.mjs';

const brokerScratch = process.platform === 'linux' ? tmpdir() : '/tmp';

export async function assertPrivateQualificationTiming(t: TestContext, mode: 'installed' | 'source-replay'): Promise<void> {
  const root = await mkdtemp(join(await realpath(brokerScratch), 'iq-timing-'));
  const home = join(root, 'home'), scratch = join(root, 'scratch');
  await mkdir(home, { mode: 0o700 });
  await mkdir(scratch, { mode: 0o700 });
  const target = { os: process.platform, arch: process.arch, baseline: 'private-timing-test' };
  const scope = { target, home, scratch, installationId: 'proof', scenarioId: 'install-upgrade', mode: 'bundle', surface: 'manual',
    runId: 'phase', coordinatorRunId: 'coordinator', actorNonce: 'a'.repeat(64), candidateSha256: 'b'.repeat(64) };
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = new URL(mode === 'installed' ? '../../../out/installer/' : '../../../src/installer/', import.meta.url);
  const extension = mode === 'installed' ? 'js' : 'ts';
  const source = new URL(`qualification-delivery.${extension}`, directory).href;
  const policy = new URL('operation-time-budgets.mjs', directory).href;
  const child = `const { admitOwnedQualificationTiming } = await import(${JSON.stringify(source)});
    const { operationTimeBudgets } = await import(${JSON.stringify(policy)});
    await admitOwnedQualificationTiming(${JSON.stringify(home)}, ${JSON.stringify(target)}, 'proof', 'dev-preparation');
    process.stdout.write(JSON.stringify(operationTimeBudgets()));`;
  const managerInspections = (count: number) => `
    const { admitOwnedQualificationTiming } = await import(${JSON.stringify(source)});
    for (let index = 0; index < ${count}; index++) {
      await admitOwnedQualificationTiming(${JSON.stringify(home)}, ${JSON.stringify(target)}, 'proof', 'manager');
    }`;
  const installedEntry = new URL(`lifetime-entry.${extension}`, directory);
  const launchModule = new URL(`managed-launch.${extension}`, directory).href;
  const wrapperModule = new URL(`lifetime-wrapper.${extension}`, directory).href;
  const testLaunch = { location: { home, installationId: scope.installationId }, target };
  // Keep the real installed entry point and timing client. Isolate startup and
  // report the policy at the point where the wrapper would wait for its child.
  const fixtureLoader = `
    export async function load(url, context, next) {
      if (url === ${JSON.stringify(launchModule)}) return {
        format: 'module', shortCircuit: true,
        source: ${JSON.stringify(`export async function readInstalledLaunch() { return ${JSON.stringify(testLaunch)}; }`)},
      };
      if (url === ${JSON.stringify(wrapperModule)}) return {
        format: 'module', shortCircuit: true,
        source: ${JSON.stringify(`import { operationTimeBudgets } from ${JSON.stringify(policy)};
          export async function runLifetime() { process.stdout.write(JSON.stringify(operationTimeBudgets())); }`)},
      };
      return next(url, context);
    }`;
  const wrapperChild = `
    import { register } from 'node:module';
    register(${JSON.stringify('data:text/javascript,' + encodeURIComponent(fixtureLoader))});
    await import(${JSON.stringify(installedEntry.href)});`;
  function invoke(hint?: string, code = child) {
    const env: NodeJS.ProcessEnv = { ...process.env, INSRC_QUALIFICATION_PROFILE: 'slow-vm' };
    if (hint) env[qualificationDeliveryHint] = hint;
    else delete env[qualificationDeliveryHint];
    return promisify(execFile)(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], { env, timeout: 15_000 });
  }
  assert.equal(JSON.parse((await invoke()).stdout).profile, 'normal');
  assert.equal(JSON.parse((await invoke(undefined, wrapperChild)).stdout).runtime.verificationMs, 120_000);
  const profiles = ['darwin', 'linux'].includes(process.platform) ? ['slow-vm', 'normal'] : ['normal'];
  for (const timingProfile of profiles) {
    let ownerActive = true;
    const broker = await openInstallerPrivateDelivery({
      root, scope, assets: new Map(), descriptors: {}, timingProfile,
      assertOwner() { if (!ownerActive) throw new Error('Owner lease disappeared'); },
    });
    try {
      const granted = JSON.parse((await invoke(broker.hint)).stdout);
      assert.equal(granted.profile, timingProfile);
      assert.equal(granted.manager.buildMs, (timingProfile === 'slow-vm' ? 40 : 10) * 60_000);
      const installed = JSON.parse((await invoke(broker.hint, wrapperChild)).stdout);
      assert.equal(installed.profile, timingProfile);
      assert.equal(installed.runtime.verificationMs, (timingProfile === 'slow-vm' ? 8 : 2) * 60_000);
      assert.deepEqual((await broker.observe()).timing, [
        { endpoint: 'predecessor', role: 'dev-preparation', profile: timingProfile },
        { endpoint: 'predecessor', role: 'lifetime-wrapper', profile: timingProfile },
      ]);
      if (mode === 'source-replay') {
        await invoke(broker.hint, managerInspections(1));
        broker.advance();
        // The next wrapper is the 129th authenticated timing request.
        await invoke(broker.hint, managerInspections(125));
        const successor = JSON.parse((await invoke(broker.hint, wrapperChild)).stdout);
        assert.equal(successor.profile, timingProfile);
        assert.equal(successor.runtime.verificationMs, (timingProfile === 'slow-vm' ? 8 : 2) * 60_000);
        assert.deepEqual((await broker.observe()).timing, [
          { endpoint: 'predecessor', role: 'dev-preparation', profile: timingProfile },
          { endpoint: 'predecessor', role: 'lifetime-wrapper', profile: timingProfile },
          { endpoint: 'predecessor', role: 'manager', profile: timingProfile },
          { endpoint: 'successor', role: 'manager', profile: timingProfile },
          { endpoint: 'successor', role: 'lifetime-wrapper', profile: timingProfile },
        ]);
      }
      ownerActive = false;
      await assert.rejects(invoke(broker.hint, wrapperChild), /admission-unavailable/);
    } finally { await broker.close(); }
    await assert.rejects(invoke(broker.hint), /no matching live owner/);
    await assert.rejects(invoke(broker.hint, wrapperChild), /admission-unavailable/);
  }
}
