import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { SaxesParser } from 'saxes';
import yauzl from 'yauzl';
import { assertRelativeFile } from '../out/installer/location.js';
import { BUNDLE_LIMITS, parseApplicationInventory } from '../out/installer/release-descriptor.js';
import { validatePayloadEntries } from '../out/installer/safe-zip.js';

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

function openArchive(handle, size) {
  const reader = new yauzl.RandomAccessReader();
  reader._readStreamForRange = (start, end) => Readable.from(readRange(handle, start, end));
  return yauzl.fromRandomAccessReaderPromise(reader, size, zipOptions);
}

export function assertNativeBindingHeader(header, target) {
  const arm = target.arch === 'arm64';
  const matches = header.length >= 64 && (target.os === 'darwin'
    ? header.readUInt32LE(0) === 0xfeedfacf && header.readUInt32LE(4) === (arm ? 0x0100000c : 0x01000007)
      && [6, 8].includes(header.readUInt32LE(12))
    : header.subarray(0, 4).equals(Buffer.from([127, 69, 76, 70])) && header[4] === 2 && header[5] === 1
      && header.readUInt16LE(16) === 3 && header.readUInt16LE(18) === (arm ? 183 : 62));
  if (!matches) throw new Error('Native binding is not a library for the sealed target');
}

/** Read the canonical application ZIP without writing or running its contents. */
export async function verifyInstallerBundle(handle, size, manifest) {
  const archive = await openArchive(handle, size);
  const files = new Map(), components = new Map();
  const controls = new Map();
  let inventoryBytes, expanded = 0;
  try {
    if (archive.entryCount > BUNDLE_LIMITS.entries) throw new Error('Application ZIP has too many entries');
    for await (const entry of archive.eachEntry()) {
      const name = entry.fileName;
      assertRelativeFile(name);
      const utf8 = !!(entry.generalPurposeBitFlag & 0x800);
      if (!Buffer.from(name, utf8 ? 'utf8' : 'ascii').equals(entry.fileNameRaw)
        || (!utf8 && entry.fileNameRaw.some(byte => byte > 127))) throw new Error('Ambiguous application ZIP filename encoding');
      if (files.has(name) || name === '.release.json' || entry.generalPurposeBitFlag & 0x41 || ![0, 8].includes(entry.compressionMethod)) {
        throw new Error(`Duplicate, reserved or unsupported application ZIP entry: ${name}`);
      }
      const mode = entry.externalFileAttributes >>> 16;
      if ((mode & 0o170000) !== 0o100000 || (mode & 0o7000) || (entry.externalFileAttributes & 0x410)) {
        throw new Error(`Application ZIP entry is not a regular file: ${name}`);
      }
      const path = name.split('/');
      if (path.length > 64) throw new Error('Application ZIP nesting exceeds its limit');
      for (let index = 0; index < path.length; index++) {
        const prefix = path.slice(0, index + 1).join('/'), key = prefix.normalize('NFC').toLowerCase();
        const identity = index === path.length - 1 ? prefix : prefix + '/';
        if (components.has(key) && components.get(key) !== identity) throw new Error('Aliased application ZIP paths');
        components.set(key, identity);
        if (components.size > BUNDLE_LIMITS.entries * 2) throw new Error('Application ZIP path count exceeds its limit');
      }
      const isInventory = name === 'inventory.json';
      const isControl = name === 'bootstrap.mjs' || name === 'native/control.node';
      const limit = isInventory ? BUNDLE_LIMITS.inventoryBytes : BUNDLE_LIMITS.entryBytes;
      if (entry.uncompressedSize > limit || expanded + entry.uncompressedSize > BUNDLE_LIMITS.expanded
        || entry.uncompressedSize / Math.max(1, entry.compressedSize) > BUNDLE_LIMITS.ratio) {
        throw new Error('Application ZIP exceeds its expansion bound');
      }
      if (isControl && entry.uncompressedSize > 16 * 1024 * 1024) throw new Error('Application ZIP control exceeds its bootstrap delivery bound');
      const hash = createHash('sha256');
      const chunks = isInventory || isControl ? [] : undefined;
      const nativeHeader = name === 'native/control.node' ? Buffer.alloc(64) : undefined;
      let bytes = 0;
      for await (const chunk of await archive.openReadStreamPromise(entry)) {
        if (nativeHeader && bytes < nativeHeader.length) chunk.copy(nativeHeader, bytes, 0, Math.min(chunk.length, nativeHeader.length - bytes));
        bytes += chunk.length;
        if (bytes > entry.uncompressedSize) throw new Error('Application ZIP entry exceeded its declared size');
        hash.update(chunk);
        chunks?.push(chunk);
      }
      if (bytes !== entry.uncompressedSize) throw new Error('Application ZIP entry ended before its declared size');
      if (nativeHeader) assertNativeBindingHeader(nativeHeader.subarray(0, Math.min(bytes, nativeHeader.length)), manifest.target);
      expanded += bytes;
      files.set(name, { bytes, sha256: hash.digest('hex'), mode: mode & 0o111 ? 0o755 : 0o644 });
      if (isInventory) inventoryBytes = Buffer.concat(chunks);
      if (isControl) controls.set(name, Buffer.concat(chunks));
    }
    if (!inventoryBytes) throw new Error('Application ZIP has no inventory');
    const inventory = parseApplicationInventory(JSON.parse(inventoryBytes));
    if (inventory.files.length + 1 !== files.size) throw new Error('Application ZIP inventory membership differs');
    for (const reference of inventory.files) {
      const actual = files.get(reference.path);
      if (!actual || actual.bytes !== reference.bytes || actual.mode !== reference.mode || actual.sha256 !== reference.sha256) {
        throw new Error(`Application ZIP inventory entry differs: ${reference.path}`);
      }
    }
    const bootstrap = files.get('bootstrap.mjs'), native = files.get('native/control.node');
    if (!bootstrap?.bytes || !native?.bytes) throw new Error('Application ZIP does not contain both controls');
    validatePayloadEntries(inventory, { manifest, bootstrap, native });
    return { inventorySha256: files.get('inventory.json').sha256, bootstrap, native, controls };
  } finally {
    archive.close();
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
  const archive = await openArchive(handle, size);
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
