/**
 * Story E20261015067b05b6:S001 — the steering text tells the controller to declare, with
 * insrc_present, the documents it asks the user to review, before it asks for approval.
 *
 * Run: npx tsx --test src/mcp/__tests__/present-steering.test.ts
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { readWorkflowGuide } from '../../daemon/guide-sections.js';
import { readSteeringBlock, stripGuideSections } from '../../daemon/steering-inject.js';

const HERE = dirname(fileURLToPath(import.meta.url));
/** One line, single spaces: the texts are hard-wrapped, the claims are not. */
const flat = (s: string): string => s.replace(/\s+/g, ' ');

test('the steering block, the steering template and the guide tell the controller to call insrc_present before it asks for approval', () => {
	const block = flat(readSteeringBlock());

	// The approval discipline: declare first, then present and ask; the path goes in the message too.
	const discipline = block.slice(block.indexOf('### Approval discipline'));
	const declare = discipline.indexOf('insrc_present({ documents: [...] })');
	assert.ok(declare > 0, 'the approval discipline names the call');
	assert.ok(declare < discipline.indexOf('PRESENT a concise summary'), 'declare comes before presenting and asking');
	assert.ok(declare < discipline.indexOf('insrc_workflow_approve'), 'and before the approval');
	assert.match(discipline, /give the document's path in your message too/);
	assert.match(discipline, /does not work out what to open from tool output/);
	assert.match(discipline, /`notPending`/);


	// The guide sections that end in an approval carry it too.
	const review = flat(readWorkflowGuide(readSteeringBlock(), 'review') ?? '');
	assert.match(review, /being rewritten/);
	assert.match(review, /explicit human approval/);
	assert.doesNotMatch(review, /phase:'start'/);
	const build = flat(readWorkflowGuide(readSteeringBlock(), 'build') ?? '');
	assert.match(build, /DECLARE the BUILD with `insrc_present`/);
	assert.match(build, /no automated review or CR is required/);

	// The injected skeleton keeps the discipline (it is not inside a guide section) and the catalog row.
	const skeleton = flat(stripGuideSections(readSteeringBlock()));
	assert.match(skeleton, /first DECLARE what you are about to show/);
	assert.match(skeleton, /\| `insrc_present` \|/);

	// The steering template only points at the block: it carries no approval text to contradict it.
	const template = flat(readFileSync(join(HERE, '../steering-template.md'), 'utf8'));
	assert.ok(!/pendingApproval|artifactPath/.test(template), 'the template holds no approval text of its own');
});

test('tool-surface golden: insrc_workflow_end, insrc_workflow_resume and approve\'s defer are present, and no tool description names `insrc workflow approve`, `amend` or `chain`', () => {
	const golden = JSON.parse(readFileSync(join(HERE, 'fixtures', 'tool-surface.golden.json'), 'utf8')) as { name: string; description?: string; inputSchema: { properties?: Record<string, unknown>; required?: string[] } }[];
	const tool = (name: string) => golden.find(t => t.name === name);
	assert.ok(tool('insrc_workflow_end'), 'insrc_workflow_end is registered');
	assert.ok(tool('insrc_workflow_resume'), 'insrc_workflow_resume is registered');
	assert.ok(tool('insrc_workflow_end')!.inputSchema.required?.includes('expectedHeadHash'));
	assert.ok(tool('insrc_workflow_resume')!.inputSchema.required?.includes('expectedHeadHash'));
	assert.ok('defer' in (tool('insrc_workflow_approve')!.inputSchema.properties ?? {}), 'approve takes defer');
	for (const t of golden) {
		assert.doesNotMatch(t.description ?? '', /insrc workflow (approve|amend|chain)/, `${t.name} names a CLI command that no longer exists`);
	}
	const step = tool('insrc_workflow_step')!.description ?? '';
	for (const name of ['insrc_present', 'insrc_workflow_approve', 'insrc_workflow_end', 'insrc_workflow_resume', 'insrc_guide']) {
		assert.ok(step.includes(name), `insrc_workflow_step names ${name}`);
	}
});

test('tool-surface golden snapshot lists insrc_workflow_revise', () => {
	const golden = JSON.parse(readFileSync(join(HERE, 'fixtures', 'tool-surface.golden.json'), 'utf8')) as { name: string; description?: string; inputSchema: { required?: string[] } }[];
	const revise = golden.find(t => t.name === 'insrc_workflow_revise');
	assert.ok(revise, 'insrc_workflow_revise is registered');
	for (const field of ['artifactPath', 'body', 'reason', 'expectedHeadHash']) assert.ok(revise.inputSchema.required?.includes(field), `${field} is required`);
	assert.match(revise.description ?? '', /insrc_present/);
	assert.match(revise.description ?? '', /NEVER approves/);
	assert.match(readSteeringBlock(), /\| `insrc_workflow_revise` \|/, 'the steering catalog lists it');
});

test('steering catalog lists every registered insrc_* tool', () => {
	// Story e1bfe4a4 s3: the catalog in the steering block and in the checked-in CLAUDE.md / AGENTS.md copies has
	// one row per tool on the recorded MCP surface (the golden), so a new tool such as insrc_workflow_ack_drift
	// cannot ship without its row.
	const golden = JSON.parse(readFileSync(join(HERE, 'fixtures', 'tool-surface.golden.json'), 'utf8')) as { name: string }[];
	const names = golden.map(t => t.name);
	assert.ok(names.includes('insrc_workflow_ack_drift'), 'the golden lists insrc_workflow_ack_drift');
	const sources: Record<string, string> = {
		'steering block': stripGuideSections(readSteeringBlock()),
		'CLAUDE.md': readFileSync(join(HERE, '../../../CLAUDE.md'), 'utf8'),
		'AGENTS.md': readFileSync(join(HERE, '../../../AGENTS.md'), 'utf8'),
	};
	for (const [where, text] of Object.entries(sources)) {
		const missing = names.filter(n => !text.includes(`| \`${n}\` |`));
		assert.deepEqual(missing, [], `${where} catalog lists every registered tool`);
	}
});
