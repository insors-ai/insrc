/**
 * Story e1bfe4a4e63b6e95/s6, task t4: the workflow.proposeDefinitionNote daemon call. It sits behind the repo gate, forwards
 * each coded refusal of proposeDefinitionAmendment, and writes a pending AMD that insrc_present lists as presented.
 * Real store in a temporary home, like repo-gate-dispatch.test.ts.
 * Run: npm test -- src/daemon/__tests__/workflow-definition-note.test.ts
 */

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createConnection, createServer } from 'node:net';
import type { Server, Socket } from 'node:net';
import { mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOME = mkdtempSync(join(tmpdir(), 'insrc-defnote-home-'));
process.env['HOME'] = HOME;

const { closeGraphStore, declareLiveStoreOwner } = await import('../../db/graph/store.js');
const { closeLanceConn } = await import('../../db/lance/conn.js');
const { getDb } = await import('../../db/client.js');
const { addRepo } = await import('../../db/repos.js');
const { buildHandlerRuntime } = await import('../handler-runtime.js');
const { FILE_MODIFYING_METHODS } = await import('../repo-call-gate.js');
const { RPC_AUDIT } = await import('../repo-call-audit.js');
const { methodClasses } = await import('../threads/method-class.js');
const { handleWorkflowPending } = await import('../../workflow/pending.js');
const { writeRepoSchema } = await import('../../workflow/artifact-core/repo-schema.js');
const { readAmendment } = await import('../../workflow/amendments/store.js');
const { seedDefineRepo } = await import('../../workflow/amendments/__tests__/define-fixture.js');
const { handleInsrcPresent } = await import('../../mcp/server.js');
await import('../../workflow/__tests__/helpers/converted-repos.js');

const HASH = 'b4c5d6e7f8a9b0c1';
let repo: string;
const unregistered = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-defnote-unregistered-')));
let runtime: ReturnType<typeof buildHandlerRuntime>;
type Call = (p: unknown) => Promise<Record<string, unknown>>;
const call = (): Call => runtime.rpcHandlers['workflow.proposeDefinitionNote'] as Call;
const amdFiles = (r: string): string[] => readdirSync(join(r, '.insrc', 'artifacts')).filter(n => n.startsWith('AMD-'));
const note = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
	repo, epicHash: HASH,
	target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' },
	effect: { kind: 'replaced', text: 'Reworded criterion' },
	reason: 'The criterion was ambiguous',
	...extra,
});

before(async () => {
	declareLiveStoreOwner();
	repo = realpathSync(seedDefineRepo(HASH, true));
	writeRepoSchema(repo, { version: 2 });
	const db = await getDb();
	await addRepo(db, { path: repo, name: 'defnote', addedAt: '2026-12-29T00:00:00.000Z', status: 'ready' });
	runtime = buildHandlerRuntime({
		db, configStore: {} as never, queue: { enqueue: () => {}, codeIndexWorkFor: () => ({ inFlight: false, pending: 0 }) } as never, indexer: {} as never,
		startedAt: Date.now(), shutdown: () => {}, attachedClients: () => [], understandingService: () => undefined,
	});
});
after(async () => {
	await closeGraphStore(); await closeLanceConn();
	rmSync(HOME, { recursive: true, force: true }); rmSync(repo, { recursive: true, force: true }); rmSync(unregistered, { recursive: true, force: true });
});

test('workflow.proposeDefinitionNote is registered, audited as modifying and refuses a missing or unregistered repo', async () => {
	const row = RPC_AUDIT['workflow.proposeDefinitionNote'];
	assert.deepEqual({ kind: row?.kind, repoParam: row?.repoParam, pathParams: row?.pathParams }, { kind: 'modifying', repoParam: 'repo', pathParams: [] });
	assert.ok('workflow.proposeDefinitionNote' in FILE_MODIFYING_METHODS, 'behind the repo gate');
	assert.equal(methodClasses.classOf('workflow.proposeDefinitionNote'), 'session');
	const missing = await call()({ ...note(), repo: undefined });
	assert.equal(missing['code'], 'repo-missing');
	const notRegistered = await call()({ ...note(), repo: unregistered });
	assert.equal(notRegistered['code'], 'repo-not-registered');
	assert.deepEqual(amdFiles(repo), [], 'no refusal writes an AMD');
});

test('workflow.proposeDefinitionNote forwards each coded refusal and writes nothing', async () => {
	const absent = await call()(note({ target: { kind: 'criterion', storyId: 's1', criterionId: 'ac9' } }));
	assert.equal(absent['error'], 'definition-target-absent');
	assert.match(String(absent['detail']), /ac9/);
	const noDef = await call()(note({ epicHash: 'c0ffeec0ffeec0ff' }));
	assert.equal(noDef['error'], 'definition-not-approved');
	const badTarget = await call()(note({ target: { kind: 'story' } }));
	assert.equal(badTarget['error'], 'invalid-definition-note');
	const badEffect = await call()(note({ effect: 'retire' }));
	assert.equal(badEffect['error'], 'invalid-definition-note');
	const blankReason = await call()(note({ reason: '  ' }));
	assert.equal(blankReason['error'], 'invalid-definition-note');
	assert.deepEqual(amdFiles(repo), []);
});

/** A daemon stand-in for insrc_present's pending read: answers workflow.pending with the real pending list. */
async function pendingDaemon(): Promise<{ connect: () => Socket; close: () => Promise<void> }> {
	const path = join(tmpdir(), `insrc-defnote-${process.pid}-${Math.random().toString(36).slice(2, 8)}.sock`);
	const server: Server = createServer((socket) => {
		let buffer = '';
		socket.on('data', (chunk: Buffer) => {
			buffer += chunk.toString();
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';
			for (const line of lines) {
				if (!line.trim()) continue;
				const req = JSON.parse(line) as { id: number; method: string };
				const result = req.method === 'workflow.pending' ? handleWorkflowPending({ repo }, undefined) : { error: `unexpected ${req.method}` };
				socket.write(JSON.stringify({ id: req.id, result }) + '\n');
			}
		});
		socket.on('error', () => { /* client vanished */ });
	});
	await new Promise<void>((res) => server.listen(path, () => res()));
	return { connect: () => createConnection(path), close: () => new Promise<void>((res) => { server.close(() => { try { rmSync(path); } catch { /* ignore */ } res(); }); }) };
}

test('workflow.proposeDefinitionNote writes one pending AMD that insrc_present lists as presented', async () => {
	const out = await call()(note({ decidingRecord: `DEF-${HASH}` }));
	const id = out['amendmentId'];
	assert.equal(typeof id, 'string', JSON.stringify(out));
	assert.deepEqual(amdFiles(repo).filter(n => n.endsWith('.json')), [`${String(id)}.json`]);
	const rec = readAmendment(repo, String(id));
	assert.equal(rec.status, 'pending', 'proposing never approves');
	assert.equal(rec.amendment.type, 'definition.supersede');
	assert.equal(rec.hldBaseRunId, '');
	const daemon = await pendingDaemon();
	try {
		const presented = await handleInsrcPresent({ documents: [String(id)] }, { connect: daemon.connect, resolveRepo: async () => repo });
		assert.ok(!presented.isError, presented.content[0]!.text);
		const answer = JSON.parse(presented.content[0]!.text) as { presented: string[]; notPending: string[] };
		assert.deepEqual(answer.presented, [id]);
		assert.deepEqual(answer.notPending, []);
	} finally { await daemon.close(); }
});

// --- t7: approving a note through the approve pipeline ---------------------------------------------------------

const { approveArtifactByJsonPath } = await import('../../workflow/gates.js');
const { _setCheckInCommitForTests, commitApprovedArtifacts } = await import('../approve-pipeline.js');
const { createRepoLifecycle } = await import('../../workflow/artifact-core/repo-lifecycle.js');
const { amendmentPath, proposeAmendment } = await import('../../workflow/amendments/store.js');
const { scanLldStaleness } = await import('../../workflow/amendments/staleness.js');
const { readBaseHld } = await import('../../workflow/gates.js');
const { computeHldEffectiveHash } = await import('../../workflow/artifacts/lld.js');
const { artifactJsonPath, defineArtifactPaths, hldArtifactId, lldArtifactId } = await import('../../workflow/storage.js');
const { DEF_CREATED } = await import('../../workflow/amendments/__tests__/define-fixture.js');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = await import('node:fs');
const { relative } = await import('node:path');

const alice = { id: 'github:alice', kind: 'person' as const, properties: {} };
const base = () => ({ repoPath: repo, epicHash: HASH, epicSlug: 'test-epic', createdAt: DEF_CREATED, epicCreatedAt: DEF_CREATED, schemaVersion: 1 });
const putHead = (id: string, doc: unknown): void => { writeFileSync(artifactJsonPath(repo, id), JSON.stringify(doc, null, 2) + '\n'); };

/** An HLD with sc1 owned by s1 and used by s2, and LLDs for s1 and s2 built on it. */
function seedDesign(): void {
	putHead(hldArtifactId(HASH), {
		meta: { workflow: 'design.epic', runId: 'hld-1', ...base() },
		body: {
			frameworkSummary: 'x', architectureShape: 'x',
			sharedContracts: [{ id: 'sc1', name: 'API', purpose: 'p', interfaceSketch: 'interface API { fn(): void; }', ownedByStory: 's1', consumedByStories: ['s2'], assumptions: [] }],
			storyBoundaries: [{ storyId: 's1', owns: ['sc1'], depends: [], internal: 'x' }, { storyId: 's2', owns: [], depends: ['sc1'], internal: 'x' }],
			nonFunctional: {}, rolloutOverview: { phases: [], orderingRationale: 'x', riskyBits: [] }, alternativesConsidered: [], chosenAlternative: 'a1', openQuestions: [],
		},
		citations: [],
	});
	for (const s of ['s1', 's2']) {
		putHead(lldArtifactId(HASH, s), { meta: { workflow: 'design.story', runId: `lld-${s}`, ...base(), storyId: s, hldBaseRunId: 'hld-1', hldEffectiveHash: computeHldEffectiveHash('hld-1', []), hldAmendmentsApplied: [] }, body: { s }, citations: [] });
	}
}

async function pendingNote(n: number, text: string): Promise<string> {
	const out = await call()(note({ effect: { kind: 'replaced', text }, reason: `note ${n}` }));
	assert.equal(typeof out['amendmentId'], 'string', JSON.stringify(out));
	return String(out['amendmentId']);
}

function withGithubCfg<T>(fn: () => Promise<T>): Promise<T> {
	const cfg = join(repo, 'repo-config.json');
	writeFileSync(cfg, JSON.stringify({ repos: { [repo]: { type: 'github', owner: 'acme', repo: 'demo' } } }));
	const prior = process.env['INSRC_REPO_CONFIG'];
	process.env['INSRC_REPO_CONFIG'] = cfg;
	return fn().finally(() => { if (prior === undefined) delete process.env['INSRC_REPO_CONFIG']; else process.env['INSRC_REPO_CONFIG'] = prior; _setCheckInCommitForTests(); });
}

test('approving the note through the approve pipeline flags no record, leaves every LLD\'s staleness unchanged, and commits the re-rendered DEF page with the AMD head', async () => {
	seedDesign();
	const id = await pendingNote(1, 'The pane shows the reason.');
	const lldBytes = ['s1', 's2'].map(s => readFileSync(artifactJsonPath(repo, lldArtifactId(HASH, s)), 'utf8'));
	const staleBefore = scanLldStaleness(repo, HASH, readBaseHld(repo, HASH));
	const page = defineArtifactPaths(repo, HASH, DEF_CREATED, 'epic', 'test-epic');
	const { service } = createRepoLifecycle(repo);
	// an approved Define has a change log, as the lifecycle writes it
	const defLogAbs = artifactJsonPath(repo, `DEF-${HASH}`).replace(/\.json$/, '.log.jsonl');
	if (!existsSync(defLogAbs)) writeFileSync(defLogAbs, JSON.stringify({ op: 'approve', at: DEF_CREATED }) + '\n');

	const approval = await approveArtifactByJsonPath(amendmentPath(repo, id), { lifecycle: service, actor: alice });
	assert.equal(approval.driftFlagged, undefined, 'no record is flagged');
	assert.equal(approval.driftFlagFailures, undefined);
	assert.equal(approval.definitionPageFailure, undefined);
	const head = JSON.parse(readFileSync(amendmentPath(repo, id), 'utf8')) as { meta: { lifecycle: { status: string; approval: Record<string, unknown> } } };
	assert.equal(head.meta.lifecycle.status, 'approved');
	assert.equal(head.meta.lifecycle.approval['driftTargeted'], undefined, 'a note is not drift-targeted');
	assert.deepEqual(['s1', 's2'].map(s => readFileSync(artifactJsonPath(repo, lldArtifactId(HASH, s)), 'utf8')), lldBytes, 'no LLD head changed');
	assert.deepEqual(scanLldStaleness(repo, HASH, readBaseHld(repo, HASH)), staleBefore, 'every LLD\'s staleness is unchanged');
	assert.ok(readFileSync(page.md, 'utf8').includes(`_Definition note:_ Now reads: The pane shows the reason. (${id}). Reason: note 1`), 'the DEF page is re-rendered with the note');

	await withGithubCfg(async () => {
		const calls: string[][] = [];
		_setCheckInCommitForTests(async (r, files) => { calls.push(files.map(f => relative(r, f)).sort()); return { committed: true, pushed: false }; });
		await commitApprovedArtifacts(approval);
		const committed = calls[0] ?? [];
		for (const f of [page.json, page.md, amendmentPath(repo, id)].map(p => relative(repo, p))) assert.ok(committed.includes(f), `${f} is committed\n${committed.join('\n')}`);
		assert.equal(calls.length, 1, 'one check-in commit');
		const defLog = relative(repo, artifactJsonPath(repo, `DEF-${HASH}`)).replace(/\.json$/, '.log.jsonl');
		assert.ok(committed.includes(defLog), `the Define's change log is committed\n${committed.join('\n')}`);
		assert.equal(committed.some(f => f.endsWith('DEF.md') && f !== relative(repo, page.md)), false, 'no other Define page path is named');
		assert.ok(committed.some(f => f.includes(id) && f.endsWith('.log.jsonl')), 'the AMD log is committed');
		assert.equal(committed.some(f => f.includes('LLD-')), false, 'no LLD is committed');
	});
});

test('an HLD amendment commits the same files as before; a failed DEF page write leaves the note approved and is reported', async () => {
	const { service } = createRepoLifecycle(repo);
	// an HLD amendment: no Define files in its check-in
	const hldAmd = `AMD-${HASH}-90`;
	await proposeAmendment(repo, {
		id: hldAmd, epicHash: HASH, epicSlug: 'test-epic', hldBaseRunId: 'hld-1',
		amendment: { type: 'sharedContract.fieldAdd', contractId: 'sc1', field: { name: 'x', type: 'number', optional: true, purpose: 'p' }, breaking: false },
		rationale: 'r', citations: [], proposedBy: { workflow: 'design.story', runId: 'r', storyId: 's2', stepId: 's4' }, proposedAt: '2026-12-29T00:00:00.000Z', status: 'pending',
	});
	const hldApproval = await approveArtifactByJsonPath(amendmentPath(repo, hldAmd), { lifecycle: service, actor: alice });
	assert.deepEqual([...(hldApproval.driftFlagged ?? [])], [lldArtifactId(HASH, 's1')], 'an HLD amendment still flags its LLDs (not its proposing Story s2)');
	await withGithubCfg(async () => {
		const calls: string[][] = [];
		_setCheckInCommitForTests(async (r, files) => { calls.push(files.map(f => relative(r, f))); return { committed: true, pushed: false }; });
		await commitApprovedArtifacts(hldApproval);
		assert.equal(calls.length, 1, 'the check-in ran');
		const committed = calls[0]!;
		// the same file set as before s6: the AMD head and log, and the heads of the LLD it flagged
		assert.deepEqual([...committed].sort(), [
			relative(repo, amendmentPath(repo, hldAmd)), relative(repo, amendmentPath(repo, hldAmd)).replace(/\.json$/, '.log.jsonl'),
			relative(repo, artifactJsonPath(repo, lldArtifactId(HASH, 's1'))), relative(repo, artifactJsonPath(repo, lldArtifactId(HASH, 's1'))).replace(/\.json$/, '.log.jsonl'),
		].sort(), committed.join('\n'));
		assert.equal(committed.some(f => f.includes(`DEF-${HASH}`) || f.endsWith('DEF.md')), false, 'no Define file in an HLD amendment\'s check-in');
	});

	// a page that cannot be written: the note is approved and the failure is reported
	const id = await pendingNote(2, 'Second wording.');
	const md = defineArtifactPaths(repo, HASH, DEF_CREATED, 'epic', 'test-epic').md;
	rmSync(md, { force: true });
	mkdirSync(join(md, 'blocked'), { recursive: true });
	try {
		const approval = await approveArtifactByJsonPath(amendmentPath(repo, id), { lifecycle: service, actor: alice });
		assert.match(String(approval.definitionPageFailure), /the Define page could not be re-rendered/);
		const head = JSON.parse(readFileSync(amendmentPath(repo, id), 'utf8')) as { meta: { lifecycle: { status: string } } };
		assert.equal(head.meta.lifecycle.status, 'approved', 'the approval stands');
	} finally { rmSync(md, { recursive: true, force: true }); }
	assert.equal(existsSync(md), false);
});

const { contentHash } = await import('../../workflow/artifact-core/lifecycle.js');
const { DefinitionChangedError, readDefineArtifact } = await import('../../workflow/gates.js');
const { getEffectiveDefinition, noteLine } = await import('../../workflow/amendments/effective-definition.js');
const { renderDefinePage } = await import('../../workflow/record-pages.js');

/** Reword the Define's ac2 of Story s1 in place; `approved` keeps its approval covering the new content (a revise then
 *  re-approve), otherwise the stored approved hash no longer matches. Returns the prior bytes to restore. */
function rewordDefine(approved: boolean): string {
	const path = artifactJsonPath(repo, `DEF-${HASH}`);
	const prior = readFileSync(path, 'utf8');
	const head = JSON.parse(prior) as { meta: { lifecycle: { revision: { contentHash: string } } }; body: { stories: { id: string; acceptanceCriteria: { id: string; then: string }[] }[] }; citations: unknown };
	head.body.stories.find(s => s.id === 's1')!.acceptanceCriteria.find(a => a.id === 'ac2')!.then = 'a reworded outcome';
	if (approved) head.meta.lifecycle.revision.contentHash = contentHash('', { body: head.body, citations: head.citations });
	writeFileSync(path, JSON.stringify(head, null, 2) + '\n');
	return prior;
}

test('a note whose Define changed since it was proposed is not approved: definition-changed, the note stays pending and nothing is written', async () => {
	const { service } = createRepoLifecycle(repo);
	for (const approved of [true, false]) {
		const id = await pendingNote(approved ? 3 : 4, 'Wording for a changed Define.');
		const amdBytes = readFileSync(amendmentPath(repo, id), 'utf8');
		const page = defineArtifactPaths(repo, HASH, DEF_CREATED, 'epic', 'test-epic').md;
		const pageBytes = existsSync(page) ? readFileSync(page, 'utf8') : undefined;
		const prior = rewordDefine(approved);
		try {
			await assert.rejects(
				approveArtifactByJsonPath(amendmentPath(repo, id), { lifecycle: service, actor: alice }),
				(err: unknown) => err instanceof DefinitionChangedError && /^definition-changed: /.test((err as Error).message)
					&& (approved ? /was reworded in the Define/ : /not at an approved revision/).test((err as Error).message),
			);
			assert.equal(readFileSync(amendmentPath(repo, id), 'utf8'), amdBytes, 'the note head is unchanged (still pending)');
			assert.equal(existsSync(page) ? readFileSync(page, 'utf8') : undefined, pageBytes, 'the Define page is not re-rendered');
		} finally { writeFileSync(artifactJsonPath(repo, `DEF-${HASH}`), prior); }
		// against the Define it was written for, the same note is approved
		const ok = await approveArtifactByJsonPath(amendmentPath(repo, id), { lifecycle: service, actor: alice });
		assert.equal(typeof ok.approvedAt, 'string');
	}
});

test('an approved note on a Define revised since is marked written against an earlier revision on every reader line; one on the current Define is not', async () => {
	const fresh = getEffectiveDefinition(repo, HASH, readDefineArtifact(repo, HASH));
	assert.ok((fresh.definitionNotes ?? []).length > 0, 'the earlier tests left approved notes');
	assert.equal((fresh.definitionNotes ?? []).some(n => n.baseChanged === true), false, 'notes on the Define they were written for carry no mark');
	assert.equal(renderDefinePage(fresh).includes('Written against an earlier wording'), false);
	const prior = rewordDefine(true);
	try {
		const later = getEffectiveDefinition(repo, HASH, readDefineArtifact(repo, HASH));
		const views = later.definitionNotes ?? [];
		assert.ok(views.length > 0 && views.every(n => n.baseChanged === true), 'every note is marked once the Define changed');
		for (const v of views) assert.match(noteLine(v, []), /Written against an earlier wording of this item: check it still fits\./);
		assert.ok(renderDefinePage(later).includes('Written against an earlier wording of this item'), 'the DEF page says so beside the note');
	} finally { writeFileSync(artifactJsonPath(repo, `DEF-${HASH}`), prior); }

	// a revision that leaves the noted item as it was (here: Story s2's criterion) marks nothing, and a pending note is still approved
	const path = artifactJsonPath(repo, `DEF-${HASH}`);
	const before = readFileSync(path, 'utf8');
	const pending = await pendingNote(5, 'Wording kept across an unrelated revision.');
	const head = JSON.parse(before) as { meta: { lifecycle: { revision: { contentHash: string } } }; body: { stories: { id: string; acceptanceCriteria: { id: string; then: string }[] }[] }; citations: unknown };
	head.body.stories.find(s => s.id === 's2')!.acceptanceCriteria[0]!.then = 'an unrelated change';
	head.meta.lifecycle.revision.contentHash = contentHash('', { body: head.body, citations: head.citations });
	writeFileSync(path, JSON.stringify(head, null, 2) + '\n');
	try {
		const views = getEffectiveDefinition(repo, HASH, readDefineArtifact(repo, HASH)).definitionNotes ?? [];
		assert.equal(views.some(n => n.baseChanged === true), false, 'an unrelated Define change marks no note');
		const { service } = createRepoLifecycle(repo);
		const ok = await approveArtifactByJsonPath(amendmentPath(repo, pending), { lifecycle: service, actor: alice });
		assert.equal(typeof ok.approvedAt, 'string', 'a note whose item is unchanged is still approved');
		// an older note that recorded no wording falls back to the whole Define: any later revision marks it
		const legacy = readAmendment(repo, pending);
		assert.equal(typeof (legacy.amendment as { originalText?: unknown }).originalText, 'string', 'a proposal records the item\'s wording');
		const { definitionNoteViews } = await import('../../workflow/amendments/effective-definition.js');
		const { originalText: _drop, ...old } = legacy.amendment as { originalText?: string } & Record<string, unknown>;
		const [view] = definitionNoteViews(readDefineArtifact(repo, HASH).body, [{ ...legacy, definitionBaseHash: 'an-earlier-hash', amendment: old as never }], 'the-current-hash');
		assert.equal(view?.baseChanged, true, 'a note with no recorded wording is marked once the Define hash differs');
	} finally { writeFileSync(path, before); }
});
