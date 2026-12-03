/** Read-only admission for the S004 pinned published-package correction. */
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const VENDOR = 'vscode-plugin/vendor/milkdown-components/7.23.0';
const MANIFEST_HASH = '0a0a9dc63d698437f31b11eb8497cdec0bf0332fefa8017ecab864732fc9f5df';
const SINGLETONS = ['@milkdown/components', 'prosemirror-state', 'prosemirror-view', '@codemirror/state', '@codemirror/view',
  'vue', '@vue/reactivity', '@vue/runtime-core', '@vue/runtime-dom', '@vue/shared'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const integrity = bytes => 'sha512-' + createHash('sha512').update(bytes).digest('base64');
function regular(path) {
  if (!lstatSync(path).isFile() || realpathSync(path) !== resolve(path)) throw Error('Dependency input must be an independent regular file: ' + path);
  return readFileSync(path);
}
function directory(path) {
  if (!lstatSync(path).isDirectory() || realpathSync(path) !== resolve(path)) throw Error('Dependency install must be an independent directory: ' + path);
}
function payload(root, prefix = '') {
  const result = {};
  for (const name of readdirSync(join(root, prefix)).sort()) {
    if (!prefix && name === 'node_modules') continue; // Audited separately as a package graph.
    const key = prefix ? prefix + '/' + name : name;
    const path = join(root, key), stat = lstatSync(path);
    if (stat.isDirectory() && !stat.isSymbolicLink()) Object.assign(result, payload(root, key));
    else { const bytes = regular(path); result[key] = { sha256: sha(bytes), bytes: bytes.length, mode: stat.mode & 0o777 }; }
  }
  return result;
}
function packageRoots(nodeModules, result = []) {
  directory(nodeModules);
  function packageAt(path) {
    directory(path);
    const metadata = JSON.parse(regular(join(path, 'package.json')));
    result.push({ name: metadata.name, version: metadata.version, path });
    if (readdirSync(path).includes('node_modules')) packageRoots(join(path, 'node_modules'), result);
  }
  for (const name of readdirSync(nodeModules).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(nodeModules, name);
    if (name.startsWith('@')) { directory(path); for (const child of readdirSync(path).sort()) packageAt(join(path, child)); }
    else packageAt(path);
  }
  return result;
}

/** No install/repair/fallback; returns receipt only after all immutable inputs agree. */
function verifyArtifact(root, control) {
  root = resolve(root);
  const vendor = join(root, VENDOR), manifestBytes = regular(join(vendor, 'provenance.json'));
  if (sha(manifestBytes) !== MANIFEST_HASH) throw Error('Pinned Milkdown provenance mismatch');
  const manifest = JSON.parse(manifestBytes);
  const archive = regular(join(vendor, manifest.output.file));
  const original = regular(join(vendor, 'components-7.23.0.tgz'));
  if (sha(archive) !== manifest.output.sha256 || integrity(archive) !== manifest.output.integrity || archive.length !== manifest.output.bytes ||
      sha(original) !== manifest.original.sha256 || integrity(original) !== manifest.original.integrity ||
      sha(regular(join(vendor, manifest.patch.file))) !== manifest.patch.sha256 ||
      sha(regular(join(root, manifest.builder.file))) !== manifest.builder.sha256 ||
      sha(regular(join(vendor, 'LICENSE'))) !== manifest.output.files.LICENSE.sha256) throw Error('Milkdown artifact input hash mismatch');
  const plugin = join(root, 'vscode-plugin'), pkg = JSON.parse(regular(join(plugin, 'package.json')));
  const lock = JSON.parse(regular(join(plugin, 'package-lock.json')));
  const version = control ? '7.23.0' : manifest.version;
  const artifact = control ? manifest.original : manifest.output;
  const spec = 'file:vendor/milkdown-components/7.23.0/' + (control ? 'components-7.23.0.tgz' : manifest.output.file);
  const locked = lock.packages?.['node_modules/@milkdown/components'];
  if (pkg.dependencies?.[manifest.name] !== spec || pkg.overrides?.[manifest.name] !== '$@milkdown/components' ||
      lock.packages?.[''].dependencies?.[manifest.name] !== spec || locked?.version !== version || locked?.resolved !== spec ||
      locked?.integrity !== artifact.integrity) throw Error('Milkdown package/override/lock identity mismatch');
  const roots = packageRoots(join(plugin, 'node_modules'));
  const identities = {};
  for (const name of SINGLETONS) {
    const matches = roots.filter(pkg => pkg.name === name);
    if (matches.length !== 1) throw Error('Expected exactly one installed runtime identity: ' + name);
    const match = matches[0], key = relative(plugin, match.path).replaceAll('\\', '/');
    if (lock.packages?.[key]?.version !== match.version) throw Error('Installed singleton differs from lock: ' + name);
    identities[name] = { version: match.version, path: key, realpath: realpathSync(match.path), packageSha256: sha(regular(join(match.path, 'package.json'))), payloadSha256: sha(JSON.stringify(payload(match.path))) };
  }
  const componentRoot = roots.find(pkg => pkg.name === manifest.name).path;
  const actual = payload(componentRoot);
  const expected = artifact.files;
  if (Object.keys(actual).join('\0') !== Object.keys(expected).join('\0') || Object.keys(expected).some(key =>
    actual[key].sha256 !== expected[key].sha256 || actual[key].bytes !== expected[key].bytes ||
    (actual[key].mode & 0o111) !== (expected[key].mode & 0o111))) throw Error('Installed Milkdown payload differs from pinned source/ESM/notices/declarations');
  // npm applies the installing user's umask (here 0664 vs archive 0644); bind bytes and executable bits,
  // retaining archive modes in provenance rather than rewriting a legitimate clean install.
  // Resolve the actual import-condition export using Node's own resolver from this plugin tree.
  const entry = root === resolve(ROOT) ? fileURLToPath(import.meta.resolve('@milkdown/components/code-block')) : join(componentRoot, 'lib/code-block/index.js');
  // A copied test root uses the same package graph validation without falsely resolving against this script's installation.
  if (root === resolve(ROOT) && realpathSync(entry) !== join(componentRoot, 'lib/code-block/index.js')) throw Error('Milkdown import resolves outside verified package');
  return { schemaVersion: 1, name: manifest.name, version, provenanceSha256: MANIFEST_HASH,
    archiveSha256: artifact.sha256, entrySha256: actual['lib/code-block/index.js'].sha256, identities };
}

export function verifyMilkdownArtifact(root = ROOT) { return verifyArtifact(root, false); }
/** Explicit test-only negative control; product bundle admission never calls this. */
export function verifyUpstreamFocusControl(root) { return verifyArtifact(root, true); }

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(verifyMilkdownArtifact(), null, 2) + '\n');
}

/** Bind actual esbuild inputs to the admitted runtime roots. Workers may tree-shake the bridge. */
export function verifyMilkdownBundle(result, receipt, { cwd = process.cwd(), requireBridge = false } = {}) {
  if (!result.metafile) throw Error('Milkdown bundle admission requires actual esbuild inputs');
  const inputs = Object.keys(result.metafile.inputs).map(path => resolve(cwd, path));
  const component = receipt.identities['@milkdown/components'].realpath;
  const bridge = join(component, 'lib/code-block/index.js');
  for (const path of inputs) {
    const marker = '/node_modules/';
    const index = path.lastIndexOf(marker);
    if (index < 0) continue;
    const tail = path.slice(index + marker.length).split('/');
    const name = tail[0].startsWith('@') ? tail.slice(0, 2).join('/') : tail[0];
    const admitted = receipt.identities[name];
    if (admitted && !realpathSync(path).startsWith(admitted.realpath + '/')) throw Error('Bundle contains a foreign runtime identity: ' + name);
  }
  const hasBridge = inputs.includes(bridge);
  if (requireBridge && !hasBridge) throw Error('Expected directional bridge absent from editor bundle');
  let bridgeBytesInOutput = 0;
  for (const output of Object.values(result.metafile.outputs ?? {})) {
    for (const [path, info] of Object.entries(output.inputs ?? {})) if (resolve(cwd, path) === bridge) bridgeBytesInOutput += info.bytesInOutput;
  }
  return { bridge: hasBridge ? 'present' : 'absent', bridgeBytesInOutput,
    bridgeEmission: bridgeBytesInOutput > 0 ? 'included' : 'tree-shaken', inputsSha256: sha(JSON.stringify(result.metafile.inputs)) };
}
