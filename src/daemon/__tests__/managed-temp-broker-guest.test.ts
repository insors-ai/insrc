import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, realpathSync } from 'node:fs';
import { chmod, copyFile, mkdir, mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { release, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const repo = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const project = createHash('sha256').update(repo).digest('hex');
const projectTemp = join(tmpdir(), '.insrc', 'temp', project);

function readable(path: string): boolean {
  try {
    accessSync(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

const configuredKernel = process.env['INSRC_MANAGED_TEMP_GUEST_KERNEL'];
const cachedKernel = join(projectTemp, `vmlinuz-${release()}`);
const kernel = configuredKernel ?? (readable(cachedKernel) ? cachedKernel : undefined);
const supported = process.platform === 'linux' && process.arch === 'x64' && release() === '7.0.0-44-generic';

test('the ext4 broker protects held handles and recovers guarded removal after broker death', {
  skip: !supported ? 'requires the qualified Linux kernel and architecture'
    : kernel === undefined ? 'set INSRC_MANAGED_TEMP_GUEST_KERNEL for ext4 guest qualification' : false,
  timeout: 55_000,
}, async t => {
  assert.ok(kernel);
  await mkdir(projectTemp, { recursive: true, mode: 0o700 });
  const dir = await mkdtemp(join(projectTemp, 'broker-guest-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const root = join(dir, 'root');
  for (const name of ['bin', 'dev', 'proc']) await mkdir(join(root, name), { recursive: true });
  const init = join(root, 'init');
  await copyFile(fileURLToPath(new URL('./fixtures/managed-temp-broker-guest.sh', import.meta.url)), init);
  await chmod(init, 0o755);
  await copyFile('/usr/bin/busybox', join(root, 'bin', 'busybox'));
  await execute(process.env['CC'] ?? 'cc', [
    '-static', '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
    '-DINSRC_MANAGED_TEMP_GUARD_FIXTURE=1',
    join(repo, 'src/native/managed-temp-removal/main.c'), '-o', join(root, 'bin', 'insrc-removal'),
  ]);

  const archive = join(dir, 'root.cpio');
  await execute('sh', ['-ec', [
    'find . -print0 > "$1"',
    'cpio --null -o -H newc --quiet < "$1" > "$2"',
    'gzip -1 "$2"',
  ].join('\n'), 'initramfs', join(dir, 'files'), archive], { cwd: root });
  const disk = join(dir, 'scope.ext4');
  await writeFile(disk, '', { flag: 'wx', mode: 0o600 });
  await truncate(disk, 32 * 1024 * 1024);
  await execute('mke2fs', ['-q', '-t', 'ext4', '-F', disk]);

  const { stdout, stderr } = await execute('qemu-system-x86_64', [
    '-accel', 'tcg', '-nodefaults', '-nographic', '-serial', 'stdio', '-monitor', 'none', '-nic', 'none',
    '-no-reboot', '-m', '256', '-kernel', kernel, '-initrd', archive + '.gz',
    '-append', 'quiet console=ttyS0 panic=-1',
    '-blockdev', JSON.stringify({ driver: 'raw', 'node-name': 'scope', file: { driver: 'file', filename: disk } }),
    '-device', 'virtio-blk-pci,drive=scope',
  ], { timeout: 40_000, maxBuffer: 256 * 1024, killSignal: 'SIGKILL' });
  assert.doesNotMatch(stdout, /FAIL:|Kernel panic/, stdout + stderr);
  assert.ok(stdout.split(/\r?\n/).some(line => line.endsWith(`Guest kernel: ${release()}`)), stdout + stderr);
  const results = stdout.match(/PASS: [^\r\n]+/g);
  assert.deepEqual(results, [
    'PASS: unexpected writable alias refused before mutation',
    'PASS: active writer defers cleanup and leaves the payload in place',
    'PASS: held directory handle and new writes cannot substitute payload while actor runs',
    'PASS: broker death drained the actor, kept writers sealed, and preserved recoverable data',
    'PASS: recovery under a fresh seal removed exactly the claimed tree',
    'PASS: substituted mount is refused before the claimed tree is renamed',
  ], stdout + stderr);
  for (const result of results) t.diagnostic(result);
});
