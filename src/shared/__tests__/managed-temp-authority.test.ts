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
  captureManagedTempBase, initializeManagedTempAuthority, openManagedTempAuthority, TempPathError,
} from '../managed-temp-authority.js';
import type { DaemonTempLocation, ProjectTempLocation } from '../managed-temp-authority.js';

const execute = promisify(execFile);

async function fixture(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'insrc-managed-temp-test-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const base = join(root, 'payload');
  const alternative = join(root, 'inherited-temp');
  const checkout = join(root, 'projects', 'nested', 'checkout');
  const state = join(root, 'authority');
  for (const path of [base, alternative, checkout]) await mkdir(path, { recursive: true, mode: 0o700 });
  return { root, base, alternative, checkout, state };
}

async function resolveInChild(state: string, checkout: string, ambientTemp: string) {
  const moduleUrl = new URL('../managed-temp-authority.js', import.meta.url).href;
  const { stdout } = await execute(process.execPath, [
    '--import', 'tsx', '--input-type=module', '--eval',
    `const { captureManagedTempBase, openManagedTempAuthority } = await import(process.argv[1]);
     const authority = await openManagedTempAuthority(process.argv[2]);
     process.stdout.write(JSON.stringify({
       ambient: captureManagedTempBase(), base: authority.payloadBase,
       project: await authority.resolve(process.argv[3]), daemon: await authority.daemonScope(),
     }));`,
    moduleUrl, state, checkout,
  ], { env: { ...process.env, TMPDIR: ambientTemp, TMP: ambientTemp, TEMP: ambientTemp } });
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
