import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import {
  captureManagedTempBase, initializeManagedTempAuthority, openManagedTempAuthority, provisionManagedTempParent, TempPathError,
} from '../managed-temp-authority.js';
import { currentManagedTempOwner, ManagedTempOwnership } from '../managed-temp-ownership.js';
import type { DaemonTempLocation, ProjectTempLocation } from '../managed-temp-authority.js';
import { body, rpc, startDaemon, startMcp } from '../../mcp/__tests__/helpers/mcp-e2e.js';

const execute = promisify(execFile);

async function fixture(t: TestContext, autoRemove = true) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'insrc-managed-temp-test-')));
  if (autoRemove) t.after(() => rm(root, { recursive: true, force: true }));
  const base = join(root, 'payload');
  const alternative = join(root, 'inherited-temp');
  const checkout = join(root, 'projects', 'nested', 'checkout');
  const state = join(root, 'authority');
  for (const path of [base, alternative, checkout]) await mkdir(path, { recursive: true, mode: 0o700 });
  return { root, base, alternative, checkout, state };
}

async function resolveInChild(state: string, checkout: string, ambientTemp: string, parentTemp?: string) {
  const moduleUrl = new URL('../managed-temp-authority.js', import.meta.url).href;
  const args = [
    '--import', 'tsx', '--input-type=module', '--eval',
    `const { captureManagedTempBase, openManagedTempAuthority } = await import(process.argv[1]);
     const authority = await openManagedTempAuthority(process.argv[2]);
     process.stdout.write(JSON.stringify({
       ambient: captureManagedTempBase(), base: authority.payloadBase,
       project: await authority.resolve(process.argv[3]), daemon: await authority.daemonScope(),
     }));`,
    moduleUrl, state, checkout,
  ];
  const inherited = parentTemp ?? ambientTemp;
  const command = parentTemp === undefined ? args : [
    '--input-type=module', '--eval',
    `import { spawnSync } from 'node:child_process';
     const [temp, ...args] = process.argv.slice(1);
     const result = spawnSync(process.execPath, args, {
       env: { ...process.env, TMPDIR: temp, TMP: temp, TEMP: temp },
       stdio: 'inherit',
     });
     if (result.error) throw result.error;
     process.exitCode = result.status ?? 1;`,
    ambientTemp, ...args,
  ];
  const { stdout } = await execute(process.execPath, command, {
    env: { ...process.env, TMPDIR: inherited, TMP: inherited, TEMP: inherited },
  });
  return JSON.parse(stdout) as {
    ambient: string;
    base: string;
    project: ProjectTempLocation;
    daemon: DaemonTempLocation;
  };
}

test('resolves full canonical checkout paths and worktrees without creating payload', async t => {
  const f = await fixture(t);
  const alias = join(f.root, 'alias');
  const worktree = join(f.root, 'worktree', 'checkout');
  await symlink(f.checkout, alias);
  await mkdir(worktree, { recursive: true });
  const authority = await initializeManagedTempAuthority(f.base, f.state);
  const expectedKey = createHash('sha256').update(f.checkout).digest('hex');
  assert.deepEqual(await authority.resolve(alias), {
    kind: 'project',
    canonicalPath: f.checkout,
    projectKey: expectedKey,
    root: join(f.base, '.insrc', 'temp', expectedKey),
  });
  assert.notEqual((await authority.resolve(worktree)).projectKey, expectedKey);
  assert.notEqual((await authority.resolve(join(f.root, 'projects'))).projectKey, expectedKey);
  await assert.rejects(authority.resolve('relative'), TempPathError);
  await assert.rejects(authority.resolve(join(f.root, 'missing')), TempPathError);
  await assert.rejects(stat(join(f.base, '.insrc')), { code: 'ENOENT' });
});

test('independent scoped clients resolve the same canonical project root', async t => {
  const f = await fixture(t);
  const daemon = await initializeManagedTempAuthority(f.base, f.state);
  const project = await daemon.resolve(f.checkout);
  assert.deepEqual((await resolveInChild(f.state, f.checkout, f.base)).project, project);
  assert.deepEqual(await (await openManagedTempAuthority(f.state)).resolve(f.checkout), project);
});

test('explicit provisioning upgrades a shared-write parent and preserves existing files', async t => {
  const f = await fixture(t);
  const parent = join(f.base, '.insrc');
  await mkdir(parent);
  await chmod(parent, 0o775);
  const log = join(parent, 'daemon.log');
  const evidence = join(parent, 'evidence.txt');
  await writeFile(log, 'existing log', { mode: 0o644 });
  await writeFile(evidence, 'retained evidence', { mode: 0o600 });
  const authority = await initializeManagedTempAuthority(f.base, f.state);
  const scope = await authority.resolve(f.checkout);
  const ownership = new ManagedTempOwnership(authority, { leaseMs: 1000 });
  const actor = currentManagedTempOwner();
  await assert.rejects(ownership.allocate(scope, 'scratch', actor), /parent is not owner-controlled/);
  const { ino } = await stat(parent);
  await provisionManagedTempParent(authority);
  await provisionManagedTempParent(authority);
  const updated = await stat(parent);
  assert.equal(updated.ino, ino);
  assert.equal(updated.mode & 0o777, 0o755);
  assert.equal(await readFile(log, 'utf8'), 'existing log');
  assert.equal(await readFile(evidence, 'utf8'), 'retained evidence');
  assert.equal((await stat(log)).mode & 0o777, 0o644);
  assert.equal((await stat(evidence)).mode & 0o777, 0o600);
  assert.ok((await stat((await ownership.allocate(scope, 'scratch', actor)).entry.path)).isDirectory());
});

test('child temp overrides cannot initialize or change the installed managed base', async t => {
  const f = await fixture(t);
  assert.equal(captureManagedTempBase(), tmpdir());
  const authority = await initializeManagedTempAuthority(f.base, f.state);
  const child = await resolveInChild(f.state, f.checkout, f.alternative);
  assert.equal(child.ambient, f.alternative);
  assert.equal(child.base, f.base);
  assert.deepEqual(child.project, await authority.resolve(f.checkout));
  await assert.rejects(initializeManagedTempAuthority(f.alternative, f.state), /differs from the installed/);
  await assert.rejects(stat(join(f.alternative, '.insrc')), { code: 'ENOENT' });
});

test('daemon scope is stable after reopening and disjoint from checkout hashes', async t => {
  const f = await fixture(t);
  const first = await initializeManagedTempAuthority(f.base, f.state);
  const project = await first.resolve(f.checkout);
  const daemon = await first.daemonScope();
  assert.equal(daemon.kind, 'daemon');
  assert.equal(daemon.root, join(f.base, '.insrc', 'temp', daemon.scopeKey));
  assert.match(daemon.scopeKey, /^daemon-/);
  assert.notEqual(daemon.root, project.root);
  assert.deepEqual((await resolveInChild(f.state, f.checkout, f.alternative)).daemon, daemon);
  assert.deepEqual(await (await initializeManagedTempAuthority(f.base, f.state)).daemonScope(), daemon);
});

test('concurrent initializers cannot replace the chosen installation binding', async t => {
  const f = await fixture(t);
  const attempts = await Promise.allSettled([
    initializeManagedTempAuthority(f.base, f.state),
    initializeManagedTempAuthority(f.alternative, f.state),
  ]);
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
  const chosen = attempts.find(result => result.status === 'fulfilled');
  assert.ok(chosen);
  assert.equal((await openManagedTempAuthority(f.state)).payloadBase, chosen.value.payloadBase);
  assert.deepEqual(await (await openManagedTempAuthority(f.state)).daemonScope(), await chosen.value.daemonScope());
  assert.equal((await stat(f.state)).mode & 0o777, 0o700);
  assert.equal((await stat(join(f.state, 'binding.json'))).mode & 0o777, 0o600);
});

test('refuses replaced payload, moved state, non-private and malformed bindings', async t => {
  const f = await fixture(t);
  const authority = await initializeManagedTempAuthority(f.base, f.state);
  const binding = join(f.state, 'binding.json');
  const original = await readFile(binding);
  await chmod(binding, 0o644);
  await assert.rejects(openManagedTempAuthority(f.state), /private, owned file/);
  await chmod(binding, 0o600);
  await writeFile(binding, '{broken');
  await assert.rejects(initializeManagedTempAuthority(f.base, f.state), /Invalid managed temp authority record/);
  await writeFile(binding, original);
  const movedState = join(f.root, 'other-state');
  await rename(f.state, movedState);
  await assert.rejects(openManagedTempAuthority(movedState), /does not match the authority binding/);
  await rename(movedState, f.state);
  await rename(f.base, join(f.root, 'moved-payload'));
  await mkdir(f.base, { mode: 0o700 });
  await assert.rejects(authority.resolve(f.checkout), /payload filesystem does not match/);
  await assert.rejects(openManagedTempAuthority(f.state), /payload filesystem does not match/);
});

test('refuses to create authority state inside the disposable payload tree', async t => {
  const f = await fixture(t);
  const managed = join(f.base, '.insrc', 'temp');
  const state = join(managed, 'authority');
  await mkdir(managed, { recursive: true });
  await assert.rejects(initializeManagedTempAuthority(f.base, state), /outside the disposable payload tree/);
  await assert.rejects(stat(state), { code: 'ENOENT' });
});

test('daemon, MCP and local clients agree across real worktrees and daemon restart', { timeout: 140_000 }, async t => {
  const f = await fixture(t, false);
  let runningDaemon: Awaited<ReturnType<typeof startDaemon>> | undefined;
  const clients: Awaited<ReturnType<typeof startMcp>>[] = [];
  t.after(async () => {
    try {
      for (const client of clients) await client.close();
    } finally {
      try { await runningDaemon?.stop(); } finally { await rm(f.root, { recursive: true, force: true }); }
    }
  });
  const home = join(f.root, 'home');
  const worktree = join(f.root, 'separate-worktree');
  const alias = join(f.root, 'checkout-alias');
  await mkdir(home, { mode: 0o700 });
  await symlink(f.checkout, alias);
  const git = (...args: string[]) => execute('git', ['-C', f.checkout, ...args], {
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
  });
  await git('init', '--quiet');
  await git('-c', 'user.name=Insrc Test', '-c', 'user.email=insrc-test@example.invalid', 'commit', '--quiet', '--allow-empty', '-m', 'Fixture');
  await git('worktree', 'add', '--quiet', '--detach', worktree);
  const withTemp = (path: string) => ({ TMPDIR: path, TMP: path, TEMP: path, INSRC_MANAGED_TEMP_STATE: f.state });
  const daemon = await startDaemon(home, { env: withTemp(f.base) });
  runningDaemon = daemon;
  await rpc(daemon.sock, 'repo.add', { path: f.checkout });
  await rpc(daemon.sock, 'repo.add', { path: worktree });
  const mcp = await startMcp(home, f.checkout, 'claude-code', withTemp(f.alternative));
  clients.push(mcp);
  const resolveMcp = (path: string) => mcp.client.callTool({ name: 'insrc_temp_resolve', arguments: { fullProjectPath: path } });
  const denied = await resolveMcp(f.root);
  assert.equal(denied.isError, true);
  assert.match(JSON.stringify(denied), /admitted repository/);
  await assert.rejects(stat(f.state), { code: 'ENOENT' });

  const project = body(await resolveMcp(alias));
  const local = await openManagedTempAuthority(f.state);
  const sibling = await local.resolve(worktree);
  const daemonScope = await local.daemonScope();
  assert.deepEqual(project, await local.resolve(f.checkout));
  assert.deepEqual(await rpc(daemon.sock, 'temp.resolve', { fullProjectPath: alias }), project);
  assert.deepEqual(body(await resolveMcp(worktree)), sibling);
  assert.notEqual(sibling.projectKey, project['projectKey']);
  assert.equal(project['projectKey'], createHash('sha256').update(f.checkout).digest('hex'));

  const nested = join(f.alternative, 'nested-temp');
  await mkdir(nested, { mode: 0o700 });
  const restartedMcp = await startMcp(home, f.checkout, 'claude-code', withTemp(nested));
  clients.push(restartedMcp);
  await daemon.stop();
  runningDaemon = await startDaemon(home, { env: withTemp(f.alternative) });
  assert.deepEqual(body(await restartedMcp.client.callTool({
    name: 'insrc_temp_resolve', arguments: { fullProjectPath: alias },
  })), project);
  assert.deepEqual(await (await openManagedTempAuthority(f.state)).daemonScope(), daemonScope);
  const grandchild = await resolveInChild(f.state, f.checkout, nested, f.alternative);
  assert.equal(grandchild.ambient, nested);
  assert.deepEqual(grandchild.project, project);
  await assert.rejects(stat(join(f.alternative, '.insrc')), { code: 'ENOENT' });
  await assert.rejects(stat(join(f.base, '.insrc')), { code: 'ENOENT' });
});
