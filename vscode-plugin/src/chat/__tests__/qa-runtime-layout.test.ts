import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, symlink, unlink, chmod, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { discoverQaRuntimeLayout } from '../qa-runtime-layout.js';
import { qaRuntimeClosureHash } from '../qa-runtime-preparation.js';
import { qaNativeTemp } from './qa-native-temp.js';

test('Python distribution closure measures known external files and refuses arbitrary escapes', async () => {
  const root = qaNativeTemp('python-layout-'), previousPath = process.env['PATH'];
  const prefix = join(root, 'dist/usr'), bin = join(prefix, 'bin'), stdlib = join(prefix, 'lib/python3.14');
  const multiarch = process.arch === 'arm64' ? 'aarch64-linux-gnu' : 'x86_64-linux-gnu';
  const config = join(stdlib, 'config-3.14-' + multiarch), libraryDir = join(prefix, 'lib', multiarch);
  const siteDir = join(root, 'dist/etc/python3.14'), venv = join(root, 'venv'), vbin = join(venv, 'bin');
  for (const path of [bin, config, libraryDir, siteDir, vbin]) await mkdir(path, { recursive: true, mode: 0o700 });
  const python = join(bin, 'python3.14'), site = join(siteDir, 'sitecustomize.py'), library = join(libraryDir, 'libpython3.14.so.1.0');
  const siteLink = join(stdlib, 'sitecustomize.py'), libraryLink = join(config, 'libpython3.14.so');
  await writeFile(python, Buffer.from('\x7fELFfixture interpreter'), { mode: 0o700 });
  await writeFile(site, '# measured customization', { mode: 0o600 });
  await writeFile(library, Buffer.from('\x7fELFfixture library'), { mode: 0o600 });
  await symlink(python, join(vbin, 'python3'));
  await writeFile(join(vbin, 'vibe'), '#!' + join(vbin, 'python3') + '\n# fixture only', { mode: 0o700 });
  await writeFile(join(venv, 'pyvenv.cfg'), 'home = ' + bin + '\nversion_info = 3.14.3\ninclude-system-site-packages = false\n', { mode: 0o600 });
  await symlink(site, siteLink); await symlink(library, libraryLink);
  process.env['PATH'] = vbin;
  try {
    const layout = await discoverQaRuntimeLayout('vibe'), domains = Object.values(layout.artifacts);
    assert.equal(layout.artifacts['python-sitecustomize']?.path, site);
    assert.equal(layout.artifacts['python-shared-library']?.path, library);
    for (const artifact of domains) await qaRuntimeClosureHash(artifact.path, artifact.kind, domains);
    const before = await qaRuntimeClosureHash(stdlib, 'tree', domains);
    await writeFile(site, '# changed customization');
    assert.notEqual(await qaRuntimeClosureHash(stdlib, 'tree', domains), before);
    const outside = join(root, 'outside.py'); await writeFile(outside, '# outside', { mode: 0o600 });
    await unlink(siteLink); await symlink(outside, siteLink);
    await assert.rejects(discoverQaRuntimeLayout('vibe'), /Unsupported Python site customization/);
    await unlink(siteLink); await symlink(site, siteLink);
    await unlink(libraryLink); await symlink(outside, libraryLink);
    await assert.rejects(discoverQaRuntimeLayout('vibe'), /Unsupported Python shared library/);
    await unlink(libraryLink); await symlink(library, libraryLink);
    await symlink(outside, join(stdlib, 'unexpected-link'));
    await assert.rejects(qaRuntimeClosureHash(stdlib, 'tree', domains), /Unsafe runtime artifact/);
    await unlink(join(stdlib, 'unexpected-link'));
    await chmod(site, 0o664);
    await assert.rejects(qaRuntimeClosureHash(stdlib, 'tree', domains), /Unsafe runtime artifact/);
    await chmod(site, 0o600); await unlink(site);
    await assert.rejects(discoverQaRuntimeLayout('vibe'), /ENOENT/);
  } finally {
    if (previousPath === undefined) delete process.env['PATH']; else process.env['PATH'] = previousPath;
    await rm(root, { recursive: true, force: true });
  }
});
