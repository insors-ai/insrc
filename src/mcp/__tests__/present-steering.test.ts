/**
 * Story E20261015067b05b6:S001 — the steering text tells the controller to declare, with
 * insrc_present, the documents it asks the user to review, before it asks for approval.
 *
 * Run: npx tsx --test src/mcp/__tests__/present-steering.test.ts
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { readWorkflowGuide } from '../../daemon/guide-sections.js';
import { daemonAcceptsAnalyzeRequest, gateRequestGuidance, readSteeringBlock, stripGuideSections } from '../../daemon/steering-inject.js';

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

test('the steering block tells a CLI agent to declare its invoker and mode, and to follow each presentationHint (make-insrc-present-host-independent-cli)', () => {
	const block = flat(readSteeringBlock());

	// The catalog row: a CLI agent declares invoker + mode and presents per the returned hint.
	assert.match(
		block,
		/A CLI agent declares its `invoker` \(`cli-claude` \/ `cli-codex` \/ `cli-vibe`\) and `mode` \(`desktop` \/ `remote`\) and presents each entry per its `presentationHint`/,
	);

	// The approval discipline: the declaration travels in the same insrc_present call.
	const discipline = block.slice(block.indexOf('### Approval discipline'));
	assert.match(discipline, /A CLI agent must declare its `invoker` and `mode` in the same call/);

	// The presentation rules: each of the three hints carries its own rule, with the
	// mode associations (desktop browser vs remote SSH conversation).
	const rules = block.slice(block.indexOf('In a CLI session'));
	assert.ok(rules.indexOf('presentationHint') > 0, 'the CLI presentation rules are present');
	assert.match(rules, /`browser` — the document is an HTML artifact/);
	assert.match(rules, /open it in the detected default browser/);
	assert.match(rules, /Markdown artifacts also route here in `desktop` mode/);
	assert.match(rules, /suggest a Markdown-viewer browser extension for the detected browser type/);
	assert.match(rules, /never build or inline a renderer/);
	assert.match(rules, /`conversation` — present the complete document inside the conversation in bounded sections/);
	assert.match(rules, /the host terminal's native markdown rendering is the viewer/);
	assert.match(rules, /Use this for Markdown in `remote` \(SSH\) mode/);
	assert.match(rules, /`path-only` — no handler matched/);
	assert.match(rules, /print the full absolute path and nothing else/);

	// Resolving a hint is never approval — the gate stays insrc_workflow_approve.
	const neverApproval = rules.indexOf('Resolving a presentation hint is never approval');
	assert.ok(neverApproval > 0, 'the never-approval rule is stated');
	assert.match(rules, /only through `insrc_workflow_approve` on the user's explicit in-chat yes/);

	// The injected skeleton keeps the CLI rules too (they live outside the guide sections).
	const skeleton = flat(stripGuideSections(readSteeringBlock()));
	assert.match(skeleton, /In a CLI session \(`invoker` `cli-claude` \/ `cli-codex` \/ `cli-vibe`\)/);
	assert.match(skeleton, /Resolving a presentation hint is never approval/);
});

test('every mirrored steering copy carries the same CLI presentation rules (AGENTS.md and both IDE plugin assets)', () => {
	const canonical = readSteeringBlock().trim();

	// AGENTS.md: the injected skeleton, derived from the canonical block by the
	// daemon's own transform — the whole marked region must match it exactly.
	const agents = readFileSync(join(HERE, '../../../AGENTS.md'), 'utf8');
	const s = agents.indexOf('<!-- insrc:steering:start -->');
	const e = agents.indexOf('<!-- insrc:steering:end -->');
	assert.ok(s > -1 && e > s, 'AGENTS.md carries the steering markers');
	const injected = stripGuideSections(gateRequestGuidance(canonical, daemonAcceptsAnalyzeRequest())).trim();
	assert.equal(agents.slice(s, e).trim(), '<!-- insrc:steering:start -->\n' + injected, 'the AGENTS.md steering region is the injected skeleton of the canonical block');
	const agentsRegion = flat(agents.slice(s, e));
	for (const rule of [
		'A CLI agent must declare its `invoker` and `mode` in the same call',
		'`browser` — the document is an HTML artifact',
		'open it in the detected default browser',
		'suggest a Markdown-viewer browser extension for the detected browser type',
		'`conversation` — present the complete document inside the conversation in bounded sections',
		'`path-only` — no handler matched',
		'Resolving a presentation hint is never approval',
	]) {
		assert.ok(agentsRegion.includes(rule), `AGENTS.md carries: ${rule}`);
	}

	// The plugin asset copies are full copies of the canonical block (regenerated
	// by scripts/sync-client-runtime-assets.mjs / the gradle bundle task, so they
	// may be absent on a fresh clone — but a copy that exists must be current).
	const mirrors = [
		'../../../vscode-plugin/assets/steering-block.md',
		'../../../jetbrains-plugin/build/resources/main/insrc/steering-block.md',
	];
	for (const rel of mirrors) {
		const path = join(HERE, rel);
		if (!existsSync(path)) continue; // a not-yet-generated build asset, not a stale mirror
		assert.equal(readFileSync(path, 'utf8').trim(), canonical, `${rel} is the canonical steering block`);
	}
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
