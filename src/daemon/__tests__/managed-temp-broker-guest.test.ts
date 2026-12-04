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
import type { TestContext } from 'node:test';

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
const guestOptions = {
  skip: !supported ? 'requires the qualified Linux kernel and architecture'
    : kernel === undefined ? 'set INSRC_MANAGED_TEMP_GUEST_KERNEL for ext4 guest qualification' : false,
  timeout: 55_000,
};

async function runGuest(t: TestContext, initScript: string, binding = false, batches = false) {
  assert.ok(kernel);
  await mkdir(projectTemp, { recursive: true, mode: 0o700 });
  const dir = await mkdtemp(join(projectTemp, 'broker-guest-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const root = join(dir, 'root');
  for (const name of ['bin', 'dev', 'proc']) await mkdir(join(root, name), { recursive: true });
  const init = join(root, 'init');
  await copyFile(fileURLToPath(new URL('./fixtures/' + initScript, import.meta.url)), init);
  await chmod(init, 0o755);
  await copyFile('/usr/bin/busybox', join(root, 'bin', 'busybox'));
  const helper = binding ? 'out/bin/insrc-managed-temp-removal' : 'bin/insrc-removal';
  if (binding) await mkdir(join(root, 'out/bin'), { recursive: true });
  await execute(process.env['CC'] ?? 'cc', [
    '-static', '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
    ...(binding ? [] : ['-DINSRC_MANAGED_TEMP_GUARD_FIXTURE=1']),
    join(repo, 'src/native/managed-temp-removal/main.c'), '-o', join(root, helper),
  ]);

  if (binding) {
    // Include only the local test runtime and its dynamic libraries. The guest cannot access the host tree.
    const node = join(root, 'bin/node');
    await copyFile(process.execPath, node);
    await chmod(node, 0o755);
    const { stdout: loaded } = await execute('ldd', [process.execPath]);
    for (const library of loaded.matchAll(/(?:=>\s+|^\s*)(\/\S+)\s+\(/gm)) {
      const source = library[1];
      assert.ok(source);
      await mkdir(join(root, source, '..'), { recursive: true });
      await copyFile(source, join(root, source));
    }
    await execute(join(repo, 'node_modules/.bin/esbuild'), [
      fileURLToPath(new URL('./fixtures/managed-temp-ext4-guest.ts', import.meta.url)), '--bundle',
      '--platform=node', '--format=esm', '--target=node22', `--outfile=${join(root, 'work/entry.mjs')}`,
    ]);
  }
  const archive = join(dir, 'root.cpio.gz');
  await execute('bash', ['-o', 'pipefail', '-ec', [
    'find . -print0 > "$1"',
    'cpio --null -o -H newc --quiet < "$1" | gzip -1 > "$2"',
  ].join('\n'), 'initramfs', join(dir, 'files'), archive], { cwd: root });
  const devices: string[] = [];
  const volumes = binding ? ['07ad1a26-73e5-4fb0-aab2-a29e8a188ca9', '07ad1a26-73e5-4fb0-aab2-a29e8a188caa'] : [null];
  for (const [index, uuid] of volumes.entries()) {
    const disk = join(dir, `scope-${index}.ext4`);
    const name = `scope-${index}`;
    await writeFile(disk, '', { flag: 'wx', mode: 0o600 });
    await truncate(disk, 32 * 1024 * 1024);
    await execute('mke2fs', ['-q', '-t', 'ext4', '-F', ...(uuid === null ? [] : ['-U', uuid]), disk]);
    devices.push('-blockdev', JSON.stringify({ driver: 'raw', 'node-name': name, file: { driver: 'file', filename: disk } }),
      '-device', `virtio-blk-pci,drive=${name}`);
  }

  const { stdout, stderr } = await execute('qemu-system-x86_64', [
    '-accel', 'tcg', '-nodefaults', '-nographic', '-serial', 'stdio', '-monitor', 'none', '-nic', 'none',
    '-no-reboot', '-m', binding ? '1024' : '256', '-kernel', kernel, '-initrd', archive,
    '-append', 'quiet console=ttyS0 panic=-1 rootfstype=ramfs' + (binding ? ' sysctl.user.max_user_namespaces=0' : '')
      + (batches ? ' insrc_batches=1' : ''),
    ...devices,
  ], { timeout: 40_000, maxBuffer: 256 * 1024, killSignal: 'SIGKILL' });
  assert.doesNotMatch(stdout, /FAIL:|Kernel panic/, stdout + stderr);
  assert.ok(stdout.split(/\r?\n/).some(line => line.endsWith(`Guest kernel: ${release()}`)), stdout + stderr);
  const results = stdout.match(/PASS: [^\r\n]+/g);
  assert.ok(results, stdout + stderr);
  for (const result of results) t.diagnostic(result);
  return results;
}

test('the ext4 broker protects held handles and recovers guarded removal after broker death', guestOptions, async t => {
  const results = await runGuest(t, 'managed-temp-broker-guest.sh');
  assert.deepEqual(results, [
    'PASS: unexpected writable alias refused before mutation',
    'PASS: active writer defers cleanup and leaves the payload in place',
    'PASS: held directory handle and new writes cannot substitute payload while actor runs',
    'PASS: broker death drained the actor, kept writers sealed, and preserved recoverable data',
    'PASS: recovery under a fresh seal removed exactly the claimed tree',
    'PASS: substituted mount is refused before the claimed tree is renamed',
  ]);
});

test('the authority reopens the bound ext4 volume and refuses substituted volumes and aliases', guestOptions, async t => {
  const results = await runGuest(t, 'managed-temp-ext4-guest.sh', true);
  assert.deepEqual(results, [
    'PASS: ext4 admission is explicit and policy uses its own filesystem pressure',
    'PASS: appliance writer cannot create another mount namespace or access the backing device',
    'PASS: deployed broker defers a busy claim and recovers under a kernel-sealed writer mount',
    'PASS: deployed actor refuses a foreign mount on its private view',
    'PASS: missing volume preserves the recorded claim',
    'PASS: verified ext4 binding, leases, and claims survive remount and authority restart',
    'PASS: extra writable alias is refused',
    'PASS: a substituted ext4 volume cannot settle the original claim',
    'PASS: ext4 discovery seeks past 4096 names across restart and rejects a changed generation',
  ]);
});

test('the ext4 sweep resumes large registered cleanup under one claim across broker restart', guestOptions, async t => {
  const results = await runGuest(t, 'managed-temp-ext4-guest.sh', true, true);
  assert.deepEqual(results, [
    'PASS: a busy writer defers the large registered claim before quarantine',
    'PASS: one verified batch preserves the claim and excludes pins and writers',
    'PASS: a substitute volume cannot resume or settle a pending batch',
    'PASS: the original claim survives broker restart and settles after bounded batches',
    'PASS: the pressure sweep preserves unregistered payloads during registered cleanup',
    'PASS: durable ext4 settlement authorizes retirement of its batch recovery records',
    'PASS: ambiguous intent preserves the quarantined tree, claim, and writer seal',
  ]);
});
