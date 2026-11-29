import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FileHandle } from 'node:fs/promises';
import { chmod, link, lstat, mkdir, open, readFile, rename, symlink, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { once } from 'node:events';
import { allowDevFixtureLinks } from './_dev-fixture-links.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { childLine, spawnFixture } from '../../daemon/tools/__tests__/_proc.js';

test('owned runtime cleanup restores directory write only after positive resource and child closure', { skip: process.platform === 'win32' }, async () => {
  const home = await ownedRuntimeHome(); let handle: FileHandle | undefined, close: (() => void) | undefined;
  try {
    const child = home.trackChild(spawnFixture(process.execPath,
      ['-e', "process.stdout.write('ready');setInterval(()=>{},1000)"], { stdio: ['ignore', 'pipe', 'pipe'] }));
    await once(child.stdout!, 'data');
    const directory = join(home.root, 'sealed'), file = join(directory, 'file');
    await mkdir(directory, { mode: 0o700 }); await writeFile(file, 'preserve until closed', { mode: 0o400 });
    handle = await open(file); const before = await handle.stat();
    await chmod(directory, 0o500); await chmod(home.root, 0o500);
    const closed = new Promise<void>(resolve => { close = resolve; }); home.trackResource(closed);
    const disposal = home.cleanup(); let ended = false; void disposal.then(() => { ended = true; }, () => {});
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(ended, false); assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
    assert.equal((await handle.stat()).ino, before.ino); await handle.close(); close!(); await disposal;
    await assert.rejects(lstat(home.root), { code: 'ENOENT' });
  } finally { await handle?.close(); close?.(); await home.cleanup(); }
});

test('owned runtime cleanup unlinks only declared fixture links without touching external targets', async () => {
  const home = await ownedRuntimeHome(), external = await ownedRuntimeHome().catch(async cause => { await home.cleanup(); throw cause; });
  const target = join(external.root, 'untouched'), link = join(home.root, 'known-link');
  try {
    await writeFile(target, 'external', { mode: 0o400 }); await chmod(external.root, 0o500);
    const before = await lstat(target), rootBefore = await lstat(external.root);
    await symlink(target, link); home.allowFixtureSymlink(link); await chmod(home.root, 0o500);
    await home.cleanup();
    assert.equal((await lstat(target)).mode, before.mode); assert.equal((await lstat(external.root)).mode, rootBefore.mode);
    assert.equal(await readFile(target, 'utf8'), 'external');
  } finally { try { await home.cleanup(); } finally { await external.cleanup(); } }
});

test('owned runtime capture creates a fresh child under an explicit parent without adopting siblings', async () => {
  const parent = await ownedRuntimeHome('insrc-parent-');
  let child: Awaited<ReturnType<typeof ownedRuntimeHome>> | undefined;
  try {
    const sibling = join(parent.root, 'retain'); await writeFile(sibling, 'unrelated sibling', { mode: 0o400 });
    child = await ownedRuntimeHome('fresh-', { parent: parent.root });
    assert.equal(dirname(child.root), parent.root);
    await chmod(child.root, 0o500); await child.cleanup();
    assert.equal(await readFile(sibling, 'utf8'), 'unrelated sibling');
    await assert.rejects(ownedRuntimeHome('fresh-', { parent: sibling }), { code: 'ENOTDIR' });
  } finally { try { await child?.cleanup(); } finally { await parent.cleanup(); } }
});

test('owned runtime cleanup unlinks captured fixture sockets only after original child closure', { skip: process.platform === 'win32' }, async () => {
  const home = await ownedRuntimeHome('insrc-socket-'), path = join(home.root, 'fixture.sock');
  const child = home.trackChild(spawnFixture(process.execPath, ['-e', `require('node:net').createServer().listen(${JSON.stringify(path)},()=>process.stdout.write('ready\\n'))`], { stdio: ['ignore', 'pipe', 'pipe'] }));
  try {
    assert.equal((await childLine(child)).trim(), 'ready');
    home.allowFixtureSocket(path, child); const original = await lstat(path);
    assert.equal(original.isSocket(), true); await chmod(home.root, 0o500);
    await home.cleanup(); assert.notEqual(child.exitCode === null && child.signalCode === null, true);
    await assert.rejects(lstat(home.root), { code: 'ENOENT' });
  } finally { await home.cleanup(); }
});

test('owned runtime cleanup retains unknown sockets and refuses retrospective socket adoption', { skip: process.platform === 'win32' }, async t => {
  const home = await ownedRuntimeHome('insrc-socket-'), path = join(home.root, 'fixture.sock');
  const child = home.trackChild(spawnFixture(process.execPath, ['-e', `require('node:net').createServer().listen(${JSON.stringify(path)},()=>process.stdout.write('ready\\n'))`], { stdio: ['ignore', 'pipe', 'pipe'] }));
  assert.equal((await childLine(child)).trim(), 'ready'); await chmod(home.root, 0o500);
  await assert.rejects(home.cleanup(), { code: 'fixture-cleanup-uncertain' });
  assert.equal((await lstat(path)).isSocket(), true); assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
  assert.throws(() => home.allowFixtureSocket(path, child), { code: 'fixture-cleanup-uncertain' });
  t.diagnostic(`Retained unknown socket fixture: ${home.root}`);
});

test('owned runtime cleanup retains a root with an undeclared symlink before chmod', async t => {
  const home = await ownedRuntimeHome();
  await symlink('/must-not-open-or-chmod', join(home.root, 'unknown')); await chmod(home.root, 0o500);
  await assert.rejects(home.cleanup(), { code: 'fixture-cleanup-uncertain' });
  if (process.platform !== 'win32') assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
  assert.equal((await lstat(join(home.root, 'unknown'))).isSymbolicLink(), true);
  t.diagnostic(`Retained uncertainty fixture: ${home.root}`);
});

test('owned runtime cleanup refuses replacement roots and never adopts a caller path', async t => {
  await assert.rejects(ownedRuntimeHome('../foreign-'), { code: 'fixture-cleanup-uncertain' });
  const home = await ownedRuntimeHome(), original = home.root + '-retained-original';
  await rename(home.root, original); await mkdir(home.root, { mode: 0o700 });
  await writeFile(join(home.root, 'foreign'), 'retain');
  await assert.rejects(home.cleanup(), { code: 'fixture-cleanup-uncertain' });
  assert.equal(await readFile(join(home.root, 'foreign'), 'utf8'), 'retain');
  assert.equal((await lstat(original)).isDirectory(), true);
  t.diagnostic(`Retained replaced roots: ${home.root}; ${original}`);
});

test('owned runtime cleanup retains failed resource closure and explicit uncertainty', async t => {
  for (const mode of ['failed-resource', 'explicit-retain']) {
    const home = await ownedRuntimeHome(); await writeFile(join(home.root, 'proof'), mode); await chmod(home.root, 0o500);
    if (mode === 'failed-resource') home.trackResource(Promise.reject(Error('close failed')));
    else home.retain(false); // Falsy reasons must still retain the root.
    await assert.rejects(home.cleanup(), { code: 'fixture-cleanup-uncertain' });
    assert.equal(await readFile(join(home.root, 'proof'), 'utf8'), mode);
    if (process.platform !== 'win32') assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
    t.diagnostic(`Retained ${mode} fixture: ${home.root}`);
  }
});

test('owned runtime cleanup is awaited for a partially allocated protected fixture', async () => {
  const home = await ownedRuntimeHome();
  await assert.rejects((async () => {
    try { await mkdir(join(home.root, 'partial'), { mode: 0o500 }); await chmod(home.root, 0o500); throw Error('allocation failed'); }
    finally { await home.cleanup(); }
  })(), /allocation failed/);
  await assert.rejects(lstat(home.root), { code: 'ENOENT' });
});

test('owned runtime cleanup retains unconfirmed resources after its bounded wait', async t => {
  const home = await ownedRuntimeHome(); home.trackResource(new Promise(() => {})); await chmod(home.root, 0o500);
  await assert.rejects(home.cleanup(), error => {
    assert.equal((error as { code: string }).code, 'fixture-cleanup-uncertain');
    assert.match(String((error as Error).cause), /resource closure is unconfirmed/); return true;
  });
  if (process.platform !== 'win32') assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
  t.diagnostic(`Retained unconfirmed fixture: ${home.root}`);
});

test('owned runtime cleanup bounds traversal before changing protected directory modes', async t => {
  const home = await ownedRuntimeHome(); let current = home.root;
  for (let depth = 0; depth < 65; depth++) { current = join(current, 'd'); await mkdir(current, { mode: 0o700 }); }
  await chmod(home.root, 0o500);
  await assert.rejects(home.cleanup(), error => {
    assert.equal((error as { code: string }).code, 'fixture-cleanup-uncertain');
    assert.match(String((error as Error).cause), /tree bound exceeded/); return true;
  });
  if (process.platform !== 'win32') assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
  assert.equal((await lstat(current)).isDirectory(), true);
  t.diagnostic(`Retained bounded-tree fixture: ${home.root}`);
});


test('owned runtime cleanup disposes the declared esbuild internal pair only after original actor and resource closure', { skip: process.platform === 'win32' }, async () => {
  const home = await ownedRuntimeHome('insrc-pair-');
  const first = join(home.root, 'node_modules/esbuild/bin/esbuild');
  const second = join(home.root, 'node_modules/@esbuild', `${process.platform}-${process.arch}`, 'bin/esbuild');
  let handle: FileHandle | undefined, close: (() => void) | undefined;
  try {
    await mkdir(dirname(first), { recursive: true, mode: 0o700 });
    await mkdir(dirname(second), { recursive: true, mode: 0o700 });
    await writeFile(first, 'exact private esbuild pair', { mode: 0o400 }); await link(first, second);
    await allowDevFixtureLinks(home);
    handle = await open(first); const before = await handle.stat();
    assert.equal(before.nlink, 2); assert.equal((await lstat(second)).ino, before.ino);
    const child = home.trackChild(spawnFixture(process.execPath,
      ['-e', "process.stdout.write('ready');setInterval(()=>{},1000)"], { stdio: ['ignore', 'pipe', 'pipe'] }));
    await once(child.stdout!, 'data');
    home.trackResource(new Promise<void>(resolve => { close = resolve; }));
    await chmod(home.root, 0o500); const disposal = home.cleanup();
    let ended = false; void disposal.then(() => { ended = true; }, () => {});
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(ended, false); assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
    assert.equal((await handle.stat()).mode, before.mode); assert.equal((await handle.stat()).nlink, 2);
    await handle.close(); handle = undefined; close!(); await disposal;
    assert.notEqual(child.exitCode === null && child.signalCode === null, true);
    await assert.rejects(lstat(home.root), { code: 'ENOENT' });
  } finally { try { await handle?.close(); close?.(); } finally { await home.cleanup(); } }
});

test('owned runtime hardlink declaration rejects external names and duplicate aliases', { skip: process.platform === 'win32' }, async () => {
  const home = await ownedRuntimeHome('insrc-pair-');
  const external = await ownedRuntimeHome('insrc-pair-external-').catch(async cause => { await home.cleanup(); throw cause; });
  try {
    const first = join(home.root, 'file'), outside = join(external.root, 'file');
    await writeFile(first, 'local', { mode: 0o400 }); await writeFile(outside, 'external', { mode: 0o400 });
    const before = await lstat(outside);
    assert.throws(() => home.allowFixtureHardlinkPair(first, outside), { code: 'fixture-cleanup-uncertain' });
    assert.throws(() => home.allowFixtureHardlinkPair(first, join(home.root, 'sub', '..', 'file')), { code: 'fixture-cleanup-uncertain' });
    assert.equal((await lstat(outside)).mode, before.mode); assert.equal((await lstat(outside)).nlink, 1);
    assert.equal(await readFile(outside, 'utf8'), 'external');
  } finally { try { await home.cleanup(); } finally { await external.cleanup(); } }
});

test('owned runtime cleanup retains unknown or externally expanded hardlink sets before chmod', { skip: process.platform === 'win32' }, async t => {
  for (const mode of ['undeclared', 'third-external-link']) {
    const home = await ownedRuntimeHome('insrc-pair-');
    const first = join(home.root, 'first'), second = join(home.root, 'second');
    await writeFile(first, 'retain', { mode: 0o400 }); await link(first, second);
    if (mode === 'third-external-link') {
      home.allowFixtureHardlinkPair(first, second);
      const external = await ownedRuntimeHome('insrc-pair-external-'), outside = join(external.root, 'third');
      await link(first, outside); await chmod(external.root, 0o500);
      await assert.rejects(external.cleanup(), { code: 'fixture-cleanup-uncertain' });
      assert.equal(await readFile(outside, 'utf8'), 'retain'); assert.equal((await lstat(outside)).mode & 0o777, 0o400);
      assert.equal((await lstat(external.root)).mode & 0o777, 0o500);
      t.diagnostic(`Retained external third alias: ${external.root}`);
    }
    await chmod(home.root, 0o500);
    await assert.rejects(home.cleanup(), { code: 'fixture-cleanup-uncertain' });
    assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
    assert.equal((await lstat(first)).nlink, mode === 'undeclared' ? 2 : 3);
    assert.equal((await lstat(first)).mode & 0o777, 0o400);
    t.diagnostic(`Retained ${mode} hardlink fixture: ${home.root}`);
  }
});

test('owned runtime cleanup retains missing or replaced declared pair members before chmod', { skip: process.platform === 'win32' }, async t => {
  for (const mode of ['missing', 'replaced']) {
    const home = await ownedRuntimeHome('insrc-pair-');
    const first = join(home.root, 'first'), second = join(home.root, 'second');
    await writeFile(first, 'retain original', { mode: 0o400 }); await link(first, second);
    home.allowFixtureHardlinkPair(first, second); await unlink(second);
    if (mode === 'replaced') await writeFile(second, 'retain replacement', { mode: 0o400 });
    await chmod(home.root, 0o500);
    await assert.rejects(home.cleanup(), { code: 'fixture-cleanup-uncertain' });
    assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
    assert.equal(await readFile(first, 'utf8'), 'retain original');
    if (mode === 'replaced') assert.equal(await readFile(second, 'utf8'), 'retain replacement');
    t.diagnostic(`Retained ${mode} pair member: ${home.root}`);
  }
});

test('owned runtime cleanup retains a declared internal pair when original resource closure fails', { skip: process.platform === 'win32' }, async t => {
  const home = await ownedRuntimeHome('insrc-pair-');
  const first = join(home.root, 'first'), second = join(home.root, 'second');
  await writeFile(first, 'retain', { mode: 0o400 }); await link(first, second);
  home.allowFixtureHardlinkPair(first, second); home.trackResource(Promise.reject(Error('original resource failed')));
  await chmod(home.root, 0o500);
  await assert.rejects(home.cleanup(), { code: 'fixture-cleanup-uncertain' });
  assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
  assert.equal((await lstat(first)).nlink, 2); assert.equal((await lstat(second)).mode & 0o777, 0o400);
  t.diagnostic(`Retained original-resource failure pair: ${home.root}`);
});

test('owned runtime cleanup disposes declared node-gyp output pairs only after original actor and resource closure', { skip: process.platform === 'win32' }, async t => {
  const home = await ownedRuntimeHome('insrc-gyp-');
  const outputs = [
    'node_modules/fs-ext/build/Release/fs_ext.node',
    'node_modules/@derekstride/tree-sitter-sql/build/Release/tree_sitter_sql_binding.node',
    'node_modules/tree-sitter-typescript/node_modules/tree-sitter-javascript/build/Release/tree_sitter_javascript_binding.node',
    'node_modules/tree-sitter/build/Release/tree_sitter.a',
  ].map(path => join(home.root, path));
  let handle: FileHandle | undefined, close: (() => void) | undefined;
  try {
    for (const first of outputs) {
      const second = join(dirname(first), 'obj.target', basename(first));
      await mkdir(dirname(second), { recursive: true, mode: 0o700 });
      await writeFile(first, 'private node-gyp build output', { mode: 0o400 }); await link(first, second);
    }
    await allowDevFixtureLinks(home);
    const firstOutput = outputs[0]; assert.ok(firstOutput);
    handle = await open(firstOutput); const before = await handle.stat();
    const child = home.trackChild(spawnFixture(process.execPath,
      ['-e', "process.stdout.write('ready');setInterval(()=>{},1000)"], { stdio: ['ignore', 'pipe', 'pipe'] }));
    await once(child.stdout!, 'data');
    home.trackResource(new Promise<void>(resolve => { close = resolve; }));
    await chmod(home.root, 0o500); const disposal = home.cleanup();
    let ended = false; void disposal.then(() => { ended = true; }, () => {});
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(ended, false); assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
    assert.equal((await handle.stat()).mode, before.mode); assert.equal((await handle.stat()).nlink, 2);
    for (const first of outputs) {
      assert.equal((await lstat(first)).nlink, 2);
      assert.equal((await lstat(join(dirname(first), 'obj.target', basename(first)))).ino, (await lstat(first)).ino);
    }
    await handle.close(); handle = undefined; close!(); await disposal;
    assert.notEqual(child.exitCode === null && child.signalCode === null, true);
    await assert.rejects(lstat(home.root), { code: 'ENOENT' });
  } catch (cause) { t.diagnostic(`Node-gyp fixture retained on failure: ${home.root}`); throw cause; }
  finally { try { await handle?.close(); close?.(); } finally { await home.cleanup(); } }
});

test('dev fixture node-gyp discovery retains external aliases mismatched companions and unrelated pairs before chmod', { skip: process.platform === 'win32' }, async t => {
  for (const mode of ['third-external', 'mismatched-companion', 'unrelated-shape']) {
    const home = await ownedRuntimeHome('insrc-gyp-');
    const first = join(home.root, 'node_modules/native-fixture/build', mode === 'unrelated-shape' ? 'Debug' : 'Release', 'binding.node');
    const second = join(dirname(first), 'obj.target/binding.node');
    await mkdir(dirname(second), { recursive: true, mode: 0o700 });
    await writeFile(first, 'retain original', { mode: 0o400 }); await link(first, second);
    let outside: string | undefined, external: Awaited<ReturnType<typeof ownedRuntimeHome>> | undefined;
    if (mode === 'third-external') {
      external = await ownedRuntimeHome('insrc-gyp-external-'); outside = join(external.root, 'third');
      await link(first, outside); await chmod(external.root, 0o500);
    } else if (mode === 'mismatched-companion') {
      await rename(second, join(home.root, 'original-alias'));
      await writeFile(second, 'retain replacement', { mode: 0o400 });
    }
    await chmod(home.root, 0o500);
    if (mode === 'unrelated-shape') await allowDevFixtureLinks(home);
    else await assert.rejects(allowDevFixtureLinks(home), { code: 'fixture-cleanup-uncertain' });
    await assert.rejects(home.cleanup(), { code: 'fixture-cleanup-uncertain' });
    assert.equal((await lstat(home.root)).mode & 0o777, 0o500);
    assert.equal((await lstat(first)).mode & 0o777, 0o400);
    assert.equal((await lstat(first)).nlink, mode === 'third-external' ? 3 : 2);
    assert.equal(await readFile(first, 'utf8'), 'retain original');
    if (mode === 'mismatched-companion') assert.equal(await readFile(second, 'utf8'), 'retain replacement');
    if (outside && external) {
      assert.equal((await lstat(outside)).mode & 0o777, 0o400);
      assert.equal((await lstat(external.root)).mode & 0o777, 0o500);
      await assert.rejects(external.cleanup(), { code: 'fixture-cleanup-uncertain' });
      t.diagnostic(`Retained external node-gyp alias: ${external.root}`);
    }
    t.diagnostic(`Retained ${mode} node-gyp fixture: ${home.root}`);
  }
});
