/**
 * The effective Epic definition (Story e1bfe4a4e63b6e95/s6, ac2): the stored Define, never changed, plus a read-side
 * view of each approved definition note. The latest approved note on an item is current; earlier ones on the same item
 * are listed as replaced by it; a note whose item is no longer in the Define is listed as orphaned, never attached to
 * another item. Readers (design.story, design.epic, plan, the tracker and the Define page) show the original text with
 * the note beside it. A Define with no approved notes reads exactly as before.
 */

import type { DefineArtifact, DefineBody, DefineConstraint, DefineStory } from '../artifacts/define.js';
import { currentDefinitionState, itemTextOf, noteFitsDefine } from './definition-notes.js';
import { listAmendments } from './store.js';
import { isDefinitionNote } from './types.js';
import type { AmendmentRecord, DefinitionEffect, DefinitionSupersede, DefinitionTarget } from './types.js';

/** One approved note as a reader sees it. Never stored. */
export interface DefinitionNoteView {
	readonly amendmentId:     string;
	readonly target:          DefinitionTarget;
	/** The item's stored text, or '' when the item is no longer in the Define. */
	readonly originalText:    string;
	readonly effect:          DefinitionEffect;
	readonly reason:          string;
	readonly decidingRecord?: string | undefined;
	readonly approvedAt:      string;
	/** Set when the note's item is no longer in the Define. */
	readonly orphaned?:       true | undefined;
	/** Set when a later approved note on the same item replaced this one: that note's AMD id. */
	readonly replacedBy?:     string | undefined;
	/** Set when the note's item was reworded since the note was proposed (for an older note that recorded no wording:
	 *  when the Define changed at all since), so readers say so beside the note. */
	readonly baseChanged?:    true | undefined;
}

/** The stored Define with its approved notes; with none it is the stored Define itself, with no added field. */
export type EffectiveDefinition = DefineArtifact & { readonly definitionNotes?: readonly DefinitionNoteView[] };

/** The note attached beside an item in a reader's view of the Define body. */
export interface ItemNote {
	readonly status:          'replaced' | 'retired';
	readonly text?:           string | undefined;
	readonly reason:          string;
	readonly amendmentId:     string;
	readonly decidingRecord?: string | undefined;
	/** Set when the note was written against an earlier Define revision (see DefinitionNoteView.baseChanged). */
	readonly baseChanged?:    true | undefined;
	/** Earlier approved notes on the same item, oldest first, each with its own wording and reason. */
	readonly earlierNotes?:   readonly EarlierNote[] | undefined;
}

/** An earlier note on an item, replaced by its current note. */
export type EarlierNote = Omit<ItemNote, 'earlierNotes'>;

function itemNoteOf(n: DefinitionNoteView): EarlierNote {
	return {
		status: n.effect.kind,
		...(n.effect.kind === 'replaced' ? { text: n.effect.text } : {}),
		reason: n.reason,
		amendmentId: n.amendmentId,
		...(n.decidingRecord !== undefined ? { decidingRecord: n.decidingRecord } : {}),
		...(n.baseChanged === true ? { baseChanged: true as const } : {}),
	};
}

/** A stable key for the item a target names. */
export function targetKey(t: DefinitionTarget): string {
	return t.kind === 'criterion' ? `criterion:${t.storyId}:${t.criterionId}`
		: t.storyId !== undefined ? `constraint:${t.storyId}:${t.constraintId}` : `constraint::${t.constraintId}`;
}


/** Approved definition notes of the Epic, oldest approval first (ties by AMD number). */
export function listApprovedDefinitionNotes(repoPath: string, epicHash: string): readonly (AmendmentRecord & { readonly amendment: DefinitionSupersede })[] {
	return listAmendments(repoPath, epicHash)
		.filter((r): r is AmendmentRecord & { amendment: DefinitionSupersede } =>
			r.status === 'approved' && typeof r.approvedAt === 'string' && isDefinitionNote(r.amendment))
		.map((r, i) => ({ r, i }))
		.sort((a, b) => (a.r.approvedAt! < b.r.approvedAt! ? -1 : a.r.approvedAt! > b.r.approvedAt! ? 1 : a.i - b.i))
		.map(x => x.r);
}

/** The views of `notes` against `body`: latest wins per item, earlier ones replacedBy it, missing items orphaned. */
export function definitionNoteViews(
	body: DefineBody,
	notes: readonly (AmendmentRecord & { readonly amendment: DefinitionSupersede })[],
	/** The content hash of the Define being read; a note written against another hash is marked baseChanged. */
	currentHash?: string | undefined,
): DefinitionNoteView[] {
	const latest = new Map<string, string>();
	for (const n of notes) latest.set(targetKey(n.amendment.target), n.id);
	return notes.map(n => {
		const a = n.amendment;
		const text = itemTextOf(body, a.target);
		const current = latest.get(targetKey(a.target));
		return {
			amendmentId: n.id,
			target: a.target,
			originalText: text ?? '',
			effect: a.effect,
			reason: a.reason,
			...(a.decidingRecord !== undefined ? { decidingRecord: a.decidingRecord } : {}),
			approvedAt: n.approvedAt!,
			...(text === undefined ? { orphaned: true as const } : {}),
			...(current !== undefined && current !== n.id ? { replacedBy: current } : {}),
			// a note whose item was reworded since it was proposed (or, for an older note with no recorded wording, any
			// later Define revision) is marked; a removed item is orphaned instead
			...(text !== undefined && currentHash !== undefined && !noteFitsDefine(n, body, currentHash) ? { baseChanged: true as const } : {}),
		};
	});
}

/** The stored Define, unchanged, with its approved notes. With no approved notes the stored Define object itself is
 *  returned, so a Define with no notes reads exactly as before. */
export function getEffectiveDefinition(repoPath: string, epicHash: string, define: DefineArtifact): EffectiveDefinition {
	const notes = listApprovedDefinitionNotes(repoPath, epicHash);
	if (notes.length === 0) return define;
	return { ...define, definitionNotes: definitionNoteViews(define.body, notes, currentDefinitionState(repoPath, epicHash)?.hash) };
}

/** The item notes keyed by item: the current note of each item that is still in the Define. */
function itemNotes(notes: readonly DefinitionNoteView[]): Map<string, ItemNote> {
	const out = new Map<string, ItemNote>();
	for (const n of notes) {
		if (n.orphaned === true || n.replacedBy !== undefined) continue;
		const earlier = notes.filter(e => e.replacedBy === n.amendmentId).map(itemNoteOf);
		out.set(targetKey(n.target), { ...itemNoteOf(n), ...(earlier.length > 0 ? { earlierNotes: earlier } : {}) });
	}
	return out;
}

type Noted<T> = T & { readonly note?: ItemNote };

/**
 * A reader's view of the body: each noted item keeps its stored fields and gains a `note` beside them. With no
 * notes the stored body object itself is returned, so a Define with no notes reads exactly as before.
 */
export function notedBody(define: { readonly body: DefineBody; readonly definitionNotes?: readonly DefinitionNoteView[] | undefined }): DefineBody {
	const notes = define.definitionNotes ?? [];
	if (notes.length === 0) return define.body;
	const byItem = itemNotes(notes);
	const withNote = <T extends object>(item: T, key: string): Noted<T> => {
		const note = byItem.get(key);
		return note === undefined ? item : { ...item, note };
	};
	const constraints = define.body.constraints.map(c => withNote<DefineConstraint>(c, `constraint::${c.id}`));
	const stories = define.body.stories.map((s): DefineStory => ({
		...s,
		acceptanceCriteria: s.acceptanceCriteria.map(ac => withNote(ac, `criterion:${s.id}:${ac.id}`)),
		...(s.localConstraints !== undefined ? { localConstraints: s.localConstraints.map(c => withNote(c, `constraint:${s.id}:${c.id}`)) } : {}),
	}));
	return { ...define.body, constraints, stories };
}

/** Notes whose item is no longer in the Define, for readers to list apart. Empty when there are none. */
export function orphanedNotes(define: { readonly definitionNotes?: readonly DefinitionNoteView[] | undefined }): readonly DefinitionNoteView[] {
	return (define.definitionNotes ?? []).filter(n => n.orphaned === true);
}

/** The notes that bear on one Story: its criteria and local constraints, and the global constraints. */
export function storyNotes(define: { readonly definitionNotes?: readonly DefinitionNoteView[] | undefined }, storyId: string): readonly DefinitionNoteView[] {
	return (define.definitionNotes ?? []).filter(n => n.target.storyId === undefined || n.target.storyId === storyId);
}

function effectText(note: EarlierNote | DefinitionNoteView): string {
	const effect = 'effect' in note ? note.effect : (note.status === 'retired' ? { kind: 'retired' as const } : { kind: 'replaced' as const, text: note.text ?? '' });
	return effect.kind === 'retired' ? 'Retired' : `Now reads: ${effect.text}`;
}

/**
 * One line for a note, for markdown readers: the new wording or 'Retired', the reason, and the earlier notes it
 * replaces. An earlier note given as a note (an item's `earlierNotes`) is shown with its own wording and reason; one
 * given as an id is only named (plan and build list the earlier notes in full apart).
 */
export function noteLine(note: ItemNote | DefinitionNoteView, replaces: readonly (string | EarlierNote)[] = 'earlierNotes' in note ? (note.earlierNotes ?? []) : []): string {
	const by = note.decidingRecord !== undefined ? `; ${note.decidingRecord}` : '';
	// an earlier note keeps its own deciding record, as its current note does
	const shown = replaces.map(e => typeof e === 'string' ? e
		: `${e.amendmentId}${e.decidingRecord !== undefined ? `; ${e.decidingRecord}` : ''} (${effectText(e)}. Reason: ${e.reason})`);
	const earlier = shown.length > 0 ? ` Replaces the earlier note${shown.length > 1 ? 's' : ''} ${shown.join(', ')}.` : '';
	const base = note.baseChanged === true ? ' Written against an earlier wording of this item: check it still fits.' : '';
	return `${effectText(note)} (${note.amendmentId}${by}). Reason: ${note.reason}${base}${earlier}`;
}

/** ' Replaced by <id>.' for a note a later note on the same item replaced, else ''. */
export function replacedByText(n: DefinitionNoteView): string {
	return n.replacedBy !== undefined ? ` Replaced by ${n.replacedBy}.` : '';
}

/** A readable label for the item a target names. */
export function targetLabel(t: DefinitionTarget): string {
	return t.kind === 'criterion' ? `Story ${t.storyId} criterion ${t.criterionId}`
		: t.storyId !== undefined ? `Story ${t.storyId} local constraint ${t.constraintId}` : `constraint ${t.constraintId}`;
}

/**
 * Prompt lines for a set of note views (plan and build): the current note of each item with its original text, then
 * the earlier notes they replaced, then notes on items no longer in the Define, each group apart. No lines when empty.
 */
export function definitionNoteLines(notes: readonly DefinitionNoteView[] | undefined): string[] {
	if (notes === undefined || notes.length === 0) return [];
	const current  = notes.filter(n => n.orphaned !== true && n.replacedBy === undefined);
	const removed  = notes.filter(n => n.orphaned === true);
	const out = ['Approved definition notes (they reword or retire Define items; the note, not the original text, is current):'];
	for (const n of current) {
		// each earlier note on the item is shown beside it, with its own wording and reason
		const earlier = notes.filter(e => e.orphaned !== true && e.replacedBy === n.amendmentId).map(itemNoteOf);
		out.push(`- ${targetLabel(n.target)}: original "${n.originalText}". ${noteLine(n, earlier)}`);
	}
	if (removed.length > 0) {
		out.push('', 'Notes on items no longer in the Define (listed apart, never attached to another item):');
		for (const n of removed) out.push(`- ${targetLabel(n.target)}: ${noteLine(n, [])}${replacedByText(n)}`);
	}
	out.push('');
	return out;
}
