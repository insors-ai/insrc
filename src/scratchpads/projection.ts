/** Private saved-note semantic projection. Never use clipped cards as search input.
 * Called during ingestion, away from the daemon's caller-facing event loop. */
import { Lexer, getDefaults } from 'marked';
import type { ScratchpadRef } from '../shared/scratchpad-identity.js';
import { SCRATCHPAD_LIST_CAPABILITIES, scratchpadUtf8Bytes, type ScratchpadListCard } from '../shared/scratchpad-list.js';
import { ScratchRefused, type ScratchFileIdentity, type ScratchSavedSource } from '../shared/scratchpad-files.js';

export interface ScratchpadProjection {
  readonly schemaVersion: 1;
  readonly ref: ScratchpadRef;
  readonly fingerprint: ScratchFileIdentity & { readonly size: number };
  readonly sourceDigest: string;
  readonly size: number;
  readonly mtime: number;
  readonly title: string;
  readonly previewLines: readonly string[];
  readonly foldedTitle: string;
  readonly foldedBody: string;
}

/** Deliberately literal NFKC + Unicode lowercase, not regex/semantic matching. */
export const foldScratchpadText = (text: string): string => text.normalize('NFKC').toLowerCase();

export function projectScratchpad(source: ScratchSavedSource): ScratchpadProjection {
  if (source.bytes.byteLength > SCRATCHPAD_LIST_CAPABILITIES.maxNoteBytes) throw new ScratchRefused('Unsupported saved-note size', 'oversized');
  if (!source.stat.identity) throw new ScratchRefused('Saved-note projection requires an exact source fingerprint', 'unsafe');
  const normalizedLines = source.content.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const leading = normalizedLines.replace(/^(?:[\t ]*\n)*/, '');
  // A fresh built-in lexer avoids global extension hooks. Only the first top-level
  // token may supply a title; a heading-looking line inside a fence is body text.
  const first = new Lexer({ ...getDefaults(), gfm: true, pedantic: false }).lex(leading)[0];
  const heading = first?.type === 'heading' && first.depth === 1 ? first : undefined;
  const title: string = heading ? heading.text : source.ref.stableId.slice(0, -3);
  const body = heading ? leading.slice(heading.raw.length).replace(/^(?:[\t ]*\n)+/, '') : normalizedLines;
  const lines = body ? body.split('\n', 4) : [];
  if (lines.at(-1) === '') lines.pop(); // terminal newline is not another physical body line
  return {
    schemaVersion: 1, ref: { ...source.ref }, fingerprint: { ...source.stat.identity, size: source.stat.size },
    sourceDigest: source.sourceDigest, size: source.stat.size, mtime: source.stat.mtimeMs,
    title, previewLines: lines.slice(0, 3), foldedTitle: foldScratchpadText(title),
    // Include all saved source, including the title and content beyond its preview.
    foldedBody: foldScratchpadText(normalizedLines),
  };
}

function displayTitle(title: string): { titleDisplay: string; titleTruncated: boolean } {
  let shown = '', count = 0;
  for (const character of title) {
    if (count === 128) return { titleDisplay: Array.from(shown).slice(0, 127).join('') + '…', titleTruncated: true };
    shown += character; count++;
  }
  return { titleDisplay: shown, titleTruncated: false };
}

function previewPrefix(text: string): { previewText: string; previewTruncated: boolean } {
  let bytes = 0, end = 0;
  for (const character of text) {
    const length = scratchpadUtf8Bytes(character);
    if (bytes + length > SCRATCHPAD_LIST_CAPABILITIES.previewPrefixBytes) return { previewText: text.slice(0, end), previewTruncated: true };
    bytes += length; end += character.length;
  }
  return { previewText: text, previewTruncated: false };
}

/** UI applies the three-visible-line clamp; this mapping preserves line breaks. */
export function scratchpadCard(row: Pick<ScratchpadProjection, 'ref' | 'title' | 'previewLines' | 'mtime' | 'size' | 'sourceDigest'>): ScratchpadListCard {
  return {
    ref: { ...row.ref }, ...displayTitle(row.title), ...previewPrefix(row.previewLines.join('\n')),
    mtime: row.mtime, size: row.size, sourceDigest: row.sourceDigest,
  };
}
