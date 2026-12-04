/** Pane-private display data. Canonical headings remain the document's source. */
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { parseScratchDatedStamp, validScratchDatedDay, type ScratchDatedShape } from './scratch-dated-model.js';

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
export type ScratchDateLabelKind = 'day' | 'entry';

/** Format source calendar/wall-clock components, never the host timezone. */
export function formatScratchDateLabel(source: string, kind: ScratchDateLabelKind): string | undefined {
  if (kind === 'day' ? !validScratchDatedDay(source) : !parseScratchDatedStamp(source)) return undefined;
  const day = `${source.slice(8, 10)}, ${months[Number(source.slice(5, 7)) - 1]} ${source.slice(0, 4)}`;
  return kind === 'day' ? day : `${day} ${source.slice(11, 16)}`;
}

export interface ScratchDateLabel {
  readonly kind: ScratchDateLabelKind;
  readonly nodePosition: number;
  /** PM text interval, excluding the heading's opening/closing boundaries. */
  readonly sourceFrom: number;
  readonly sourceTo: number;
  readonly sourceText: string;
  readonly text: string;
}
export interface ScratchDateLabelProjection {
  readonly document: ProseNode;
  readonly generation: number;
  readonly labels: readonly ScratchDateLabel[];
}
const projections = new WeakSet<ScratchDateLabelProjection>();
export function currentScratchDateLabels(document: ProseNode, value: ScratchDateLabelProjection | undefined): boolean {
  return value !== undefined && projections.has(value) && value.document === document;
}

/** A newly allocated equivalent table is not a display change. */
export function sameScratchDateLabels(left: ScratchDateLabelProjection | undefined, right: ScratchDateLabelProjection | undefined): boolean {
  if (left === right) return true;
  if (!left || !right || !projections.has(left) || !projections.has(right) || left.document !== right.document || left.labels.length !== right.labels.length) return false;
  return left.labels.every((label, index) => {
    const other = right.labels[index]!;
    return label.kind === other.kind && label.nodePosition === other.nodePosition && label.sourceFrom === other.sourceFrom &&
      label.sourceTo === other.sourceTo && label.sourceText === other.sourceText && label.text === other.text;
  });
}

/** Drive inside the existing dated-view yielded rebuild. Nothing is published
 * until completion; abandoning the iterator cannot publish partial labels. */
export function* scanScratchDateLabels(document: ProseNode, shape: ScratchDatedShape, generation: number,
  previous?: ScratchDateLabelProjection): Generator<void, ScratchDateLabelProjection | undefined, void> {
  if (shape.document !== document || shape.kind !== 'dated' || !Number.isSafeInteger(generation) || generation < 1) return;
  if (previous && currentScratchDateLabels(document, previous)) return previous;
  if (previous && projections.has(previous) && generation <= previous.generation) return;
  type Candidate = { kind: ScratchDateLabelKind; from: number; headerTo: number; source: string };
  const candidates: Candidate[] = [];
  let end = -1;
  const add = (candidate: Candidate): boolean => {
    if (!Number.isSafeInteger(candidate.from) || !Number.isSafeInteger(candidate.headerTo) || candidate.from < 0 ||
      candidate.from < end || candidate.headerTo !== candidate.from + candidate.source.length + 2 || candidate.headerTo > document.content.size) return false;
    end = candidate.headerTo; candidates.push(candidate); return true;
  };
  for (const day of shape.days) {
    if (!day.entries.length || !validScratchDatedDay(day.day) || !add({ kind: 'day', from: day.from, headerTo: day.headerTo, source: day.day })) return;
    yield;
    for (const entry of day.entries) {
      const stamp = parseScratchDatedStamp(entry.stamp.text);
      if (!stamp || stamp.day !== day.day || entry.from < day.headerTo || entry.headerTo > entry.to || entry.to > day.to ||
        !add({ kind: 'entry', from: entry.from, headerTo: entry.headerTo, source: stamp.text })) return;
      yield;
    }
  }
  if (!candidates.length) return;
  const labels: ScratchDateLabel[] = [];
  let position = 0, index = 0;
  // One root-child walk avoids repeated nodeAt/resolve scans on dense notes.
  for (let i = 0; i < document.childCount && index < candidates.length; i++) {
    const node = document.child(i), candidate = candidates[index]!;
    if (position > candidate.from) return;
    if (position === candidate.from) {
      const child = node.firstChild;
      if (node.type.name !== 'heading' || node.attrs['level'] !== (candidate.kind === 'day' ? 2 : 3) || node.childCount !== 1 ||
        !child?.isText || child.marks.length || child.text !== candidate.source || position + node.nodeSize !== candidate.headerTo) return;
      const text = formatScratchDateLabel(candidate.source, candidate.kind); if (text === undefined) return;
      labels.push(Object.freeze({ kind: candidate.kind, nodePosition: position, sourceFrom: position + 1,
        sourceTo: candidate.headerTo - 1, sourceText: candidate.source, text }));
      index++;
    }
    position += node.nodeSize; yield;
  }
  if (index !== candidates.length) return;
  const projection = Object.freeze({ document, generation, labels: Object.freeze(labels) });
  projections.add(projection); return projection;
}

/** Header ownership lookup, including the node's boundary positions. */
export function scratchDateLabelAt(projection: ScratchDateLabelProjection, position: number): ScratchDateLabel | undefined {
  if (!projections.has(projection) || !Number.isSafeInteger(position)) return undefined;
  const labels = projection.labels;
  let low = 0, high = labels.length;
  while (low < high) { const mid = (low + high) >>> 1; if (labels[mid]!.sourceTo + 1 <= position) low = mid + 1; else high = mid; }
  const label = labels[low]; return label && position >= label.nodePosition ? label : undefined;
}
