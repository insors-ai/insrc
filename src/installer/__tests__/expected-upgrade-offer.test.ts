import assert from 'node:assert/strict';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { assertManagerBoundary } from '../../../scripts/package-installer.mjs';
import { renderInstallerBootstrap } from '../../../scripts/render-installer-bootstrap.mjs';
import { spawnFixture } from '../../daemon/tools/__tests__/_proc.js';
import type { DependencyReport } from '../contracts.js';
import { ControllerStore } from '../controller-store.js';
import { digest } from '../release-descriptor.js';
import { runTerminalInstall } from '../terminal-install.js';
import type { TerminalUI } from '../terminal-install.js';
import { installedControlFixture } from './_installed-control-fixture.js';
import { managerFixture } from './_manager-fixture.js';

const available: DependencyReport = { runtimeReady: true, ollama: 'ready', agents: { claude: true, codex: false, vibe: false }, blockers: [], recommendations: [] };
function terminal(answers: string[]) {
  const asked: string[] = [], output: string[] = [];
  let closed = false;
  const ui: TerminalUI = {
    streams: { stdin: { isTTY: true }, stdout: { isTTY: true }, stderr: { isTTY: true } },
    async ask(question) {
      asked.push(question);
      const answer = answers.shift(); assert.notEqual(answer, undefined, question); return answer!;
    },
    write(text) { output.push(text); },
    close() { closed = true; },
  };
  return { ui, asked, output, closed: () => closed };
}

test('expected offer mismatch and ineligible installations stop before dependency prompts or shutdown', async () => {
  const f = await managerFixture(), other = await managerFixture();
  try {
    const local = await f.manager().checkUpgrade(), foreign = await other.manager().checkUpgrade();
    assert.ok(local && foreign); assert.notEqual(local.offerId, foreign.offerId);
    let dependencyReads = 0, cleanups = 0;
    f.peers.dependencies!.inspect = async () => { dependencyReads++; return available; };
    f.peers.dependencies!.cleanupInstall = async () => { cleanups++; };
    const path = join(f.home, 'install/controller.json');
    const options = { location: f.location, target: f.target, peers: f.peers, operationId: 'expected-launch' };
    const before = readFileSync(path);
    for (const [expectedOfferId, code] of [['invalid', 'schema-invalid'], ['f'.repeat(64), 'offer-stale'], [foreign.offerId, 'offer-stale']]) {
      const screen = terminal([]);
      assert.equal((await runTerminalInstall({ ...options, expectedOfferId, ui: screen.ui })).errorCode, code);
      assert.deepEqual(screen.asked, []);
      assert.deepEqual(readFileSync(path), before);
    }
    const resolve = f.peers.bundle!.resolve;
    f.peers.bundle!.resolve = async () => { throw Error('Fixture offer disappeared'); };
    const unavailable = terminal([]);
    assert.equal((await runTerminalInstall({ ...options, expectedOfferId: local.offerId, ui: unavailable.ui })).errorCode, 'offer-stale');
    assert.deepEqual(unavailable.asked, []);
    f.peers.bundle!.resolve = resolve;
    const owner = ControllerStore.acquire(f.location);
    try {
      const current = owner.inspect(); assert.equal(current.kind, 'present');
      owner.commit({ ...current.snapshot, revision: current.snapshot.revision + 1,
        installation: { ...current.snapshot.installation, activeReleaseId: undefined, operationId: 'interrupted' },
        operation: { operationId: 'interrupted', phase: 'blocked' } }, current.snapshot.revision);
    } finally { owner.close(); }
    const interrupted = terminal([]);
    assert.equal((await runTerminalInstall({ ...options, expectedOfferId: local.offerId, ui: interrupted.ui })).errorCode, 'offer-stale');
    assert.deepEqual(interrupted.asked, []);
    assert.equal(dependencyReads, 0); assert.equal(cleanups, 0); assert.deepEqual(f.state.shutdowns, []);
    assert.equal(existsSync(join(f.home, 'install/operations/expected-launch')), false);
  } finally { await other.cleanup(); await f.cleanup(); }
});

test('offer changed or disappeared after terminal consent is rejected under the owner lock', async () => {
  for (const change of ['changed', 'unavailable'] as const) {
    const f = await managerFixture();
    try {
      const offer = await f.manager().checkUpgrade(); assert.ok(offer);
      const screen = terminal(['yes', 'yes', 'yes']);
      let reads = 0, prepared = 0, decisions = 0, admittedResolve = false;
      f.peers.dependencies!.inspect = async () => { reads++; return { ...available, ollamaInstallOffer: { id: 'ollama-offer', version: 'test', destination: f.home } }; };
      f.peers.dependencies!.decide = async () => { decisions++; return available; };
      const port = f.peers.bundle!, resolve = port.resolve.bind(port), prepare = port.prepare.bind(port);
      port.prepare = async (...args) => { prepared++; return prepare(...args); };
      const ask = screen.ui.ask;
      screen.ui.ask = async question => {
        const response = await ask(question);
        if (question.startsWith('Upgrade this installation')) {
          port.resolve = async delivery => {
            assert.throws(() => ControllerStore.acquire(f.location), { code: 'busy' });
            admittedResolve = true;
            if (change === 'unavailable') throw Error('Fixture offer removed');
            const received = await resolve(delivery); assert.equal(received.kind, 'bundle');
            return { ...received, descriptorSha256: 'a'.repeat(64) };
          };
        }
        return response;
      };
      const before = readFileSync(join(f.home, 'install/controller.json'));
      const outcome = await runTerminalInstall({ location: f.location, target: f.target, peers: f.peers, ui: screen.ui,
        operationId: 'stale-launch', expectedOfferId: offer.offerId });
      assert.equal(outcome.errorCode, 'offer-stale', screen.output.join(''));
      assert.equal(admittedResolve, true);
      assert.equal(reads, 1, 'only the terminal read dependencies before the offer changed');
      assert.equal(prepared, 0); assert.equal(decisions, 0); assert.deepEqual(f.state.shutdowns, []);
      assert.deepEqual(readFileSync(join(f.home, 'install/controller.json')), before);
      assert.equal(existsSync(join(f.home, 'install/operations/stale-launch')), false);
    } finally { await f.cleanup(); }
  }
});

test('manual and matching expected upgrades keep terminal consent and the same TUI handoff', async () => {
  for (const exact of [false, true]) {
    const f = await managerFixture();
    try {
      const offer = await f.manager().checkUpgrade(); assert.ok(offer);
      const screen = terminal(['yes', 'yes']);
      const steps: string[] = [];
      const result = await runTerminalInstall({
        location: f.location, target: f.target, peers: f.peers, ui: screen.ui, operationId: 'approved-launch',
        ...(exact ? { expectedOfferId: offer.offerId } : {}),
        select: async (_location, _target, _peers, event) => {
          assert.equal(event.operationId, 'approved-launch');
          assert.equal(event.state.candidateId, 'next');
          const lease = ControllerStore.acquire(f.location);
          try {
            const current = lease.inspect(); assert.equal(current.kind, 'present'); assert.equal(current.snapshot.operation, undefined);
          } finally { lease.close(); }
          steps.push('selected');
          return { node: 'fixture', entry: 'fixture-tui', managerEntry: 'fixture-manager', releaseId: 'next', location: f.location };
        },
        publish: () => { steps.push('launcher'); return ''; },
        launch: async selection => {
          assert.equal(screen.closed(), true);
          assert.equal(selection.entry, 'fixture-tui'); steps.push('tui');
          return { code: 0, signal: null };
        },
      });
      assert.equal(result.kind, 'completed', screen.output.join(''));
      assert.match(screen.asked[0]!, /Upgrade old to next/);
      assert.match(screen.asked[1]!, /Upgrade this installation/);
      assert.deepEqual(steps, ['selected', 'launcher', 'tui']);
      assert.equal(f.state.shutdowns.length, 1);
    } finally { await f.cleanup(); }
  }
});

test('canonical POSIX asset rejects invalid flag mixes and hands one exact offer through the native terminal', async () => {
  const f = await managerFixture();
  try {
    const result = join(f.home, 'bootstrap-result.json');
    const source = `import {writeFileSync} from 'node:fs'; writeFileSync(${JSON.stringify(result)}, JSON.stringify({
      args: process.argv.slice(2), tty: [process.stdin, process.stdout, process.stderr].map(value => Boolean(value.isTTY)),
    }));`;
    const bootstrapBytes = Buffer.from(source);
    const native = readFileSync(new URL('../../../out/installer/native/control.node', import.meta.url));
    const descriptor = { target: f.target, bootstrap: { url: 'https://fixture.invalid/bootstrap', sha256: digest(bootstrapBytes) },
      native: { url: 'https://fixture.invalid/native', sha256: digest(native) } };
    const buildOptions = (entry: 'discovery-entry' | 'terminal-entry') => ({
      entryPoints: [fileURLToPath(new URL(`../../../out/installer/${entry}.js`, import.meta.url))],
      bundle: true, platform: 'node' as const, format: 'esm' as const, target: 'node22', metafile: true,
      define: { __INSRC_INSTALLER_TARGET__: JSON.stringify(f.target) },
      banner: { js: 'import {createRequire as __insrcCreateRequire} from "node:module"; const require=__insrcCreateRequire(import.meta.url);' },
    });
    const inspection = buildSync({ ...buildOptions('discovery-entry'), write: false });
    assertManagerBoundary(inspection.metafile);
    const script = join(f.home, 'qualified-install.sh');
    writeFileSync(script, renderInstallerBootstrap('posix', { [`${f.target.os}-${f.target.arch}`]: descriptor }, inspection.outputFiles[0]!.text), { mode: 0o700 });
    const accepted = 'a'.repeat(64), fresh = join(f.home, 'fresh-exact');
    const base = ['--home', fresh, '--installation-id', 'fixture'];
    const run = async (command: string, args: string[]) => {
      const child = f.capture!.trackChild(spawnFixture(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }));
      let output = '';
      for (const stream of [child.stdout!, child.stderr!]) stream.on('data', chunk => { output += String(chunk); });
      const [code, signal] = await once(child, 'close');
      return { code, signal, output };
    };
    for (const flags of [['--expected-offer-id', 'invalid'], ['--expected-offer-id', accepted, '--expected-offer-id', accepted],
      ['--inspect', '--expected-offer-id', accepted], ['--operation-id', ''], ['--operation-id', 'bad ID']]) {
      const rejected = await run('/bin/sh', [script, ...base, ...flags]);
      assert.equal(rejected.code, 1);
      assert.match(rejected.output, /schema-invalid/);
    }
    const read = await run('/bin/sh', [script, ...base, '--inspect']);
    assert.equal(read.code, 0, read.output);
    assert.deepEqual(JSON.parse(read.output), { schemaVersion: 1, installationId: 'fixture', target: f.target, status: 'missing' });
    const malformedIdentity = await run('/bin/sh', [script, '--home', fresh, '--installation-id', 'invalid id']);
    assert.equal(malformedIdentity.code, 1);
    assert.match(malformedIdentity.output, /schema-invalid/);
    const missing = await run('/bin/sh', [script, ...base, '--expected-offer-id', accepted]);
    assert.equal(missing.code, 1);
    assert.match(missing.output, /offer-stale/);
    assert.equal(existsSync(fresh), false);
    assert.equal(existsSync(result), false);

    const runtime = await installedControlFixture(f.location, f.target, f.old, f.capture);
    const control = join(f.home, 'install', 'bootstrap', `${descriptor.bootstrap.sha256}-${descriptor.native.sha256}`);
    mkdirSync(join(control, 'native'), { recursive: true, mode: 0o700 });
    writeFileSync(join(control, 'bootstrap.mjs'), bootstrapBytes, { mode: 0o600 });
    copyFileSync(join(f.old.directory, 'native/control.node'), join(control, 'native/control.node'));
    const args = [script, '--home', f.home, '--installation-id', 'fixture', '--operation-id', 'terminal-exact', '--expected-offer-id', accepted];
    const quote = (arg: string) => "'" + arg.replaceAll("'", "'\\''") + "'";
    const inTerminal = (argv: string[]) => run('/usr/bin/script', process.platform === 'darwin'
      ? ['-q', '/dev/null', ...argv] : ['-q', '-e', '-c', argv.map(quote).join(' '), '/dev/null']);
    const launched = await inTerminal(['/bin/sh', ...args]);
    assert.equal(launched.code, 0, launched.output);
    assert.deepEqual(JSON.parse(readFileSync(result, 'utf8')), { args: args.slice(1), tty: [true, true, true] });
    const terminalEntry = join(f.home, 'terminal-entry.mjs');
    assertManagerBoundary(buildSync({ ...buildOptions('terminal-entry'), outfile: terminalEntry }).metafile);
    const before = readFileSync(join(f.home, 'install/controller.json'));
    for (const flags of [['--expected-offer-id', 'invalid'], ['--expected-offer-id', accepted, '--expected-offer-id', accepted],
      ['--launch-tui', '--expected-offer-id', accepted]]) {
      const rejected = await inTerminal([runtime.node, terminalEntry, '--home', f.home, '--installation-id', 'fixture', ...flags]);
      assert.match(rejected.output, /schema-invalid/);
      assert.doesNotMatch(rejected.output, /Delivery mode|Install and start Ollama|Upgrade this installation/);
      assert.deepEqual(readFileSync(join(f.home, 'install/controller.json')), before);
    }
    assert.equal(readdirSync(join(f.home, 'install')).some(name => name.startsWith('bootstrap-stage.')), false);
  } finally { await f.cleanup(); }
});
