import type { StepMap } from '@milkdown/kit/prose/transform';
import { trustedScratchDatedMap, type ScratchDatedMappedChange } from './scratch-dated-map.js';
import { SCRATCH_JOURNAL_BYTES } from './scratch-pending-journal.js';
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
  readonly ownerId: string;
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
interface LabelMaps {readonly base:ScratchDateLabelProjection;readonly maps:StepMap[];readonly prefix:number;readonly bytes:number;readonly cache:Map<number,ScratchDateLabel>;materialized?:readonly ScratchDateLabel[]}
const mappedProjections=new WeakMap<ScratchDateLabelProjection,LabelMaps>();
function mappedLabel(context:LabelMaps,index:number):ScratchDateLabel|undefined{
  const prior=context.cache.get(index);if(prior)return prior;
  const label=context.base.labels[index];if(!label)return;
  const point=(value:number)=>{for(let i=0;i<context.prefix;i++)value=context.maps[i]!.map(value);return value;};
  const mapped=Object.freeze({...label,nodePosition:point(label.nodePosition),sourceFrom:point(label.sourceFrom),sourceTo:point(label.sourceTo)});
  context.cache.set(index,mapped);return mapped;
}
/** Append changed position maps only. Public snapshots retain an exact Doc and
 * a fixed prefix; later appends never change an older snapshot's ownership. */
export function mapScratchDateLabels(previous:ScratchDateLabelProjection,change:ScratchDatedMappedChange):ScratchDateLabelProjection|undefined{
  if(!currentScratchDateLabels(change.before,previous)||!trustedScratchDatedMap(change.snapshot))return;
  const old=mappedProjections.get(previous);
  if(old&&old.prefix!==old.maps.length)return;
  const maps=old?.maps??[],bytes=(old?.bytes??0)+change.maps.reduce((total,map)=>{const ranges:number[]=[];map.forEach((a,b,c,d)=>ranges.push(a,b-a,d-c));return total+JSON.stringify(ranges).length+16;},0);
  if(bytes>SCRATCH_JOURNAL_BYTES)return;
  for(const map of change.maps)maps.push(map);
  const context:LabelMaps={base:old?.base??previous,maps,prefix:maps.length,bytes,cache:new Map()};
  const projection:ScratchDateLabelProjection=Object.freeze({document:change.snapshot.document,generation:previous.generation,get labels(){
    return context.materialized??=Object.freeze(context.base.labels.map((_label,index)=>mappedLabel(context,index)!));
  }});
  mappedProjections.set(projection,context);projections.add(projection);return projection;
}
export function scratchDateLabelOwner(projection:ScratchDateLabelProjection,ownerId:string):ScratchDateLabel|undefined{
  if(!projections.has(projection))return;
  const index=Number(/^date_([0-9]+):/.exec(ownerId)?.[1]);if(!Number.isSafeInteger(index)||index<0)return;
  const context=mappedProjections.get(projection),label=context?mappedLabel(context,index):projection.labels[index];
  return label?.ownerId===ownerId?label:undefined;
}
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
  if (previous && currentScratchDateLabels(document, previous) && !mappedProjections.has(previous)) return previous;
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
      labels.push(Object.freeze({ ownerId:`date_${labels.length}:${candidate.kind}:${candidate.source}`,kind: candidate.kind, nodePosition: position, sourceFrom: position + 1,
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
  const context=mappedProjections.get(projection);
  const labels = context?.base.labels??projection.labels;
  let baselinePosition=position;
  if(context)for(let i=context.prefix-1;i>=0;i--)baselinePosition=context.maps[i]!.invert().map(baselinePosition);
  let low = 0, high = labels.length;
  while (low < high) { const mid = (low + high) >>> 1; if (labels[mid]!.sourceTo + 1 <= baselinePosition) low = mid + 1; else high = mid; }
  const baseline=labels[low];if(!baseline||baselinePosition<baseline.nodePosition)return;
  const label=context?mappedLabel(context,low):baseline;
  return label&&position>=label.nodePosition&&position<=label.sourceTo?label:undefined;
}
