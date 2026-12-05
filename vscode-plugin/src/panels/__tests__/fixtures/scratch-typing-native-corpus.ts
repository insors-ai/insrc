import { createHash } from 'node:crypto';
import { createScratchBackgroundCodec } from '../../scratch-markdown-codec.js';

export const NATIVE_TYPING_BYTES = 1024 * 1024;
export type NativeTypingCorpus = 'rich' | 'dense';

/** Fixed full-bound sources. Padding is at most one ordinary block, rather
 * than replacing the rich/dense corpus with one giant plain paragraph. */
export async function nativeTypingSource(kind: NativeTypingCorpus) {
  if (typeof (globalThis as { addEventListener?: unknown }).addEventListener !== 'function') {
    const events = new EventTarget();
    Object.assign(globalThis, { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events) });
  }
  const codec = await createScratchBackgroundCodec();
  let raw = `# Native ${kind}\n\nEditable body starts here.\n\n`;
  let rawBytes = Buffer.byteLength(raw);
  let blocks = 0;
  const prose = 'Readable words with spaces for a representative editable note. '.repeat(kind === 'rich' ? 14 : 5);
  for (let index = 0; ; index++) {
    let block: string;
    if (kind === 'rich') {
      block = `## Section ${index}\n\n${prose}**bold** and *emphasis*, \`inline\` and [link](https://example.test/item).\n\n- first item\n- second item\n\n`;
      if (index % 4 === 0) block += '> A quoted paragraph.\n\n';
      if (index % 8 === 0) block += '| Name | Value |\n| --- | --- |\n| cell | text |\n\n';
      if (index % 16 === 0) block += '```typescript\nconst value = "native code";\n```\n\n';
    } else {
      const day = new Date(Date.UTC(2026, 11, 1 + Math.floor(index / 128))).toISOString().slice(0, 10);
      const stamp = new Date(Date.UTC(2026, 11, 1 + Math.floor(index / 128), 0, index % 128)).toISOString();
      block = `${index % 128 === 0 ? `## ${day}\n\n` : ''}### ${stamp}\n\nEntry ${index}. ${prose}\n\n`;
    }
    // Leave enough room for canonical normalization and the final small tail.
    const blockBytes = Buffer.byteLength(block);
    if (rawBytes + blockBytes > NATIVE_TYPING_BYTES - 4096) break;
    raw += block; rawBytes += blockBytes; blocks++;
  }
  const canonical = codec.serialize(codec.parse(raw)).trimEnd();
  const ending = codec.serialize(codec.parse('Probe')).endsWith('\n') ? '\n' : '';
  const remaining = NATIVE_TYPING_BYTES - Buffer.byteLength(canonical + '\n\n' + ending);
  if (remaining < 1 || remaining > 16384) throw new Error('Corpus normalization exceeded its bounded tail');
  const source = canonical + '\n\n' + 'z'.repeat(remaining) + ending;
  const document = codec.parse(source), roundtrip = codec.serialize(document);
  if (Buffer.byteLength(source) !== NATIVE_TYPING_BYTES || roundtrip !== source) throw new Error('Native corpus must be full-bound canonical Markdown');
  const nodes: Record<string, number> = {};
  document.descendants(node => { nodes[node.type.name] = (nodes[node.type.name] ?? 0) + 1; });
  return { source, kind, blocks, tailBytes: remaining, nodes, sha256: createHash('sha256').update(source).digest('hex') };
}
