import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { once } from 'node:events';
import { devRuntimeFixture } from './_dev-runtime-fixture.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { privateRuntimePaths, runtimeStorePaths } from '../runtime-policy.js';
import { spawnFixture, stopOwnedChildren } from '../../daemon/tools/__tests__/_proc.js';

let fixtureAvailable = true;
let capture: Awaited<ReturnType<typeof ownedRuntimeHome>>, selected: Awaited<ReturnType<typeof devRuntimeFixture>>;
const target = { os: process.platform as 'darwin' | 'linux' | 'win32', arch: process.arch as 'arm64' | 'x64', baseline: 'local-fixture' };
before(async () => {
  capture = await ownedRuntimeHome('itc-');
  try { selected = await devRuntimeFixture(join(capture.root, 'h'), target, 'fixture', capture); }
  catch (cause) { await capture.cleanup(); throw cause; }
});
after(async () => { if (capture) await capture.cleanup(); });
function diagnostic(reason: string): string {
  const root = runtimeStorePaths(selected.location.home, selected.identity).root;
  const quoted = "'" + root.replaceAll("'", "'\\''") + "'";
  return `Shared Node runtime verification failed at "${root}": ${reason}. This runtime is shared by all releases; no repair was attempted. Manual recovery only: stop all Insrc consumers of "${selected.location.home}". Do not delete anything. If the runtime-entry root is not owner-writable, first restore owner write on that root only: chmod u+w ${quoted}. Preserve and move the entire entry outside the runtime store, then rerun the authenticated installer. This procedure is not protected by operation.lock; Insrc cannot confirm that every consumer has stopped. If unsure, leave the entry unchanged and request operator assistance.`;
}
async function fixture(scenarios: string[], corrupt?: 'headers' | 'npm' | 'missing'): Promise<void> {
  if (!fixtureAvailable) throw new Error('Prior fixture consumer completion is unconfirmed; retain the original runtime home');
  let executionAttempted = false;
  const root = capture.root, runtime = selected.runtime.directory, node = selected.runtime.node;
  const npmRoot = join(runtime, target.os === 'win32' ? 'node_modules/npm' : 'lib/node_modules/npm');
  // Prove a valid protected baseline before every deliberate mutation.
  await privateRuntimePaths(selected.location, selected.identity);
  let restore = () => {};
  try {
    if (corrupt) {
      const path = corrupt === 'npm' ? join(npmRoot, 'package.json') : join(runtime, 'include/node/node_version.h');
      const original = readFileSync(path);
      if (corrupt === 'missing') {
        const held = join(root, 'held-header'); chmodSync(dirname(path), 0o700); renameSync(path, held); chmodSync(dirname(path), 0o500);
        restore = () => { chmodSync(dirname(path), 0o700); renameSync(held, path); chmodSync(dirname(path), 0o500); };
      } else {
        const changed = original.toString('utf8').replace(corrupt === 'npm' ? '"version": "10.9.4"' : '#define NODE_MAJOR_VERSION 22', corrupt === 'npm' ? '"version": "99.9.9"' : '#define NODE_MAJOR_VERSION 99');
        assert.notEqual(changed, original.toString('utf8')); assert.equal(Buffer.byteLength(changed), original.length);
        chmodSync(path, 0o644); writeFileSync(path, changed); chmodSync(path, 0o444);
        restore = () => { chmodSync(path, 0o644); writeFileSync(path, original); chmodSync(path, 0o444); };
      }
    }
    for (const scenario of scenarios) {
      const checkout = join(root, `checkout-${scenario}-${corrupt ?? 'good'} ' λ`); mkdirSync(checkout);
      writeFileSync(join(checkout, 'package.json'), JSON.stringify({ name: 'dev-toolchain-fixture', version: '1.0.0', scripts: { preinstall: 'node install-probe.cjs', probe: 'node probe.cjs' } }));
      const pythonProbe = scenario === 'python'
        ? `const cp=require('node:child_process');const p=cp.spawnSync(${JSON.stringify(target.os === 'win32' ? 'python' : 'python3')},['-c',${JSON.stringify("import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.dirname(os.environ['npm_config_node_gyp'])),'gyp','pylib'));import gyp;import gyp.generator.make")}],{stdio:'inherit'});if(p.error)throw p.error;if(p.status!==0)throw Error('bundled node-gyp Python import failed');`
        : '';
      writeFileSync(join(checkout, 'install-probe.cjs'), "const fs=require('node:fs'),path=require('node:path');fs.writeFileSync(path.join(process.env.npm_config_nodedir,'include/node/sdk-header-write'),'yes');fs.writeFileSync(path.join(path.dirname(process.env.npm_execpath),'sdk-npm-write'),'yes');if(!fs.existsSync('.insrc/tmp/test-harness/active/writer'))throw Error('writer missing');fs.writeFileSync('install-owned','yes');" + pythonProbe);
      writeFileSync(join(checkout, 'package-lock.json'), JSON.stringify({ name: 'dev-toolchain-fixture', version: '1.0.0', lockfileVersion: 3, packages: { '': { name: 'dev-toolchain-fixture', version: '1.0.0' } } }));
      writeFileSync(join(checkout, 'probe.cjs'), `const fs=require('node:fs'),cp=require('node:child_process');const npm=cp.execSync('npm --version',{encoding:'utf8'}).trim();fs.writeFileSync('observed.json',JSON.stringify({node:process.execPath,version:process.version,npm,profile:process.env.INSRC_QUALIFICATION_PROFILE,cuda:process.env.ONNXRUNTIME_NODE_INSTALL_CUDA,nodeOptions:process.env.NODE_OPTIONS??null,nodePath:process.env.NODE_PATH??null}));`);
      mkdirSync(join(checkout, 'scripts/test-harness'), { recursive: true });
      for (const name of ['build.mjs', 'context.mjs', 'process.mjs']) copyFileSync(`scripts/test-harness/${name}`, join(checkout, 'scripts/test-harness', name === 'build.mjs' ? 'owner.mjs' : name));
      copyFileSync('scripts/build-installer-control.mjs', join(checkout, 'scripts/build-installer-control.mjs'));
      mkdirSync(join(checkout, 'src/installer/native'), { recursive: true });
      for (const name of ['qualification-time-budgets.mjs', 'operation-time-budgets.mjs']) copyFileSync(`src/installer/${name}`, join(checkout, 'src/installer', name));
      copyFileSync('src/installer/native/control.c', join(checkout, 'src/installer/native/control.c'));
      writeFileSync(join(checkout, 'scripts/test-harness/build.mjs'), "export {withWriter,prepareBuild} from './owner.mjs'; export const buildStages=(run,{npmCli})=>[['accepted-checkout-helper',npmCli]];");
      const tsx = realpathSync('node_modules/tsx/dist/loader.mjs'), file = realpathSync('src/installer/__tests__/dev-toolchain-fixture.mjs');
      executionAttempted = true;
      const child = capture.trackChild(spawnFixture(node, ['--import', realpathSync('src/installer/qualification-time-budgets.mjs'), '--import', tsx, file, checkout, runtime, scenario], { env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '', ...(scenario === 'slow-profile' ? { INSRC_QUALIFICATION_PROFILE: 'slow-vm' } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] }));
      let output = ''; child.stdout!.on('data', data => { output += String(data); }); child.stderr!.on('data', data => { output += String(data); });
      const completion = (async () => {
        try {
          const code = (await once(child, 'close'))[0];
          if (corrupt) {
            assert.equal(code, 1, output);
            assert.deepEqual(JSON.parse(output.trim()), { code: 'runtime-invalid', message: diagnostic(corrupt === 'missing' ? 'Runtime file set is incomplete' : 'Runtime file changed or digest differs') });
          }
          else assert.equal(code, 0, output);
          assert.equal(existsSync(join(checkout, '.insrc/tmp/test-harness/active')), false);
          if (corrupt) assert.equal(existsSync(join(checkout, 'node_modules')), false);
        } finally { await stopOwnedChildren([child]); }
      })();
      capture.trackResource(completion); await completion; executionAttempted = false;
    }
  } catch (cause) {
    if (executionAttempted) { fixtureAvailable = false; capture.retain(cause); }
    throw cause;
  } finally { if (fixtureAvailable) { restore(); await privateRuntimePaths(selected.location, selected.identity); } }
}
test('dev-private-node-and-explicit-npm-cli-work-with-no-host-npm-wrapper', async () => { await fixture(['normal']); });
test('qualification-profile-reaches-manager-worker-private-npm-and-runtime-helpers', async () => { await fixture(['slow-profile']); });
test('dev-build-children-ignore-host-node-npm-and-preserve-explicit-cuda-setting', async () => { await fixture(['cuda-empty', 'cuda-custom']); });
test('native Python imports leave the private Node npm distribution unchanged', async () => { await fixture(['python']); });
test('missing-or-mismatched-private-toolchain-headers-and-prerequisites-refuse-without-elevation', async () => {
  await fixture(['prerequisite', 'alias-scope']);
  for (const corrupt of ['headers', 'npm', 'missing'] as const) await fixture(['bad'], corrupt);
});
