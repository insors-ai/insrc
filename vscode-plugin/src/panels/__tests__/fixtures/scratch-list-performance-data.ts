/** Deterministic full-size saved corpus and fail-closed measurement audit. */
import { mkdir, writeFile, readFile, copyFile, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
export const CORPUS_BYTES = 64 * 1024 * 1024;
export const FULL_BYTES = 1024 * 1024;
export const scratchHash = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
export function fullBoundScratchSource() {
  const header = '# Performance\n\n', unit = 'Readable scratchpad text with words and spaces. ';
  return header + unit.repeat(Math.ceil(FULL_BYTES / unit.length)).slice(0, FULL_BYTES - header.length - 2) + 'Z\n';
}
export interface CorpusFile { file: string; bytes: number; sha256: string }
export async function createSavedPerformanceCorpus(root: string): Promise<CorpusFile[]> {
  await mkdir(root, { recursive: true }); const records: CorpusFile[] = [];
  for (let i = 0; i < 1020; i++) {
    const id = String(i).padStart(4, '0'), file = i < 1000 ? `note-${id}.md` : `full-${String(i - 1000).padStart(2, '0')}.md`;
    let text: string;
    if (i >= 1000) text = fullBoundScratchSource();
    else {
      const start = `# Search note ${id} group${i % 10}\n\nVisible preview ${id}\n\nThird physical line.\n\n`;
      const tail = `\ntoken${id} shared group${i % 10} café literal[${i % 10}].*\n`;
      const size = Math.floor(CORPUS_BYTES / 1000) + (i < CORPUS_BYTES % 1000 ? 1 : 0);
      text = start + 'body words '.repeat(Math.ceil(size / 11)).slice(0, size - Buffer.byteLength(start + tail)) + tail;
    }
    const bytes = Buffer.byteLength(text); await writeFile(join(root, file), text);
    // Deliberately make note-0000 nonrecent; its hidden tail must still match.
    await utimes(join(root, file), 1700000000 + i, 1700000000 + i);
    records.push({ file, bytes, sha256: scratchHash(text) });
  }
  return records;
}
export async function copySavedPerformanceCorpus(from: string, to: string, records: readonly CorpusFile[]) {
  await mkdir(to, { recursive: true });
  for (const [index, record] of records.entries()) {
    const path = join(to, record.file); await copyFile(join(from, record.file), path);
    await utimes(path, 1700000000 + index, 1700000000 + index);
    const bytes = await readFile(path);
    if (bytes.byteLength !== record.bytes || scratchHash(bytes) !== record.sha256) throw new Error('Corpus copy differs from its recorded bytes');
  }
}
export interface PerformanceQuery { query: string; kind: 'no-match' | 'single-term' | 'multi-term' | 'broad' | 'unicode'; expected: number }
export function savedPerformanceQueries(): PerformanceQuery[] {
  const rows: PerformanceQuery[] = [];
  for (let i = 0; i < 20; i++) rows.push({ query: `absent_probe_${i}`, kind: 'no-match', expected: 0 });
  for (let i = 0; i < 20; i++) rows.push({ query: `token${String(i).padStart(4, '0')}`, kind: 'single-term', expected: 1 });
  for (let i = 0; i < 20; i++) rows.push({ query: `shared group${i % 10}`, kind: 'multi-term', expected: 100 });
  for (let i = 0; i < 10; i++) rows.push({ query: i % 2 ? 'Readable' : 'shared', kind: 'broad', expected: i % 2 ? 20 : 1000 });
  for (let i = 0; i < 10; i++) rows.push({ query: i % 2 ? `literal[${i}].*` : `ＣＡＦÉ group${i}`, kind: 'unicode', expected: 100 });
  return rows;
}
export function nearestP95(values: readonly number[]) {
  if (!values.length || values.some(value => !Number.isFinite(value) || value < 0)) throw new Error('Missing or invalid timing sample');
  return [...values].sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1]!;
}
export function auditSavedTimings(cold: readonly { passed: boolean; elapsedMs: number }[], warm: readonly { passed: boolean; queryMs: number; paintMs: number; kind: string }[]) {
  if (cold.length !== 20 || warm.length !== 80 || cold.some(row => !row.passed) || warm.some(row => !row.passed)) throw new Error('Missing, failed or timed-out final query');
  for (const [kind, count] of Object.entries({ 'no-match': 20, 'single-term': 20, 'multi-term': 20, broad: 10, unicode: 10 })) if (warm.filter(row => row.kind === kind).length !== count) throw new Error('Query mix differs from approved qualification');
  const coldP95Ms=nearestP95(cold.map(row=>row.elapsedMs));
  const queryP95Ms = nearestP95(warm.map(row => row.queryMs)), paintP95Ms = nearestP95(warm.map(row => row.paintMs));
  return { passed: queryP95Ms <= 1000 && paintP95Ms <= 1500, queryP95Ms, paintP95Ms, coldP95Ms, warmCount: warm.length, coldCount: cold.length, method: 'nearest rank: sorted index ceil(.95*N)-1; cold and superseded outcomes remain separate raw evidence' };
}
