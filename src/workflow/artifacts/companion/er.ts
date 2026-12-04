/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * sc4 (S003) — the authored ErDefinition body element + its deterministic
 * validation/visualization.
 *
 * The ErDefinition is a LinkML-metamodel-shaped SUBSET (the stakeholder-directed
 * source of truth): `classes` (entities) whose slots are SlotDefinitions with
 * LinkML cardinality (required/multivalued/minimum_cardinality/maximum_cardinality)
 * and a `range` (a scalar type → attribute; another class → relationship). The
 * JSON element is validated (against the vendored metamodel via ajv) and
 * visualized (erDefinitionToIr → docgen assembleShell); the companion is DERIVED
 * from it, never the reverse. Validation runs against the JSON element ONLY — it
 * never reads a rendered companion file (stakeholder direction; k2).
 *
 * This module is deterministic + provider-free: the content-gate (assess.ts) is
 * the only added provider call in the S003 pipeline.
 */

import type { DocumentIR, IrEdge, IrNode, IrSection } from '../../../docgen/types.js';
import type { DimensionFinding } from '../../review-history/code-review/types.js';
import type { FunctionalDefinition } from '../functional-definition.js';
import { validateAgainstSchema } from '../../../agent/providers/structured-output.js';
import { loadLinkmlMetamodelSchema } from './metamodel.js';
import { MermaidIds, mermaidLabel, mermaidToken } from './mermaid-text.js';
import type { CompanionPageContent, DescriptionBlock, DescriptionCell } from './shell.js';
import { completenessFindings, described } from './completeness.js';

// ---------------------------------------------------------------------------
// t1 — ErDefinition (LinkML subset) types
// ---------------------------------------------------------------------------

/** One slot of an ER class — a LinkML SlotDefinition subset. */
export interface ErSlot {
	/** What this slot holds, shown in the companion page's description table. Optional. */
	readonly description?:         string | undefined;
	/** The slot type: a scalar type name (attribute) or a class name (relationship). */
	readonly range?:               string | undefined;
	readonly required?:            boolean | undefined;
	readonly multivalued?:         boolean | undefined;
	readonly minimum_cardinality?: number | undefined;
	readonly maximum_cardinality?: number | undefined;
	/** LinkML `identifier`: this slot uniquely identifies an instance. */
	readonly identifier?:          boolean | undefined;
}

/** One ER class (entity) — a LinkML ClassDefinition subset. */
export interface ErClass {
	/** What this entity represents, shown in the companion page's description table. Optional. */
	readonly description?: string | undefined;
	readonly attributes?: Record<string, ErSlot> | undefined;
}

/** The authored ER data model — the source of truth for the ER companion. */
export interface ErDefinition {
	readonly id?:        string | undefined;
	/** A short narrative of what this visual shows, rendered above it on the companion page. Optional: a missing one is a LOW completeness finding at code review. */
	readonly narrative?: string | undefined;
	readonly classes:    Record<string, ErClass>;
}

/** Thrown by erDefinitionToIr when a class-ranged slot names a class absent from
 *  `classes` (referential integrity) — defense-in-depth after validateErDefinition. */
export class ErDefinitionError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ErDefinitionError';
	}
}

/** The LinkML built-in scalar types a slot `range` may name to be an ATTRIBUTE.
 *  A range that is neither one of these nor a defined class is a dangling
 *  relationship reference (a referential-integrity breach). */
const LINKML_SCALAR_TYPES: ReadonlySet<string> = new Set<string>([
	'string', 'integer', 'boolean', 'float', 'double', 'decimal',
	'time', 'date', 'datetime', 'date_or_datetime',
	'uri', 'uriorcurie', 'curie', 'ncname', 'objectidentifier', 'nodeidentifier',
	'jsonpointer', 'jsonpath', 'sparqlpath',
]);

// ---------------------------------------------------------------------------
// t4 — validateErDefinition (JSON element only; never the rendered doc)
// ---------------------------------------------------------------------------

const DIMENSION = 'diagram' as const;

/** A structural view of a validated ErDefinition for the referential/FR passes. */
interface ErView {
	readonly classes: Record<string, ErClass>;
}

/**
 * Validate the authored ErDefinition JSON element. Three layers, all deterministic
 * and provider-free, operating on the JSON element ONLY (never the rendered file):
 *
 *   1. LinkML-metamodel schema validity via ajv against the vendored metamodel.
 *   2. Referential integrity: every class-ranged slot's range resolves to a
 *      defined class; a range that is neither a known scalar nor a defined class
 *      is a dangling relationship reference (HIGH breach). Missing identifiers are
 *      surfaced as a soft LOW observation.
 *   3. FR/data-model consistency (only when `fnDef` supplied): the entities should
 *      relate to the declared functional requirements.
 *
 * Returns an EMPTY array when sound. A schema/referential violation is a HIGH
 * 'breach' finding that folds to `block` through the un-forked verdict/enforce
 * gate (ac3/k4).
 */
export function validateErDefinition(erDef: unknown, fnDef?: FunctionalDefinition): readonly DimensionFinding[] {
	const findings: DimensionFinding[] = [];

	// (1) LinkML metamodel schema validity.
	let schema;
	try {
		schema = loadLinkmlMetamodelSchema();
	} catch (err) {
		return [breach('erDefinition', `LinkML metamodel schema asset unavailable: ${(err as Error).message}`)];
	}
	const validated = validateAgainstSchema<ErView>(schema, erDef);
	if (!validated.ok) {
		for (const e of validated.errors) findings.push(breach('erDefinition', `LinkML metamodel violation: ${e}`));
		// A schema-invalid element cannot be safely walked for referential integrity.
		return findings;
	}
	const view = validated.value;

	// (2) Referential integrity + identifiers.
	const classNames = new Set(Object.keys(view.classes));
	for (const [className, cls] of Object.entries(view.classes)) {
		const attrs = cls.attributes ?? {};
		let hasIdentifier = false;
		for (const [slotName, slot] of Object.entries(attrs)) {
			if (slot.identifier === true) hasIdentifier = true;
			const range = slot.range;
			if (range === undefined || range.length === 0) continue;          // untyped slot — nothing to resolve
			if (classNames.has(range)) continue;                              // relationship → resolves
			if (LINKML_SCALAR_TYPES.has(range)) continue;                     // scalar → attribute
			findings.push(breach(
				`erDefinition:classes.${className}.attributes.${slotName}`,
				`slot '${slotName}' on class '${className}' has range '${range}', which is neither a LinkML scalar type nor a defined class (dangling relationship reference)`,
			));
		}
		if (!hasIdentifier) {
			findings.push(observation(
				`erDefinition:classes.${className}`,
				`class '${className}' declares no identifier slot (identifier:true) — the entity has no primary key`,
			));
		}
	}

	// (3) FR/data-model consistency — only when a FunctionalDefinition is supplied.
	if (fnDef !== undefined && fnDef.requirements.length > 0 && classNames.size > 0) {
		const frText = fnDef.requirements.map(r => `${r.statement} ${r.rationale ?? ''}`).join(' ').toLowerCase();
		const anyClassMentioned = [...classNames].some(name => mentions(frText, name));
		if (!anyClassMentioned) {
			findings.push({
				dimension: DIMENSION,
				severity:  'MED',
				location:  'erDefinition:classes',
				message:   `none of the ER entities (${[...classNames].join(', ')}) is referenced by any functional requirement — the data model and the FRs appear inconsistent`,
				confidence: 'observation',
			});
		}
	}

	return findings;
}

/** Whether `haystack` (lowercased) mentions `name` as a whole word (case-insensitive). */
function mentions(haystackLower: string, name: string): boolean {
	const n = name.toLowerCase();
	const i = haystackLower.indexOf(n);
	if (i < 0) return false;
	const before = i === 0 ? '' : haystackLower[i - 1]!;
	const after  = i + n.length >= haystackLower.length ? '' : haystackLower[i + n.length]!;
	const isWordChar = (c: string): boolean => /[a-z0-9]/.test(c);
	return !isWordChar(before) && !isWordChar(after);
}

/** A HIGH 'breach' diagram finding. */
function breach(location: string, message: string): DimensionFinding {
	return { dimension: DIMENSION, severity: 'HIGH', location, message, confidence: 'breach' };
}

/** A LOW 'observation' diagram finding (never blocks/warns). */
function observation(location: string, message: string): DimensionFinding {
	return { dimension: DIMENSION, severity: 'LOW', location, message, confidence: 'observation' };
}

// ---------------------------------------------------------------------------
// t5 — erDefinitionToIr (deterministic; feeds docgen assembleShell)
// ---------------------------------------------------------------------------

/** The docType stamped on the ER IR. Not a registered extractor docType — it is
 *  consumed only by assembleShell's mermaid emitter, which renders any non
 *  call-sequence / component-dependency docType as a classDiagram. */
export const ER_DOC_TYPE = 'er';

/** Compute a deterministic crow's-foot cardinality token for a relationship slot
 *  from its LinkML cardinality. `lower` is 'one' when the slot is required
 *  (min >= 1), else 'zero'; `upper` is 'many' when multivalued / max > 1, else 'one'. */
export function crowsFootToken(slot: ErSlot): string {
	const min = slot.minimum_cardinality ?? (slot.required === true ? 1 : 0);
	const maxRaw = slot.maximum_cardinality ?? (slot.multivalued === true ? Number.POSITIVE_INFINITY : 1);
	const lower = min >= 1 ? 'one' : 'zero';
	const upper = maxRaw === Number.POSITIVE_INFINITY || maxRaw > 1 ? 'many' : 'one';
	return `${lower}-to-${upper}`;
}

/**
 * Derive the reader-facing narrated sections for an ER companion (S001):
 * a Purpose section, a per-class Fields & schema section (each attribute's
 * range + identifier/required/multivalued flags, each relationship's crow's-foot
 * cardinality), and a Legend. Read-only over the SAME parse the diagram uses; it
 * does not mutate `erDef`. For an empty-but-valid model the Fields section is
 * omitted (Purpose + Legend only). The band renderer escapes all this text.
 */
function erNarratedSections(erDef: ErDefinition): IrSection[] {
	const classNames = new Set(Object.keys(erDef.classes));
	const sorted = [...classNames].sort();
	const entityWord = sorted.length === 1 ? 'entity' : 'entities';
	const sections: IrSection[] = [{
		id:    'purpose',
		title: 'Purpose',
		narrativeText:
			`This entity-relationship diagram shows the data model as ${sorted.length} ${entityWord}` +
			`${sorted.length > 0 ? ` (${sorted.join(', ')})` : ''} and the relationships between them. ` +
			`Each box is a class; its scalar slots are listed as attributes and each class-ranged slot is ` +
			`drawn as a crow's-foot relationship. Use it to understand the persisted shape without opening the source document.`,
	}];

	const perClass: string[] = [];
	for (const className of sorted) {
		const attrs = erDef.classes[className]?.attributes ?? {};
		const lines: string[] = [];
		for (const slotName of Object.keys(attrs).sort()) {
			const slot = attrs[slotName]!;
			const range = slot.range;
			if (range !== undefined && range.length > 0 && classNames.has(range)) {
				lines.push(`  • ${slotName} → ${range} (relationship, ${crowsFootToken(slot)})`);
				continue;
			}
			const flags: string[] = [];
			if (slot.identifier === true) flags.push('identifier');
			if (slot.required === true) flags.push('required');
			if (slot.multivalued === true) flags.push('multivalued');
			const typ = range !== undefined && range.length > 0 ? range : 'untyped';
			lines.push(`  • ${slotName}: ${typ}${flags.length > 0 ? ` (${flags.join(', ')})` : ''}`);
		}
		perClass.push(lines.length > 0 ? `${className}\n${lines.join('\n')}` : `${className}\n  (no attributes)`);
	}
	if (perClass.length > 0) {
		sections.push({ id: 'fields', title: 'Fields & schema', narrativeText: perClass.join('\n\n') });
	}

	sections.push({
		id:    'legend',
		title: 'Legend',
		narrativeText:
			`identifier — the slot that uniquely identifies an instance (primary key).\n` +
			`required — the slot must be present on every instance.\n` +
			`multivalued — the slot may hold more than one value.\n` +
			`Crow's-foot cardinality (on relationships) reads "lower-to-upper": one-to-one, one-to-many, ` +
			`zero-to-one or zero-to-many, derived from each slot's required/multivalued cardinality.`,
	});
	return sections;
}

/**
 * Not used by finalize any more (LLD-d9f85b3c S001/t8: companions render through
 * shell.ts). KEPT because the VS Code plugin's document review panel derives the
 * same diagram client-side, and its parity tests use this as the reference the
 * client must match (vscode-plugin/src/chat/__tests__/docs-review-panel.test.ts).
 *
 * Transform an ErDefinition into a docgen DocumentIR: each class → an entity
 * IrNode (its scalar-range slots folded into the label as attributes), each
 * class-ranged slot → a relationship IrEdge whose id encodes the crow's-foot
 * cardinality. Pure + deterministic: class + slot iteration is sorted, so the same
 * erDef always yields byte-identical IR (no graph, no provider).
 *
 * @throws ErDefinitionError when a class-ranged slot names a class absent from
 *   `classes` (referential integrity — should have been caught by
 *   validateErDefinition; enforced here as defense-in-depth).
 */
export function erDefinitionToIr(erDef: ErDefinition): DocumentIR {
	const classNames = new Set(Object.keys(erDef.classes));
	const nodes: IrNode[] = [];
	const edges: IrEdge[] = [];

	for (const className of [...classNames].sort()) {
		const cls = erDef.classes[className] ?? {};
		const attrs = cls.attributes ?? {};
		const attributeNames: string[] = [];
		const relationSlots: { readonly slotName: string; readonly range: string; readonly slot: ErSlot }[] = [];

		for (const slotName of Object.keys(attrs).sort()) {
			const slot = attrs[slotName]!;
			const range = slot.range;
			if (range !== undefined && range.length > 0 && classNames.has(range)) {
				relationSlots.push({ slotName, range, slot });
				continue;
			}
			if (range !== undefined && range.length > 0 && !LINKML_SCALAR_TYPES.has(range)) {
				// Not a scalar and not a defined class → a dangling relationship reference.
				throw new ErDefinitionError(
					`erDefinitionToIr: slot '${slotName}' on class '${className}' has range '${range}', ` +
					`which names no defined class and no known scalar type`,
				);
			}
			attributeNames.push(range !== undefined && range.length > 0 ? `${slotName}: ${range}` : slotName);
		}

		nodes.push({
			id:    className,
			label: attributeNames.length > 0 ? `${className} (${attributeNames.join(', ')})` : className,
			kind:  'entity',
		});

		for (const { slotName, range, slot } of relationSlots) {
			edges.push({
				id:   `${className}.${slotName}->${range}:${crowsFootToken(slot)}`,
				from: className,
				to:   range,
				kind: 'relation',
			});
		}
	}

	return {
		docType:             ER_DOC_TYPE,
		scopeDescription:    erDef.id !== undefined && erDef.id.length > 0 ? `ER model: ${erDef.id}` : 'ER model',
		derived:             { nodes, edges },
		narrated:            { sections: erNarratedSections(erDef) },
		generatedAtRevision: 'authored-er',
	};
}

// ---------------------------------------------------------------------------
// LLD-d9f85b3c S001/t5 — the ER companion page content
// ---------------------------------------------------------------------------

/** The kind badge on an ER companion page. */
export const ER_KIND_LABEL = 'Entity-relationship model';

/** The right-hand end of a relationship line, how many targets one owner has: one or more,
 *  none or more, exactly one, or none or one. */
function erTargetCardinality(slot: ErSlot): string {
	const token = crowsFootToken(slot);
	if (token.endsWith('-to-many')) return token === 'one-to-many' ? '|{' : 'o{';
	return token === 'one-to-one' ? '||' : 'o|';
}

/** The left-hand end: none or more, because a slot says nothing about how many owners may point
 *  at one target, and a line cannot be drawn without a mark. */
const ER_OWNER_CARDINALITY = '}o';

/**
 * Build the ER companion page from its definition: an erDiagram with each
 * entity's scalar columns (multi-valued ones typed `<type>_list`, identifiers
 * marked PK) and one labelled line per class-ranged slot, plus an entities table
 * and one columns table per entity. Pure: the same definition always gives the
 * same page.
 */
export function erDefinitionToPage(erDef: ErDefinition, title: string): CompanionPageContent {
	const classes = Object.entries(erDef.classes ?? {});
	const isClass = (range: string | undefined): range is string => range !== undefined && Object.prototype.hasOwnProperty.call(erDef.classes ?? {}, range);
	const ids = new MermaidIds('Entity');
	for (const [name] of classes) ids.id(name);

	const lines = ['erDiagram'];
	for (const [name, cls] of classes) {
		const id = ids.id(name);
		lines.push(ids.renamed(name) ? `  ${id}["${mermaidLabel(name)}"] {` : `  ${id} {`);
		const attrIds = new MermaidIds('field');
		for (const [slotName, slot] of Object.entries(cls.attributes ?? {})) {
			if (isClass(slot.range)) continue;
			const type = `${mermaidToken(slot.range ?? 'string', 'string')}${slot.multivalued === true ? '_list' : ''}`;
			const key = slot.identifier === true ? ' PK' : '';
			const comment = attrIds.renamed(slotName) ? ` "${mermaidLabel(slotName)}"` : '';
			lines.push(`    ${type} ${attrIds.id(slotName)}${key}${comment}`);
		}
		lines.push('  }');
	}
	for (const [name, cls] of classes) {
		for (const [slotName, slot] of Object.entries(cls.attributes ?? {})) {
			if (!isClass(slot.range)) continue;
			lines.push(`  ${ids.id(name)} ${ER_OWNER_CARDINALITY}--${erTargetCardinality(slot)} ${ids.id(slot.range)} : "${mermaidLabel(slotName)}"`);
		}
	}

	let columnCount = 0;
	const entityRows: DescriptionCell[][] = [];
	const columnBlocks: DescriptionBlock[] = [];
	for (const [name, cls] of classes) {
		const slots = Object.entries(cls.attributes ?? {});
		columnCount += slots.length;
		const pk = slots.filter(([, s]) => s.identifier === true).map(([n]) => n);
		const rels = slots.filter(([, s]) => isClass(s.range)).map(([n, s]) => `${n} → ${s.range}`);
		entityRows.push([name, cls.description ?? null, pk.length > 0 ? pk.join(', ') : null, rels.length > 0 ? rels.join(', ') : null]);
		const rows: DescriptionCell[][] = slots.length === 0
			? [['No columns', null, null, null, null, null]]
			: slots.map(([slotName, s]) => [
				slotName,
				s.range ?? 'string',
				s.required === true ? 'yes' : 'no',
				s.multivalued === true ? 'yes' : 'no',
				s.identifier === true ? { tag: 'pk', text: 'PK' } : isClass(s.range) ? { tag: 'fk', text: 'FK' } : null,
				s.description ?? null,
			]);
		columnBlocks.push({ heading: name, columns: ['Column', 'Type', 'Required', 'Multi-valued', 'Key', 'Description'], rows });
	}
	return {
		title,
		kindLabel: ER_KIND_LABEL,
		...(erDef.narrative !== undefined ? { narrative: erDef.narrative } : {}),
		visual: { kind: 'mermaid', source: lines.join('\n') },
		description: [
			{
				heading: 'Entities',
				lead: `${classes.length} ${classes.length === 1 ? 'entity' : 'entities'}, ${columnCount} ${columnCount === 1 ? 'column' : 'columns'}. `
					+ 'Relationships are listed against the owning entity.',
				columns: ['Entity', 'Description', 'Key', 'Relationships'],
				rows: entityRows,
			},
			...columnBlocks,
		],
	};
}

/** LLD-d9f85b3c S001/t9: LOW findings for a missing narrative and for entities
 *  and columns with no description. Never part of validateErDefinition. */
export function erCompletenessFindings(erDef: ErDefinition): readonly DimensionFinding[] {
	const undescribed: string[] = [];
	for (const [name, cls] of Object.entries(erDef.classes ?? {})) {
		if (!described(cls.description)) undescribed.push(`entity ${name}`);
		for (const [slot, s] of Object.entries(cls.attributes ?? {})) {
			if (!described(s.description)) undescribed.push(`${name}.${slot}`);
		}
	}
	return completenessFindings('diagram', 'erDefinition', described(erDef.narrative), undescribed);
}
