/** Native installed layout discovery. This reads metadata only and never runs
 * an unknown executable to ask its version. Qualification hashes these domains. */
import { constants } from 'node:fs';
import { access, lstat, open, realpath } from 'node:fs/promises';
import { delimiter, dirname, isAbsolute, join, basename } from 'node:path';
import type { QaRuntimeArtifact } from './qa-runtime-preparation.js';
import type { QaProducerIntent } from './qa-origin-binding.js';
export interface QaRuntimeLayout {
  readonly binaryPath: string;
  readonly artifacts: Readonly<Record<string, QaRuntimeArtifact>>;
  readonly commandArtifact: 'executable';
  readonly argsPrefix: readonly string[];
}
async function text(path: string, maximum = 65536): Promise<string> {
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try { const stat = await fd.stat(); if (!stat.isFile() || stat.size > maximum) throw Error('Runtime metadata bound'); return await fd.readFile('utf8'); }
  finally { await fd.close(); }
}
async function lookup(name: string): Promise<string> {
  for (const dir of (process.env['PATH'] ?? '').split(delimiter)) {
    if (!isAbsolute(dir)) continue;
    const path = join(dir, name);
    try { await access(path, constants.X_OK); if ((await lstat(await realpath(path))).isFile()) return path; } catch { /* next native PATH entry */ }
  }
  throw Error('Runtime executable not installed');
}
async function nativeBinary(path: string): Promise<boolean> {
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try { const b = Buffer.alloc(4); await fd.read(b, 0, 4, 0); return b.equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46])); }
  finally { await fd.close(); }
}
async function nodePackage(binaryPath: string, expectedName: string): Promise<{ root: string; node: string }> {
  let dir = dirname(binaryPath);
  for (let n = 0; n < 8; n++) {
    try {
      const pkg = JSON.parse(await text(join(dir, 'package.json'))) as Record<string, unknown>;
      if (pkg['name'] === expectedName) {
        const modules = dirname(dirname(dir)), lib = dirname(modules), prefix = dirname(lib);
        if (basename(modules) !== 'node_modules' || basename(lib) !== 'lib') throw Error('Unsupported installed Node package layout');
        const node = join(prefix, 'bin', 'node'); await access(node, constants.X_OK);
        return { root: dir, node };
      }
    } catch { /* look at the next containing metadata file */ }
    const parent = dirname(dir); if (parent === dir) break; dir = parent;
  }
  throw Error('Unsupported installed Node package layout');
}
/** Currently admitted native format is Linux ELF or known npm/uv layouts.
 * Unknown platforms/layouts are unsupported selections, never guessed closures. */
export async function discoverQaRuntimeLayout(provider: QaProducerIntent['provider']): Promise<QaRuntimeLayout> {
  if (process.platform !== 'linux') throw Error('Runtime platform requires qualification');
  const launcher = await lookup(provider), binaryPath = await realpath(launcher);
  const file = (path: string): QaRuntimeArtifact => ({ path, kind: 'file' });
  const tree = (path: string): QaRuntimeArtifact => ({ path, kind: 'tree' });
  if (await nativeBinary(binaryPath)) return { binaryPath, artifacts: { launcher: file(launcher), executable: file(launcher) }, commandArtifact: 'executable', argsPrefix: [] };
  if (provider === 'codex' || provider === 'claude') {
    const pkg = await nodePackage(binaryPath, provider === 'codex' ? '@openai/codex' : '@anthropic-ai/claude-code');
    return { binaryPath, artifacts: { launcher: file(launcher), executable: file(pkg.node), 'interpreted-package': tree(pkg.root) },
      commandArtifact: 'executable', argsPrefix: [binaryPath] };
  }
  const line = (await text(binaryPath, 16384)).split('\n')[0] ?? '';
  if (!line.startsWith('#!') || !isAbsolute(line.slice(2)) || /\s/.test(line.slice(2))) throw Error('Unsupported Python launcher');
  const python = line.slice(2), root = dirname(dirname(binaryPath));
  if (dirname(python) !== join(root, 'bin')) throw Error('Python launcher is outside its environment');
  const cfg = await text(join(root, 'pyvenv.cfg'), 16384), values = new Map(cfg.split(/\r?\n/).filter(Boolean).map(s => {
    const at = s.indexOf('='); return [s.slice(0, at).trim(), s.slice(at + 1).trim()] as const;
  }));
  const home = values.get('home'), version = /^(\d+\.\d+)\.\d+$/.exec(values.get('version_info') ?? '')?.[1];
  if (!home || !isAbsolute(home) || !version || values.get('include-system-site-packages') !== 'false' ||
      dirname(await realpath(python)) !== await realpath(home)) throw Error('Python environment closure is unavailable');
  const stdlib = join(dirname(home), 'lib', 'python' + version);
  if (!(await lstat(await realpath(stdlib))).isDirectory()) throw Error('Python standard library is unavailable');
  const artifacts: Record<string, QaRuntimeArtifact> = { launcher: file(launcher), executable: file(python),
    'interpreted-package': tree(root), 'python-stdlib': tree(stdlib) };
  // Debian splits these two standard-library links out of /usr/lib/pythonX.Y.
  // Admit only their known distribution locations as individual measured files;
  // never widen the closure to /etc, /usr/lib or an arbitrary link target.
  const prefix = dirname(home), multiarch = process.arch === 'x64' ? 'x86_64-linux-gnu' : process.arch === 'arm64' ? 'aarch64-linux-gnu' : undefined;
  const optionalLink = async (path: string): Promise<string | undefined> => {
    let stat;
    try { stat = await lstat(path); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
    // An existing dangling link fails realpath; it is not an absent optional file.
    return stat.isSymbolicLink() ? await realpath(path) : undefined;
  };
  const site = await optionalLink(join(stdlib, 'sitecustomize.py'));
  if (site && dirname(site) !== await realpath(stdlib)) {
    const expected = join(dirname(prefix), 'etc', 'python' + version, 'sitecustomize.py');
    if (basename(prefix) !== 'usr' || site !== expected) throw Error('Unsupported Python site customization');
    artifacts['python-sitecustomize'] = file(site);
  }
  if (multiarch) {
    const library = await optionalLink(join(stdlib, 'config-' + version + '-' + multiarch, 'libpython' + version + '.so'));
    if (library) {
      const directory = await realpath(join(prefix, 'lib', multiarch));
      if (dirname(library) !== directory || !new RegExp('^libpython' + version.replaceAll('.', '\\.') + '\\.so\\.[0-9]+(?:\\.[0-9]+)*$').test(basename(library))) throw Error('Unsupported Python shared library');
      artifacts['python-shared-library'] = file(library);
    }
  }
  // Interpreter support shipped outside its stdlib directory on Linux distros.
  const support = join(dirname(home), 'share', 'python' + version);
  try { if ((await lstat(support)).isDirectory()) artifacts['python-support'] = tree(support); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  return { binaryPath, artifacts, commandArtifact: 'executable', argsPrefix: [binaryPath] };
}
