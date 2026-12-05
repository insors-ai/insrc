import { Readable } from 'node:stream';
import { SaxesParser } from 'saxes';
import yauzl from 'yauzl';
import { BUNDLE_LIMITS } from '../out/installer/release-descriptor.js';

const zipOptions = { autoClose: false, lazyEntries: true, strictFileNames: true, validateEntrySizes: true };

/** yauzl disposes its range streams independently of the verified file handle. */
async function* readRange(handle, start, end) {
  for (let position = start; position < end;) {
    const chunk = Buffer.alloc(Math.min(end - position, 64 * 1024));
    const { bytesRead } = await handle.read(chunk, 0, chunk.length, position);
    if (bytesRead === 0) throw new Error('IDE archive ended during verification');
    position += bytesRead;
    yield chunk.subarray(0, bytesRead);
  }
}

async function readEntries(archive, entries) {
  const files = new Map();
  const canonicalNames = new Map(Object.keys(entries).map(name => [name.toLowerCase(), name]));
  try {
    if (archive.entryCount > BUNDLE_LIMITS.entries) throw new Error('IDE archive exceeds its entry limit');
    for await (const entry of archive.eachEntry()) {
      const name = canonicalNames.get(entry.fileName.normalize('NFC').toLowerCase());
      if (!name) continue;
      if (name !== entry.fileName || files.has(name) || entry.uncompressedSize > entries[name]) {
        throw new Error('Aliased, duplicate or oversized IDE archive entry: ' + entry.fileName);
      }
      const chunks = [];
      for await (const chunk of await archive.openReadStreamPromise(entry)) chunks.push(chunk);
      files.set(name, Buffer.concat(chunks));
    }
    for (const name of Object.keys(entries)) {
      if (!files.has(name)) throw new Error('IDE archive is missing ' + name);
    }
    return files;
  } finally {
    archive.close();
  }
}

function parseXml(bytes, events) {
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => { throw new Error('Unexpected document type in IDE metadata'); });
  for (const [event, listener] of Object.entries(events)) parser.on(event, listener);
  parser.write(bytes.toString('utf8')).close();
}

function verifyVsixMetadata(files, version, target) {
  const pkg = JSON.parse(files.get('extension/package.json'));
  if (pkg.name !== 'insrc-vscode' || pkg.publisher !== 'insors' || pkg.version !== version) {
    throw new Error('VS Code extension identity or version mismatch');
  }
  let identity;
  const path = [];
  parseXml(files.get('extension.vsixmanifest'), {
    opentag(tag) {
      path.push(tag.local);
      if (path.join('/') !== 'PackageManifest/Metadata/Identity') return;
      if (identity) throw new Error('Duplicate VSIX identity');
      identity = tag.attributes;
    },
    closetag() { path.pop(); },
  });
  if (identity?.Id?.value !== pkg.name || identity?.Publisher?.value !== pkg.publisher
    || identity?.Version?.value !== version || identity?.TargetPlatform?.value !== target) {
    throw new Error('VSIX identity, version or native target mismatch');
  }
}

function verifyJetBrainsMetadata(xml, version) {
  const values = new Map();
  const path = [];
  let field;
  parseXml(xml, {
    opentag(tag) {
      path.push(tag.local);
      if (path.length !== 2 || path[0] !== 'idea-plugin' || !['id', 'version'].includes(tag.local)) return;
      if (values.has(tag.local)) throw new Error('Duplicate JetBrains plugin identity');
      field = tag.local;
      values.set(field, '');
    },
    text(text) {
      if (field && path.length === 2) values.set(field, values.get(field) + text);
    },
    closetag() {
      if (path.length === 2) field = undefined;
      path.pop();
    },
  });
  if (values.get('id')?.trim() !== 'ai.insors.insrc' || values.get('version')?.trim() !== version) {
    throw new Error('JetBrains plugin identity or version mismatch');
  }
}

/** Inspect the same open file whose bytes are being sealed into the candidate. */
export async function readInstallerIdeControls(handle, size, ide, version, target) {
  const reader = new yauzl.RandomAccessReader();
  reader._readStreamForRange = (start, end) => Readable.from(readRange(handle, start, end));
  const archive = await yauzl.fromRandomAccessReaderPromise(reader, size, zipOptions);
  const maxDescriptor = BUNDLE_LIMITS.descriptorBytes;
  if (ide === 'vscode') {
    const descriptor = 'extension/assets/installer/release.json';
    const script = 'extension/assets/installer/install.sh';
    const files = await readEntries(archive, {
      'extension.vsixmanifest': maxDescriptor, 'extension/package.json': maxDescriptor, [descriptor]: maxDescriptor, [script]: maxDescriptor,
    });
    verifyVsixMetadata(files, version, target);
    return { descriptor: JSON.parse(files.get(descriptor)), script: files.get(script) };
  }

  const jar = 'insrc-jetbrains/lib/insrc-jetbrains-' + version + '.jar';
  const plugin = await readEntries(archive, { [jar]: 128 * 1024 * 1024 });
  const metadata = 'META-INF/plugin.xml';
  const descriptor = 'insrc/installer/release.json';
  const script = 'insrc/installer/install.sh';
  const files = await readEntries(await yauzl.fromBufferPromise(plugin.get(jar), zipOptions), {
    [metadata]: maxDescriptor, [descriptor]: maxDescriptor, [script]: maxDescriptor,
  });
  verifyJetBrainsMetadata(files.get(metadata), version);
  return { descriptor: JSON.parse(files.get(descriptor)), script: files.get(script) };
}
