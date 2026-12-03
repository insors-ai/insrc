/** S004/t10: owned, offline-reproducible published-package source correction. */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRun } from '../../scripts/test-harness/context.mjs';
import { withRun } from '../../scripts/test-harness/process.mjs';
import { npmEntrypoint, withWriter } from '../../scripts/test-harness/build.mjs';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const VENDOR = 'vscode-plugin/vendor/milkdown-components/7.23.0';
export const ARCHIVE = 'milkdown-components-7.23.0-insrc.1.tgz';
const UPSTREAM_URL = 'https://registry.npmjs.org/@milkdown/components/-/components-7.23.0.tgz';
const INTEGRITY = 'sha512-KoGEk2MCrusUeVOQ5ag7O64GmT8aidvskKAkKT2szQA0VtxIgTJ60ughcuAkHibv9yd1FCiba1QBkck0rrlo4Q==';
const SOURCE = 'src/code-block/view/node-view.ts';
const ESM = 'lib/code-block/index.js';
const MAP = 'lib/code-block/index.js.map';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const integrity = bytes => 'sha512-' + createHash('sha512').update(bytes).digest('base64');
const json = value => JSON.stringify(value, null, 2) + '\n';

function regular(path) {
  if (!lstatSync(path).isFile() || realpathSync(path) !== resolve(path)) throw Error('Expected independent regular file: ' + path);
  return readFileSync(path);
}
function files(root, prefix = '') {
  const result = {};
  for (const name of readdirSync(join(root, prefix)).sort()) {
    const relative = prefix ? prefix + '/' + name : name;
    const path = join(root, relative), stat = lstatSync(path);
    if (stat.isDirectory() && !stat.isSymbolicLink()) Object.assign(result, files(root, relative));
    else if (stat.isFile() && !stat.isSymbolicLink()) result[relative] = { sha256: sha(regular(path)), bytes: stat.size, mode: stat.mode & 0o777 };
    else throw Error('Nonregular artifact payload: ' + relative);
  }
  return result;
}
function publish(path, bytes) {
  if (existsSync(path)) {
    if (!regular(path).equals(Buffer.from(bytes))) throw Error('Refusing changed immutable artifact: ' + path);
    return;
  }
  const temporary = path + '.new';
  writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o644 });
  renameSync(temporary, path);
}
async function command(run, scope, binary, args, cwd = run.workspace) {
  const result = await scope.start(binary, args, { cwd, budgetMs: run.budgets.buildMs });
  if (result.code !== 0 || result.timedOut || result.interrupted || result.launchError) throw Error('Owned artifact command failed: ' + JSON.stringify(result));
  return readFileSync(result.log, 'utf8');
}
async function extract(run, scope, archive, destination) {
  const names = (await command(run, scope, '/usr/bin/tar', ['-tzf', archive])).trim().split('\n');
  const seen = new Set();
  for (const raw of names) {
    const name = raw.replace(/\/$/, '');
    if (!name.startsWith('package/') || /[\\\u0000-\u0020\u007f]/u.test(name) ||
      name.split('/').some(part => !part || part === '.' || part === '..')) throw Error('Unsafe package archive entry');
    const folded = name.normalize('NFD').toLowerCase();
    if (seen.has(folded)) throw Error('Duplicate package archive entry');
    seen.add(folded);
  }
  const listing = await command(run, scope, '/usr/bin/tar', ['-tvzf', archive]);
  if (listing.trim().split('\n').some(line => !['-', 'd'].includes(line[0]))) throw Error('Package links/special files are not permitted');
  mkdirSync(destination, { mode: 0o700 });
  await command(run, scope, '/usr/bin/tar', ['-xzf', archive, '-C', destination, '--no-same-owner', '--no-same-permissions']);
  const root = join(destination, 'package');
  files(root); // Independent post-extraction no-link/no-special-file check.
  return root;
}

export async function prepareArtifact(run, scope, { fetchUpstream = false } = {}) {
  run.assertOwner();
  const vendor = join(run.root, VENDOR);
  mkdirSync(vendor, { recursive: true });
  if (realpathSync(vendor) !== vendor) throw Error('Artifact input directory must not be symlinked');
  const upstream = join(vendor, 'components-7.23.0.tgz');
  if (fetchUpstream) {
    const response = await fetch(UPSTREAM_URL, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw Error('Upstream download failed: ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (integrity(bytes) !== INTEGRITY) throw Error('Upstream registry integrity mismatch');
    publish(upstream, bytes);
    return { upstream: UPSTREAM_URL, integrity: INTEGRITY, sha256: sha(bytes), runId: run.runId };
  }
  const input = regular(upstream);
  if (integrity(input) !== INTEGRITY) throw Error('Upstream archive integrity mismatch');
  const patch = join(vendor, 'selection-direction.patch'), patchBytes = regular(patch);
  const snapshot = join(run.workspace, 'authenticated-components.tgz');
  writeFileSync(snapshot, input, { flag: 'wx', mode: 0o400 });
  const npm = npmEntrypoint(run.environment());
  const toolchain = { node: process.version, nodeSha256: sha(regular(run.runtime.executable)),
    npm: (await command(run, scope, run.runtime.executable, [npm, '--version'])).trim(), npmSha256: sha(regular(npm)),
    tar: (await command(run, scope, '/usr/bin/tar', ['--version'])).split('\n')[0], tarSha256: sha(regular('/usr/bin/tar')),
    patch: (await command(run, scope, '/usr/bin/patch', ['--version'])).split('\n')[0], patchSha256: sha(regular('/usr/bin/patch')) };
  const outputs = [];
  let originalFiles, patchedFiles;
  for (const index of [0, 1]) {
    const stage = join(run.workspace, 'pack-' + index);
    const root = await extract(run, scope, snapshot, stage);
    const before = files(root);
    const metadata = JSON.parse(regular(join(root, 'package.json')));
    if (metadata.name !== '@milkdown/components' || metadata.version !== '7.23.0' || metadata.license !== 'MIT') throw Error('Unexpected upstream package identity');
    for (const dry of [true, false]) {
      const text = await command(run, scope, '/usr/bin/patch', ['--batch', '--forward', '--fuzz=0', '-p1', '--input', patch, ...(dry ? ['--dry-run'] : [])], root);
      if (/offset|fuzz|reversed|previously applied/i.test(text)) throw Error('Patch did not match exact original positions');
    }
    regular(join(root, MAP));
    unlinkSync(join(root, MAP));
    const pkg = join(root, 'package.json'), text = regular(pkg).toString('utf8');
    if (text.split('"version": "7.23.0"').length !== 2) throw Error('Package version match is ambiguous');
    writeFileSync(pkg, text.replace('"version": "7.23.0"', '"version": "7.23.0-insrc.1"'));
    const after = files(root);
    const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(path => before[path]?.sha256 !== after[path]?.sha256).sort();
    const allowed = [SOURCE, ESM, MAP, 'package.json'].sort();
    if (json(changed) !== json(allowed) || after[MAP]) throw Error('Unexpected or incomplete artifact file delta');
    const comparison = { ...JSON.parse(regular(pkg)), version: '7.23.0' };
    if (json(comparison) !== json(metadata)) throw Error('Non-version package metadata changed');
    for (const path of [SOURCE, ESM]) {
      const body = regular(join(root, path)).toString('utf8');
      if (!body.includes('offset + main.anchor') || !body.includes('offset + main.head') ||
        !body.includes('pmSel.anchor !== selFrom || pmSel.head !== selTo')) throw Error('Directional bridge delta missing');
    }
    if (regular(join(root, ESM)).includes(Buffer.from('sourceMappingURL=index.js.map'))) throw Error('Stale source-map directive');
    if (originalFiles && (json(before) !== json(originalFiles) || json(after) !== json(patchedFiles))) throw Error('Independent package payloads differ');
    originalFiles = before; patchedFiles = after;
    const packed = JSON.parse(await command(run, scope, run.runtime.executable, [npm, 'pack', '--ignore-scripts', '--json', '--silent', '--pack-destination', stage], root));
    if (packed.length !== 1 || packed[0].filename !== ARCHIVE) throw Error('Unexpected npm pack result');
    const archive = join(stage, ARCHIVE), bytes = regular(archive);
    const unpacked = await extract(run, scope, archive, join(run.workspace, 'verify-' + index));
    if (json(files(unpacked)) !== json(after)) throw Error('Packed contents differ from reviewed prepared payload');
    outputs.push(bytes);
  }
  if (!outputs[0].equals(outputs[1])) throw Error('Independent npm packs are not byte-identical');
  const bytes = outputs[0];
  const manifest = { schemaVersion: 1, name: '@milkdown/components', version: '7.23.0-insrc.1',
    original: { url: UPSTREAM_URL, integrity: INTEGRITY, sha256: sha(input), files: originalFiles },
    patch: { file: 'selection-direction.patch', sha256: sha(patchBytes) },
    builder: { file: 'vscode-plugin/scripts/build-milkdown-components-artifact.mjs', sha256: sha(regular(fileURLToPath(import.meta.url))) },
    toolchain, output: { file: ARCHIVE, bytes: bytes.length, sha256: sha(bytes), integrity: integrity(bytes), files: patchedFiles },
    reproduction: { independentPacks: 2, byteIdentical: true, command: 'npm pack --ignore-scripts --json --silent' } };
  publish(join(vendor, ARCHIVE), bytes);
  // The manifest is the final publication marker; consumers require both hashes.
  publish(join(vendor, 'provenance.json'), json(manifest));
  return { runId: run.runId, artifactSha256: sha(bytes), provenanceSha256: sha(Buffer.from(json(manifest))) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(arg => arg !== '--fetch-upstream')) throw Error('Usage: build-milkdown-components-artifact.mjs [--fetch-upstream]');
  const run = createRun(ROOT, { mode: 'build' });
  const result = await withRun(run, scope => withWriter(run, scope, () => prepareArtifact(run, scope, { fetchUpstream: args.includes('--fetch-upstream') })));
  process.stdout.write(json(result));
}
