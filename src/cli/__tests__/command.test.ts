/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Command-bar interpreter tests — parse + dispatch against a fake
 * Services (no ink, no daemon).
 *
 * Run: npx tsx --test src/cli/__tests__/command.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { runCommand, COMMAND_HELP, MODEL_KEY_REFUSAL, type CommandCtx } from '../command.js';
import type { Services } from '../services/index.js';

interface Spies {
	repoAdd: string[];
	repoAddSteering: Array<unknown>;
	configWrite: Array<{ path: string | string[]; value: unknown }>;
	teamInit: string[];
	teamRefresh: Array<{ path: string; branch: string | undefined }>;
	panes: number[];
	exited: boolean;
}

const notFaked = (what: string) => (): never => { throw new Error(`${what} is not faked in this test`); };

function ctxWith(overrides: Partial<Services> = {}): { ctx: CommandCtx; spies: Spies } {
	const spies: Spies = { repoAdd: [], repoAddSteering: [], configWrite: [], teamInit: [], teamRefresh: [], panes: [], exited: false };
	const base: Services = {
		daemon: {
			isRunning: () => true,
			getStatus: async () => ({ uptime: 61, repos: [], queueDepth: 3, embeddingsPending: 0, modelPullStatus: 'ready', installedCommit: '' }),
			startDaemon: async () => ({ started: true, logPath: '', alreadyRunning: false, pid: 42 }),
			stopDaemon: async () => ({ stopped: true as const, forced: false }),
			restart: async () => ({ ok: true, steps: [] }),
			update: async () => ({ ok: true, steps: ['sync', 'build'] }),
			backup: async () => ({ targetDir: '/b', lmdbBytes: 0, lanceBytes: 0, elapsedMs: 0 }),
			compact: async () => ({ beforeBytes: 0, afterBytes: 0, savedBytes: 1024, elapsedMs: 500 }),
		},
		repo: {
			list: async () => [],
			add: async (p, steering) => { spies.repoAdd.push(p); spies.repoAddSteering.push(steering); return { path: p }; },
			convert: async () => ({ ok: true }) as const,
			remove: async p => p,
			reindex: async p => p,
		},
		workflow: {
			listEpics: () => [{ epicHash: 'a3f4b8c9d1e2f3a4', epicSlug: 'x' }],
			chain: () => ({} as never),
			chainText: () => 'define: approved\nhld: pending',
			approve: async () => ({ approval: { workflow: 'design.epic', path: '', approvedAt: '' } }),
			reject: async () => ({ workflow: 'define', path: '', rejectedAt: '', rejectReason: '' }),
			ackStale: async () => ({ path: '/p', ackedAt: '', reason: '' }),
			amendments: () => [],
			approveAmendment: async () => ({} as never),
			rejectAmendment: async () => ({} as never),
			staleness: () => [],
			trackerSetup: notFaked('workflow.trackerSetup'),
			reviewArtifact: async () => notFaked('workflow.reviewArtifact')(),
			reviewFindings: notFaked('workflow.reviewFindings'),
			resolveFinding: notFaked('workflow.resolveFinding'),
			runWorkflowStreaming: async () => notFaked('workflow.runWorkflowStreaming')(),
			sync: notFaked('workflow.sync'),
			deferredQuestions: () => [],
			resolveEpicHashArg: () => undefined,
		},
		setup: {
			detect: () => ({} as never),
			recommend: () => ({ tier: 'balanced', coder: { model: 'c' }, embedding: { model: 'e' }, context: { shape: 'medium' } } as never),
			apply: () => '/cfg',
			modelsToPull: () => [],
			pullModels: async () => [],
		},
		models: {
			definitions: async () => ({ version: 1, defaultFamily: 'cli-claude' as const, families: [{ id: 'ollama' as const, displayName: 'Local', toolLoopModel: 'fake-local:1', models: [{ id: 'fake-local:1', aliases: [], efforts: [], source: 'shipped' as const, installed: false, memoryMb: 9000 }] }] }),
			check:       async () => ({ error: 'invalid-params: fake', recoverable: false as const }),
			approve:     async () => ({ ok: false as const, reason: 'unknown-check' as const, detail: 'fake' }),
			reject:      async () => ({ ok: false as const, reason: 'unknown-check' as const, detail: 'fake' }),
			resolveRole: async () => ({ error: 'fake', recoverable: false as const }),
		},
		config: {
			show: async () => ({ models: { local: { embeddingDim: 768 }, tiers: { core: { runner: 'cli-claude', model: '' } } } }),
			write: async (path, value) => { spies.configWrite.push({ path, value }); return { ok: true }; },
			reload: async () => ({ ok: true }),
			catalog:        async () => ({ options: [], groups: [], roles: [], tierNames: [], values: {}, repoFields: [] }),
			repoSettings:   async () => ({ ok: false, error: { code: 'repo-not-registered', message: 'not available in this fixture' } }),
			setRepoSetting: async () => ({ ok: false, error: { code: 'repo-not-registered', message: 'not available in this fixture' } }),
		},
		team: {
			teamInit: async p => { spies.teamInit.push(p); return `✓ wrote ${p}/.insrc/policy.json`; },
			teamRefresh: async (p, branch) => { spies.teamRefresh.push({ path: p, branch }); return `✓ fetched main @ abc1234 — team policy applied`; },
			teamClaim: async () => '',
			teamRelease: async () => '',
			teamPark:    async () => '',
			teamResume:  async () => '',
			teamSettle:  async () => '',
		},
		debug: {
			sections: [
				{ id: 'daemon', title: 'Daemon' },
				{ id: 'mcp', title: 'MCP' },
				{ id: 'logs', title: 'Logs' },
			],
			daemonStatus: async () => ({ reachable: false }),
			scanOrphans: () => ({ supported: false }),
			killOrphans: async () => [],
			attachedClients: async () => ({ reachable: false }),
			mcpStatus: async () => [],
			logCategories: () => [{ id: 'daemon', title: 'Daemon', stem: 'daemon' }, { id: 'agent', title: 'Agent', stem: 'agent' }],
			tailLog: () => () => {},
		},
		...overrides,
	};
	const ctx: CommandCtx = {
		services: base,
		repoPath: '/repo',
		setPane: i => spies.panes.push(i),
		onLog: () => {},
		exit: () => { spies.exited = true; },
	};
	return { ctx, spies };
}

test('help lists the command reference', async () => {
	const { ctx } = ctxWith();
	assert.deepEqual(await runCommand('help', ctx), [...COMMAND_HELP]);
});

test('repo add without --steering passes no steering (no silent write)', async () => {
	const { ctx, spies } = ctxWith();
	const out = await runCommand('repo add /work/myrepo', ctx);
	assert.deepEqual(spies.repoAdd, ['/work/myrepo']);
	assert.deepEqual(spies.repoAddSteering, [undefined]);
});

test('repo add --steering installs both CLAUDE.md + AGENTS.md', async () => {
	const { ctx, spies } = ctxWith();
	const out = await runCommand('repo add /work/myrepo --steering', ctx);
	assert.deepEqual(spies.repoAdd, ['/work/myrepo']);
	assert.deepEqual(spies.repoAddSteering, [{ claude: true, agents: true }]);
	assert.match(out.join('\n'), /steering → CLAUDE\.md \+ AGENTS\.md/);
});

test('repo add --steering=claude installs CLAUDE.md only (path parsed past the flag)', async () => {
	const { ctx, spies } = ctxWith();
	const out = await runCommand('repo add /work/myrepo --steering=claude', ctx);
	assert.deepEqual(spies.repoAdd, ['/work/myrepo']);
	assert.deepEqual(spies.repoAddSteering, [{ claude: true, agents: false }]);
	assert.match(out.join('\n'), /steering → CLAUDE\.md$/m);
});

test('repo add dispatches to repo.add with the path', async () => {
	const { ctx, spies } = ctxWith();
	const out = await runCommand('repo add /work/myrepo', ctx);
	assert.deepEqual(spies.repoAdd, ['/work/myrepo']);
	assert.match(out[0] ?? '', /registered \/work\/myrepo/);
});

test('daemon status renders a one-line summary', async () => {
	const { ctx } = ctxWith();
	const out = await runCommand('daemon status', ctx);
	assert.match(out[0] ?? '', /uptime 1m 1s · queue 3/);
});

test('config list shows known options (default) merged with set values', async () => {
	const { ctx } = ctxWith();
	const out = await runCommand('config list', ctx);
	// a set value is tagged (set) with its current value
	assert.ok(out.some(l => l.includes('models.local.embeddingDim') && l.includes('= 768') && l.includes('(set)')));
	assert.ok(out.some(l => l.includes('models.tiers.core.runner') && l.includes('cli-claude') && l.includes('(set)')));
	// an unset known option is tagged (default) with its default value
	assert.ok(out.some(l => l.includes('models.local.host') && l.includes('http://localhost:11434') && l.includes('(default)')));
	assert.ok(out.some(l => l.includes('models.local.coreModel') && l.includes('(default)')));
});

test('config list <search> filters options by substring', async () => {
	const { ctx } = ctxWith();
	const out = await runCommand('config list tiers', ctx);
	assert.ok(out.length > 0);
	assert.ok(out.every(l => l.includes('tiers')));
	assert.ok(out.some(l => l.includes('models.tiers.core.runner')));
	// a non-matching known option is excluded
	assert.ok(!out.some(l => l.includes('local.host')));
});

test('config get navigates a dot-path', async () => {
	const { ctx } = ctxWith();
	assert.deepEqual(await runCommand('config get models.local.embeddingDim', ctx), ['models.local.embeddingDim = 768']);
	assert.deepEqual(await runCommand('config get models.missing', ctx), ['models.missing = (unset)']);
});

test('config set parses JSON values (number) and writes the dot-path', async () => {
	const { ctx, spies } = ctxWith();
	const out = await runCommand('config set models.embeddingDim 1024', ctx);
	assert.deepEqual(spies.configWrite, [{ path: 'models.embeddingDim', value: 1024 }]);
	assert.match(out[0] ?? '', /set models\.embeddingDim = 1024/);
});

test('config set keeps a non-JSON token as a string', async () => {
	const { ctx, spies } = ctxWith();
	await runCommand('config set models.local qwen3-coder:latest', ctx);
	assert.deepEqual(spies.configWrite, [{ path: 'models.local', value: 'qwen3-coder:latest' }]);
});

test('command.test.ts: config set / unset refuse model keys and report refusals and restartRequired', async () => {
	const { ctx, spies } = ctxWith();
	const refused = [
		'config set models {}',
		'config set models.tiers.core.runner cli-codex',
		'config set models.tiers {"core":{}}',
		'config set models.tasks.context.assemble cheap',
		'config set models.byRepo {"/w/repo":{"tiers":{}}}',
		'config set models.byRepo./w/repo.coreFloor mid',
		'config unset models.tiers.core',
		'config unset models.byRepo',
		'config unset models',
	];
	for (const line of refused) assert.deepEqual(await runCommand(line, ctx), [MODEL_KEY_REFUSAL], line);
	assert.deepEqual(spies.configWrite, [], 'no model key reaches config.write');

	// A non-model key is written; restartRequired adds the restart hint.
	ctx.services.config.write = async (path, value) => { spies.configWrite.push({ path, value }); return { ok: true, restartRequired: true }; };
	assert.deepEqual(await runCommand('config set analyze.timeoutMs 1000', ctx), ['set analyze.timeoutMs = 1000', '(restart the daemon to apply)']);
	assert.deepEqual(spies.configWrite, [{ path: 'analyze.timeoutMs', value: 1000 }]);

	// A refusal prints the reason and detail, never 'set' / 'unset'.
	ctx.services.config.write = async () => ({ ok: false, reason: 'invalid-path', detail: 'analyze.timeoutMs is not a known option' });
	assert.deepEqual(await runCommand('config set analyze.timeoutMs fast', ctx), ['✗ not saved: invalid-path — analyze.timeoutMs is not a known option']);
	assert.deepEqual(await runCommand('config unset analyze.timeoutMs', ctx), ['✗ not saved: invalid-path — analyze.timeoutMs is not a known option']);
});

test('pane switches the active pane', async () => {
	const { ctx, spies } = ctxWith();
	await runCommand('pane workflows', ctx);
	assert.deepEqual(spies.panes, [2]);
});

test('quit calls exit', async () => {
	const { ctx, spies } = ctxWith();
	await runCommand('quit', ctx);
	assert.equal(spies.exited, true);
});

test('unknown command is reported, not thrown', async () => {
	const { ctx } = ctxWith();
	assert.match((await runCommand('frobnicate', ctx))[0] ?? '', /unknown command 'frobnicate'/);
});

test('service errors surface as a line, not a throw', async () => {
	const { ctx } = ctxWith();
	ctx.services.repo.add = async () => { throw new Error('path does not exist'); };
	assert.match((await runCommand('repo add /nope', ctx))[0] ?? '', /✗ path does not exist/);
});

test('workflow review renders verdict, counts, auto-fixes, and pending findings', async () => {
	const { ctx } = ctxWith();
	ctx.services.workflow.reviewArtifact = async () => ({
		report: {
			artifact: 'PLAN', stage: 'plan', verdict: 'block', findings: [],
			counts: { high: 2, med: 1, low: 3 }, reviewedAt: '', model: 'm',
		},
		applied: [{ claimId: 'c1', edits: [] }],
		skipped: [],
		pendingUser: [{
			claimId: 'c2', ref: 's2/t7', kind: 'citation', severity: 'HIGH',
			premise: 'wiring spans exactly two files', evidence: 'e', action: 'a', fixability: 'assisted',
		}],
	}) as never;
	const out = await runCommand('workflow review docs/plans/PLAN-x.md', ctx);
	assert.match(out[0] ?? '', /BLOCK · HIGH=2 MED=1 LOW=3/);
	assert.ok(out.some(l => /auto-fixed 1 finding/.test(l)));
	assert.ok(out.some(l => /\[HIGH\] s2\/t7 · assisted · citation/.test(l)));
});

test('workflow approve --override threads the reason to approve', async () => {
	const { ctx } = ctxWith();
	let seen: unknown;
	ctx.services.workflow.approve = ((p: string, t?: boolean, ov?: string) => {
		seen = [p, t, ov];
		return { approval: { workflow: 'plan', path: '', approvedAt: '' } };
	}) as never;
	const out = await runCommand('workflow approve docs/plans/PLAN-x.md --override findings are non-material', ctx);
	assert.deepEqual(seen, ['docs/plans/PLAN-x.md', true, 'findings are non-material']);
	assert.match(out[0] ?? '', /approved plan \(review overridden\)/);
});

test('workflow approve surfaces a review block as a line, not a throw', async () => {
	const { ctx } = ctxWith();
	ctx.services.workflow.approve = (() => {
		const e = new Error('blocked'); e.name = 'ReviewBlockedError';
		(e as { summary?: string }).summary = '2 HIGH · 1 MED · 3 LOW';
		throw e;
	}) as never;
	const out = await runCommand('workflow approve docs/plans/PLAN-x.md', ctx);
	assert.match(out[0] ?? '', /blocked by review \(2 HIGH · 1 MED · 3 LOW\)/);
});

test('workflow run streams progress via onLog and reports path + review verdict', async () => {
	const { ctx } = ctxWith();
	const logged: string[] = [];
	(ctx as { onLog: (l: string) => void }).onLog = (l) => logged.push(l);
	ctx.services.workflow.runWorkflowStreaming = (async (_repo: string, wf: string, focus: string, _params: unknown, onLine: (l: string) => void) => {
		onLine('▸ decompose');
		onLine('▸ plan-ready');
		return { path: '/docs/def.md', runId: 'wf-1', verdict: 'pass', counts: { high: 0, med: 0, low: 2 } };
	}) as never;
	const out = await runCommand('workflow run define add a build thing', ctx);
	assert.ok(logged.some(l => /running define — add a build thing/.test(l)), 'logged the run start');
	assert.ok(logged.some(l => /decompose/.test(l)), 'streamed a progress frame');
	assert.match(out[0] ?? '', /✓ define done · \/docs\/def\.md · review pass \(H0\/M0\/L2\)/);
});

test('workflow findings lists pending, workflow resolve resolves one (R3)', async () => {
	const { ctx } = ctxWith();
	ctx.services.workflow.reviewFindings = (() => ({
		verdict: 'block',
		pending: [{ claimId: 'high1', kind: 'citation', severity: 'HIGH', premise: 'cites a stub', evidence: 'e', action: 'a', fixability: 'assisted' }],
	})) as never;
	const out = await runCommand('workflow findings docs/plans/PLAN-x.md', ctx);
	assert.match(out[0] ?? '', /review: block · 1 finding/);
	assert.ok(out.some(l => /\[HIGH\] high1 · assisted · citation/.test(l)));

	let seen: unknown;
	ctx.services.workflow.resolveFinding = ((_p: string, id: string, action: string, note?: string) => {
		seen = [id, action, note];
		return { findingId: id, status: 'overridden', effectiveVerdict: 'pass', remainingBlocking: 0 };
	}) as never;
	const out2 = await runCommand('workflow resolve docs/plans/PLAN-x.md high1 override non-material', ctx);
	assert.deepEqual(seen, ['high1', 'override', 'non-material']);
	assert.match(out2[0] ?? '', /resolved high1 \(overridden\).*review clears/);
});

test('daemon status adds the store failure line when the status carries it', async () => {
	const { ctx } = ctxWith();
	const cause = 'Another process opened and closed the graph store. Restart the daemon.';
	ctx.services.daemon.getStatus = async () => ({
		uptime: 61, repos: [], queueDepth: 3, embeddingsPending: 0, modelPullStatus: 'ready', installedCommit: '',
		storeFailure: { kind: 'locks-lost', at: '2026-10-11T10:00:00.000Z', operation: 'request search', cause },
	});
	const out = await runCommand('daemon status', ctx);
	assert.equal(out.length, 2);
	assert.match(out[0] ?? '', /^running · /);
	assert.equal(out[1], `✗ store FAILED since 2026-10-11T10:00:00.000Z (during: request search): ${cause}`);
});

test('workflow review says when the source roots could not be read from the index', async () => {
	const { ctx } = ctxWith();
	const report = { artifact: 'PLAN', stage: 'plan', verdict: 'pass', findings: [], counts: { high: 0, med: 0, low: 1 }, reviewedAt: '', model: 'm' };
	ctx.services.workflow.reviewArtifact = async () => ({
		report: { ...report, sourceRootFallback: 'the index could not be read (daemon is not running)' }, applied: [], skipped: [], pendingUser: [],
	}) as never;
	const out = await runCommand('workflow review docs/plans/PLAN-x.md', ctx);
	assert.ok(out.some(l => l.includes('the source roots could not be read from the index (the index could not be read (daemon is not running)); the whole repository root was searched')), out.join('\n'));

	ctx.services.workflow.reviewArtifact = async () => ({ report, applied: [], skipped: [], pendingUser: [] }) as never;
	assert.equal((await runCommand('workflow review docs/plans/PLAN-x.md', ctx)).some(l => /source roots/.test(l)), false);
});

test('team init writes the starter and reports its path', async () => {
	const { ctx, spies } = ctxWith();
	assert.deepEqual(await runCommand('team init', ctx), ['✓ wrote /repo/.insrc/policy.json'], 'the selected repo is the default');
	assert.deepEqual(await runCommand('team init /work/other', ctx), ['✓ wrote /work/other/.insrc/policy.json']);
	assert.deepEqual(spies.teamInit, ['/repo', '/work/other']);
	assert.ok(COMMAND_HELP.some(l => l.startsWith('team     init')) && COMMAND_HELP.some(l => l.startsWith('team     refresh')), 'both commands are in the help');
});

test('team refresh runs the refresh and reports the outcome', async () => {
	const { ctx, spies } = ctxWith();
	assert.deepEqual(await runCommand('team refresh', ctx), ['✓ fetched main @ abc1234 — team policy applied']);
	await runCommand('team refresh /work/other', ctx);
	assert.deepEqual(spies.teamRefresh, [{ path: '/repo', branch: undefined }, { path: '/work/other', branch: undefined }]);
});

test('team refresh --branch passes the name through and renders the refusal that asks for it', async () => {
	const { ctx, spies } = ctxWith();
	await runCommand('team refresh --branch trunk', ctx);
	await runCommand('team refresh /work/other --branch main', ctx);
	assert.deepEqual(spies.teamRefresh, [{ path: '/repo', branch: 'trunk' }, { path: '/work/other', branch: 'main' }]);

	const refused = ctxWith({ team: {
		teamInit: async () => '',
		teamClaim: async () => '', teamRelease: async () => '', teamPark: async () => '', teamResume: async () => '', teamSettle: async () => '',
		teamRefresh: async () => { throw new Error("remote 'origin' names no default branch and none is recorded; run 'team refresh --branch <default-branch-name>' to name the default branch of remote 'origin'"); },
	} });
	const out = await runCommand('team refresh', refused.ctx);
	assert.equal(out.length, 1);
	assert.match(out[0] ?? '', /^✗ .*team refresh --branch <default-branch-name>/);

	assert.match((await runCommand('team refresh --branch', ctx))[0] ?? '', /needs a branch name/);
	assert.match((await runCommand('team init --branch x', ctx))[0] ?? '', /applies to 'team refresh' only/);
	assert.match((await runCommand('team bogus', ctx))[0] ?? '', /^usage: team init/);
});

test('a thrown error from either team command renders as a cross-prefixed line', async () => {
	const { ctx } = ctxWith({ team: {
		teamInit: async () => { throw new Error('.insrc/policy.json already exists; it was left untouched'); },
		teamRefresh: async () => { throw new Error('a refresh is already running for this repository'); },
		teamClaim: async () => '', teamRelease: async () => '', teamPark: async () => '', teamResume: async () => '', teamSettle: async () => '',
	} });
	assert.deepEqual(await runCommand('team init', ctx), ['✗ .insrc/policy.json already exists; it was left untouched']);
	assert.deepEqual(await runCommand('team refresh', ctx), ['✗ a refresh is already running for this repository']);
});

test('command.test.ts: sync, claim, release and resolveFinding results are awaited before status and text are read', async () => {
	const later = <T>(value: T): Promise<T> => new Promise(r => setTimeout(() => r(value), 15));
	const { ctx } = ctxWith({
		workflow: {
			...ctxWith().ctx.services.workflow,
			sync: () => later({ status: 'synced' as const, epicStatus: 'in-progress' as const, storyStatus: { s1: 'closed' as const } }),
			resolveFinding: () => later({ findingId: 'f1', status: 'resolved', effectiveVerdict: 'pass', remainingBlocking: 0 } as never),
		},
		team: {
			...ctxWith().ctx.services.team,
			teamClaim: () => later('✓ claimed story h/s1'),
			teamRelease: () => later('✓ released story h/s1'),
		},
	});
	assert.deepEqual(await runCommand('workflow sync 0123456789abcdef', ctx), ['synced · epic=in-progress', '  s1: closed']);
	assert.match((await runCommand('workflow resolve docs/x.md f1 accept', ctx))[0] ?? '', /^resolved f1 \(resolved\)/);
	assert.deepEqual(await runCommand('team claim 0123456789abcdef s1', ctx), ['✓ claimed story 0123456789abcdef/s1'.replace('story 0123456789abcdef/s1', 'story h/s1')]);
	assert.deepEqual(await runCommand('team release 0123456789abcdef s1', ctx), ['✓ released story h/s1']);
});

test("command.test.ts: setup show|apply|pull recommend the definitions' tool-loop model and stop with the not-running line when the daemon is down", async () => {
	const seen: Array<{ model: string; installed?: boolean | undefined; memoryMb?: number | undefined }> = [];
	const applied: unknown[] = [];
	const pulled: string[][] = [];
	const setupWith = (definitions: Services['models']['definitions']) => ctxWith({
		models: { ...ctxWith().ctx.services.models, definitions },
		setup: {
			detect: () => ({}) as never,
			recommend: (_info, local) => { seen.push(local); return { tier: 'standard', coder: { model: local.model, pull: true }, embedding: { model: 'e', pull: false }, context: { shape: '32k' } } as never; },
			apply: rec => { applied.push(rec); return '/tmp/config.json'; },
			modelsToPull: rec => [(rec as { coder: { model: string } }).coder.model],
			pullModels: async models => { pulled.push([...models]); return models.map(model => ({ model, ok: true })); },
		},
	});
	const answer = async () => ({ version: 1, defaultFamily: 'cli-claude' as const, families: [
		{ id: 'cli-claude' as const, cliKind: 'claude' as const, displayName: 'C', models: [] },
		{ id: 'ollama' as const, displayName: 'Local', toolLoopModel: 'fake-local:2', models: [{ id: 'fake-local:2', aliases: [], efforts: [], source: 'shipped' as const, installed: false, memoryMb: 5000 }] },
	] });
	const up = setupWith(answer);
	assert.deepEqual(await runCommand('setup show', up.ctx), ['tier standard · local fake-local:2 · embedding e · context 32k']);
	assert.deepEqual(seen[0], { model: 'fake-local:2', installed: false, memoryMb: 5000 });
	assert.deepEqual(await runCommand('setup apply', up.ctx), ['config written to /tmp/config.json']);
	assert.deepEqual(await runCommand('setup pull', up.ctx), ['models pulled']);
	assert.deepEqual(pulled, [['fake-local:2']]);

	// The daemon is down: every sub-command stops before recommending, applying or pulling.
	const down = setupWith(async () => { throw new Error('daemon is not running — start it with: insrc daemon start'); });
	applied.length = 0; pulled.length = 0; seen.length = 0;
	for (const sub of ['show', 'apply', 'pull']) {
		assert.deepEqual(await runCommand(`setup ${sub}`, down.ctx), ['cannot recommend a local model: the daemon is not running'], sub);
	}
	assert.deepEqual([seen.length, applied.length, pulled.length], [0, 0, 0]);
});
