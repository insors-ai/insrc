/** Note-local Markdown interpretation only. No clock is read while scanning,
 * no source is rewritten, and no identity or persistence contract is added. */
import type { Node as ProseNode } from '@milkdown/kit/prose/model';

export interface ScratchDatedStamp {
  readonly text: string;
  readonly day: string;
  readonly epochMs: number;
  readonly offsetMinutes: number;
}
export interface ScratchDatedEntry {
  readonly from: number;
  readonly headerTo: number;
  readonly to: number;
  readonly stamp: ScratchDatedStamp;
}
export interface ScratchDatedDay {
  readonly day: string;
  readonly from: number;
  readonly headerTo: number;
  readonly to: number;
  readonly entries: readonly ScratchDatedEntry[];
}
export interface ScratchDatedLegacy {
  readonly from: number;
  readonly headerTo: number;
  readonly to: number;
  readonly count: 0 | 1;
}
export type ScratchDatedShape = {
  readonly document: ProseNode;
  readonly titleTo: number;
} & ({ readonly kind: 'legacy'; readonly undated: ScratchDatedLegacy }
  | { readonly kind: 'dated'; readonly days: readonly ScratchDatedDay[]; readonly undated?: ScratchDatedLegacy | undefined }
  | { readonly kind: 'invalid'; readonly at: number; readonly reason: string });

const dayPattern = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;
const stampPattern = /^([0-9]{4}-[0-9]{2}-[0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})\.([0-9]{3})([+-])([0-9]{2}):([0-9]{2})$/;
export function validScratchDatedDay(text: string): boolean {
  if (text.length !== 10) return false;
  const match = dayPattern.exec(text); if (!match) return false;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return days !== undefined && day >= 1 && day <= days;
}
export function parseScratchDatedStamp(text: string): ScratchDatedStamp | undefined {
  if (text.length !== 29) return undefined;
  const match = stampPattern.exec(text); if (!match || !validScratchDatedDay(match[1]!)) return undefined;
  const hour = Number(match[2]), minute = Number(match[3]), second = Number(match[4]), ms = Number(match[5]);
  const offsetHour = Number(match[7]), offsetMinute = Number(match[8]);
  if (hour > 23 || minute > 59 || second > 59 || offsetHour > 14 || offsetMinute > 59 || offsetHour === 14 && offsetMinute !== 0) return undefined;
  const offsetMinutes = (match[6] === '-' ? -1 : 1) * (offsetHour * 60 + offsetMinute);
  // Explicit UTC setters avoid Date.parse's normalization and Date.UTC's
  // special interpretation of years 00..99. Calendar validity is checked first.
  const date = new Date(0);
  date.setUTCFullYear(Number(text.slice(0, 4)), Number(text.slice(5, 7)) - 1, Number(text.slice(8, 10)));
  date.setUTCHours(hour, minute, second, ms);
  return Object.freeze({ text, day: match[1]!, epochMs: date.getTime() - offsetMinutes * 60000, offsetMinutes });
}
/** Called only for explicit creation; offsets and the instant are captured once. */
export function captureScratchDatedStamp(now: Date): ScratchDatedStamp {
  const epochMs = now.getTime(), offsetMinutes = -now.getTimezoneOffset();
  if (!Number.isFinite(epochMs) || !Number.isInteger(offsetMinutes) || Math.abs(offsetMinutes) > 840) throw new RangeError('Cannot capture a supported entry timestamp.');
  const local = new Date(epochMs + offsetMinutes * 60000), year = local.getUTCFullYear();
  if (year < 0 || year > 9999) throw new RangeError('Entry timestamp requires a four-digit year.');
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  const offset = Math.abs(offsetMinutes);
  const text = `${pad(year, 4)}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}.${pad(local.getUTCMilliseconds(), 3)}${offsetMinutes < 0 ? '-' : '+'}${pad(Math.floor(offset / 60))}:${pad(offset % 60)}`;
  const stamp = parseScratchDatedStamp(text); if (!stamp || stamp.epochMs !== epochMs) throw new RangeError('Cannot capture a supported entry timestamp.');
  return stamp;
}
/** Descending instant order; equal stamps deliberately preserve source order. */
export const compareScratchDatedStamps = (left: ScratchDatedStamp, right: ScratchDatedStamp): number => right.epochMs - left.epochMs;

type Marker = { kind: 'day'; day: string } | { kind: 'entry'; stamp: ScratchDatedStamp } | { kind: 'undated' } | { kind: 'bad'; reason: string; dayBoundary: boolean };
function marker(node: ProseNode): Marker | undefined {
  if (node.type.name !== 'heading' || node.childCount !== 1) return undefined;
  const child = node.child(0); if (!child.isText || child.marks.length) return undefined;
  const text = child.text!;
  if (node.attrs['level'] === 2) {
    if (text === 'Undated') return { kind: 'undated' };
    if (text.length === 10 && dayPattern.test(text)) return validScratchDatedDay(text) ? { kind: 'day', day: text } : { kind: 'bad', reason: 'Invalid calendar day.', dayBoundary: true };
  }
  if (node.attrs['level'] === 3 && /^[0-9]{4}-[0-9]{2}-[0-9]{2}T/.test(text.slice(0, 11))) {
    const stamp = parseScratchDatedStamp(text);
    return stamp ? { kind: 'entry', stamp } : { kind: 'bad', reason: 'Invalid entry timestamp.', dayBoundary: false };
  }
  return undefined;
}
const nonempty = (node: ProseNode): boolean => node.type.name !== 'paragraph' || node.childCount !== 0;

/** Yield after each root child in both passes so the pane owner can budget and
 * cancel the scan. This pure generator never publishes partial classifications.
 * Content after Undated is literal legacy, including marker-looking examples. */
export function* scanScratchDated(document: ProseNode): Generator<void, ScratchDatedShape, void> {
  const titleTo = document.firstChild?.type.name === 'heading' && document.firstChild.attrs['level'] === 1 ? document.firstChild.nodeSize : 0;
  const base = { document, titleTo }, end = document.content.size;
  let candidateDay: string | undefined, optedIn = false, legacyNonempty = false, at = 0, inLegacy = false;
  for (let i = 0; i < document.childCount; i++) {
    const node = document.child(i), token = !inLegacy ? marker(node) : undefined;
    if (at >= titleTo && nonempty(node)) legacyNonempty = true;
    if (token?.kind === 'undated') { candidateDay = undefined; inLegacy = true; }
    else if (token?.kind === 'day') candidateDay = token.day;
    // A malformed entry does not erase its surrounding day: a later valid
    // entry still opts this document in, then full validation exposes the bad
    // entry instead of silently treating the whole dated note as legacy.
    else if (token?.kind === 'bad' && token.dayBoundary) candidateDay = undefined;
    else if (token?.kind === 'entry' && token.stamp.day === candidateDay) optedIn = true;
    at += node.nodeSize; yield;
    // Discovery only decides whether full dated validation is required. Once
    // a matching day/entry proves opt-in, the second pass still validates all
    // children (including earlier errors and malformed tails). Do not parse
    // every timestamp twice before building the complete classification.
    if (optedIn) break;
  }
  if (!optedIn) return { ...base, kind: 'legacy', undated: { from: titleTo, headerTo: titleTo, to: end, count: legacyNonempty ? 1 : 0 } };
  type MutableDay = { day: string; from: number; headerTo: number; to: number; entries: ScratchDatedEntry[] };
  const days: MutableDay[] = [];
  let day: MutableDay | undefined, entry: { from: number; headerTo: number; stamp: ScratchDatedStamp } | undefined;
  let undated: { from: number; headerTo: number; to: number; count: 0 | 1 } | undefined;
  const invalid = (reason: string): ScratchDatedShape => ({ ...base, kind: 'invalid', at, reason });
  const closeEntry = (to: number) => { if (entry && day) { day.entries.push({ ...entry, to }); entry = undefined; } };
  const closeDay = (to: number): boolean => { closeEntry(to); if (!day) return true; day.to = to; return day.entries.length > 0; };
  at = 0;
  for (let i = 0; i < document.childCount; i++) {
    const node = document.child(i), to = at + node.nodeSize;
    if (at < titleTo) { at = to; yield; continue; }
    if (undated) { if (nonempty(node)) undated.count = 1; at = to; yield; continue; }
    const token = marker(node);
    if (token?.kind === 'bad') return invalid(token.reason);
    if (token?.kind === 'day') {
      if (!closeDay(at)) return invalid('A dated day has no entry.');
      if (day && token.day >= day.day) return invalid('Day sections must be unique and newest first.');
      day = { day: token.day, from: at, headerTo: to, to: end, entries: [] }; days.push(day);
    } else if (token?.kind === 'entry') {
      if (!day || token.stamp.day !== day.day) return invalid('Entry timestamp must belong to its original day section.');
      const previous = entry?.stamp;
      if (previous && compareScratchDatedStamps(previous, token.stamp) > 0) return invalid('Entries must be newest first within their original day.');
      closeEntry(at); entry = { from: at, headerTo: to, stamp: token.stamp };
    } else if (token?.kind === 'undated') {
      if (!closeDay(at)) return invalid('A dated day has no entry.');
      undated = { from: at, headerTo: to, to: end, count: 0 };
    } else if (!entry) return invalid('Content outside an entry must be in the final Undated section.');
    at = to; yield;
  }
  if (!undated && !closeDay(end)) return invalid('A dated day has no entry.');
  return { ...base, kind: 'dated', days, ...(undated ? { undated } : {}) };
}
