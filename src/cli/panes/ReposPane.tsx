/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Repos pane — the registered repositories and their indexing status.
 * ↑/↓ selects (the highlighted repo is what the Workflows pane targets);
 * a add · d remove · i reindex · t tracker setup · s tracker settings · m the selected repo's
 * models view (role tiers and coreFloor; tiers themselves are global).
 */

import { Box, Text, useInput } from 'ink';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import type { RegisteredRepo } from '../../shared/types.js';
import type { DaemonState } from '../hooks/useDaemonStatus.js';
import { useServices, useUi, useCaptured, useApprovalPending } from '../ui/context.js';
import { formatConversionFailures, formatMcpOutcome } from '../services/repo.js';
import { Panel, KeyHints, TextPrompt, ConfirmPrompt } from '../ui/widgets.js';
import { formatWhen } from '../ui/format.js';
import { describeDocRelations } from '../../shared/doc-relations-status.js';
import { trackerStatusGlyph, trackerReportSummary } from './tracker-report.js';
import { RepoSettingsModal } from './RepoSettingsModal.js';
import { RepoModelsView } from './RepoModelsView.js';
import type { TrackerSetupReport } from '../../workflow/tracker/setup.js';

const STATUS_COLOR: Record<RegisteredRepo['status'], string> = {
	ready: 'green', indexing: 'yellow', pending: 'gray', error: 'red',
};

/** A conversion offer waiting for the user's answer. */
interface ConvertOffer { readonly path: string; readonly changes: number | undefined }

/**
 * The offers waiting for an answer, shared by every mount of the Repos pane: an add's result can arrive
 * after the pane that started it was left (and a new one opened), so offers live here, not in the pane,
 * and the pane on screen is told whenever the list changes. The first offer is the one being asked.
 */
const offerQueue = {
	items: [] as ConvertOffer[],
	listeners: new Set<() => void>(),
	push(offer: ConvertOffer): void { this.items.push(offer); for (const l of this.listeners) l(); },
	shift(): void { this.items.shift(); for (const l of this.listeners) l(); },
};

type Modal = 'none' | 'add' | 'steer-claude' | 'steer-agents' | 'steer-vibe' | 'convert' | 'confirm-remove' | 'tracker' | 'settings' | 'models';

export function ReposPane(props: {
	daemon: DaemonState;
	nonce: number;
	selectedRepo: string;
	onSelectRepo: (path: string) => void;
}): ReactElement {
	const svc = useServices();
	const ui = useUi();
	const captured = useCaptured();
	const [cursor, setCursor] = useState(0);
	const [modal, setModal] = useState<Modal>('none');
	// Steering-injection add flow: path entered, then a per-file confirm for
	// CLAUDE.md and AGENTS.md, then a confirm for the Mistral Vibe MCP
	// registration, before the repo.add call carries the selection.
	const [addPath, setAddPath] = useState('');
	const [steerClaude, setSteerClaude] = useState(false);
	const [steerAgents, setSteerAgents] = useState(false);
	// Tracker-setup modal: `running` while the (synchronous, gh-shelling) engine
	// runs on a deferred tick; `report` once it returns (or a synthetic failed
	// report if it threw).
	const [running, setRunning] = useState(false);
	const [report, setReport] = useState<TrackerSetupReport | null>(null);
	// Story e1bfe4a4 s4: a repository added with older-format records is offered a conversion; nothing converts before the user's yes.
	// Offers wait in a queue and are asked one at a time, whenever no other prompt is open.
	const [offers, setOffers] = useState<readonly ConvertOffer[]>(() => [...offerQueue.items]);
	useEffect(() => {
		const sync = (): void => setOffers([...offerQueue.items]);
		offerQueue.listeners.add(sync); sync();
		return () => { offerQueue.listeners.delete(sync); };
	}, []);
	const convertOffer = offers[0] ?? null;
	// The add is awaited after the prompt closes; the pane may be gone (another tab) when its result arrives.
	const mounted = useRef(true);
	useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
	// The app-wide approval prompt owns y/n while it is open: an offer waits for it, and an open offer stops listening.
	const approvalPending = useApprovalPending();
	useEffect(() => {
		if (modal === 'none' && offers.length > 0 && !approvalPending) { setModal('convert'); ui.capture(true); }
	}, [modal, offers.length, approvalPending]);

	const finishAdd = (claude: boolean, agents: boolean, vibe: boolean): void => {
		setModal('none'); ui.capture(false);
		const picks = [claude ? 'CLAUDE.md' : null, agents ? 'AGENTS.md' : null].filter(Boolean).join(' + ');
		act('add', async () => {
			const { path: registered, mcp, conversion } = await svc.repo.add(addPath, { claude, agents, vibe });
			const mcpLine = formatMcpOutcome(mcp);
			const line = `registered ${registered} — indexing started${picks ? ` · steering → ${picks}` : ''}${mcpLine ? ` · mcp: ${mcpLine}` : ''}`;
			if (conversion?.conversion === 'offered') {
				// Queued: the Repos pane on screen asks it when no other prompt is open; a pane that was left asks it when it opens again.
				offerQueue.push({ path: registered, changes: conversion.changes });
				return mounted.current
					? `${line} · its workflow records are in an older format`
					: `${line} · its workflow records are in an older format: open the Repos pane to convert them`;
			} else if (conversion?.conversion === 'failed') {
				return `${line} · its workflow records are in an older format and cannot be converted: ${formatConversionFailures(conversion.failures ?? [])}`;
			}
			return line;
		});
	};

	const repos = props.daemon.status?.repos ?? [];
	const clamped = Math.min(cursor, Math.max(0, repos.length - 1));
	const current = repos[clamped];

	// Keep the app-level selected repo in sync with the cursor.
	useEffect(() => {
		if (current !== undefined) props.onSelectRepo(current.path);
	}, [current?.path]);

	const act = (verb: string, fn: () => Promise<string>): void => {
		void fn().then(ui.toast).catch((e: unknown) => ui.toast(`✗ ${verb}: ${e instanceof Error ? e.message : String(e)}`));
	};

	// Run tracker setup for the selected repo and show its full report in the
	// 'tracker' modal. trackerSetup is async (the config step asks the daemon) and
	// its gh steps block, so the modal is painted in its `running` state first and
	// the call is deferred a macrotask (setTimeout 0) so the UI shows feedback.
	const startTrackerSetup = (repoPath: string): void => {
		setReport(null); setRunning(true); setModal('tracker'); ui.capture(true);
		setTimeout(() => {
			void (async () => {
				try {
					setReport(await svc.workflow.trackerSetup(repoPath));
				} catch (e) {
					setReport({
						steps: [{ key: 'error', title: 'tracker setup', status: 'failed', detail: e instanceof Error ? e.message : String(e) }],
						manualRemaining: 0,
					});
				} finally {
					setRunning(false);
				}
			})();
		}, 0);
	};

	useInput((input, key) => {
		if (key.upArrow)   setCursor(c => Math.max(0, c - 1));
		else if (key.downArrow) setCursor(c => Math.min(repos.length - 1, c + 1));
		else if (input === 'a') { setModal('add'); ui.capture(true); }
		else if (input === 'i' && current !== undefined) act('reindex', async () => `reindexing ${await svc.repo.reindex(current.path)}`);
		else if (input === 'd' && current !== undefined) { setModal('confirm-remove'); ui.capture(true); }
		else if (input === 't' && current !== undefined) startTrackerSetup(current.path);
		else if (input === 's' && current !== undefined) { setModal('settings'); ui.capture(true); }
		else if (input === 'm') setModal('models');
	}, { isActive: modal === 'none' && !captured });

	// The tracker report modal dismisses on any key.
	useInput(() => { setModal('none'); setReport(null); setRunning(false); ui.capture(false); }, { isActive: modal === 'tracker' });

	if (modal === 'models') return <RepoModelsView repoPath={props.selectedRepo} onClose={() => setModal('none')} />;

	if (modal === 'add') {
		return (
			<Panel title="Repos · add" active>
				<TextPrompt
					label="repo path:"
					onCancel={() => { setModal('none'); ui.capture(false); }}
					onSubmit={(path) => {
						const p = path.trim();
						if (p.length === 0) { setModal('none'); ui.capture(false); return; }
						setAddPath(p); setModal('steer-claude');
					}}
				/>
			</Panel>
		);
	}

	if (modal === 'steer-claude') {
		return (
			<Panel title="Repos · add · steering" active>
				<ConfirmPrompt
					label="install the insrc steering block into this repo's CLAUDE.md (Claude Code)?"
					onYes={() => { setSteerClaude(true);  setModal('steer-agents'); }}
					onNo={()  => { setSteerClaude(false); setModal('steer-agents'); }}
				/>
			</Panel>
		);
	}

	if (modal === 'steer-agents') {
		return (
			<Panel title="Repos · add · steering" active>
				<ConfirmPrompt
					label="install the insrc steering block into this repo's AGENTS.md (Codex, Mistral Vibe)?"
					onYes={() => { setSteerAgents(true);  setModal('steer-vibe'); }}
					onNo={()  => { setSteerAgents(false); setModal('steer-vibe'); }}
				/>
			</Panel>
		);
	}

	if (modal === 'steer-vibe') {
		return (
			<Panel title="Repos · add · steering" active>
				<ConfirmPrompt
					label="register the insrc MCP server with Mistral Vibe (vibe mcp add)?"
					onYes={() => finishAdd(steerClaude, steerAgents, true)}
					onNo={()  => finishAdd(steerClaude, steerAgents, false)}
				/>
			</Panel>
		);
	}

	if (modal === 'convert' && convertOffer !== null) {
		const changes = convertOffer.changes !== undefined ? ` (${convertOffer.changes} change${convertOffer.changes === 1 ? '' : 's'})` : '';
		// The next queued offer, if any, is asked once this prompt closes (the effect above reopens it).
		const close = (): void => { offerQueue.shift(); setModal('none'); ui.capture(false); };
		return (
			<Panel title="Repos · add · convert" active>
				<ConfirmPrompt
					active={!approvalPending}
					label={`${convertOffer.path}: its workflow records are in an older format${changes} — convert them to the current format now?`}
					onNo={() => { close(); ui.toast(`not converted: ${convertOffer.path} keeps its older-format records`); }}
					onYes={() => {
						const target = convertOffer.path;
						close();
						act('convert', async () => {
							const result = await svc.repo.convert(target);
							if (result.ok) return `converted the workflow records of ${target}`;
							const failures = formatConversionFailures(result.failures);
							return `✗ convert: ${result.error}${failures ? ` — ${failures}` : ''}`;
						});
					}}
				/>
			</Panel>
		);
	}

	if (modal === 'confirm-remove' && current !== undefined) {
		return (
			<Panel title="Repos · remove" active>
				<ConfirmPrompt
					label={`remove ${current.path} and its graph data?`}
					onNo={() => { setModal('none'); ui.capture(false); }}
					onYes={() => {
						setModal('none'); ui.capture(false);
						act('remove', async () => `removed ${await svc.repo.remove(current.path)}`);
					}}
				/>
			</Panel>
		);
	}

	if (modal === 'settings' && current !== undefined) {
		return <RepoSettingsModal repo={current.path} onClose={() => { setModal('none'); ui.capture(false); }} />;
	}

	if (modal === 'tracker') {
		return (
			<Panel title="Repos · tracker setup" active>
				{running || report === null
					? <Text dimColor>running tracker setup — gh may take a few seconds…</Text>
					: report.steps.map(s => {
						const g = trackerStatusGlyph(s.status);
						return (
							<Box key={s.key} flexDirection="column">
								<Box>
									<Text color={g.color}>{g.glyph} </Text>
									<Text bold>{s.title}</Text>
									<Text dimColor> — {s.detail}</Text>
								</Box>
								{s.action !== undefined && s.action.length > 0
									? <Text color="cyan">    {s.action}</Text>
									: null}
							</Box>
						);
					})}
				{!running && report !== null
					? <Box marginTop={1}><Text>{trackerReportSummary(report)}</Text></Box>
					: null}
			</Panel>
		);
	}

	return (
		<Panel title="Repos" active>
			{repos.length === 0
				? <Text dimColor>{props.daemon.running ? 'no repositories registered — press a to add one' : 'daemon down — start it in the Daemon pane'}</Text>
				: repos.map((r, i) => <RepoRow key={r.path} repo={r} selected={i === clamped} />)}
			<Box marginTop={1}>
				<KeyHints hints={[['↑/↓', 'select'], ['a', 'add'], ['d', 'remove'], ['i', 'reindex'], ['t', 'tracker setup'], ['s', 'settings'], ['m', 'models']]} />
			</Box>
		</Panel>
	);
}

/** One repository: its status and, for an incomplete index, the number of causes and the
 *  first one (Epic c2ba6fa6 s1). A complete index, or an unknown one (no field: a daemon
 *  before the change), shows the status alone. When the daemon reports it, a line for the
 *  model-proposed document links follows (s10): the switch, the figures, and why new
 *  documents are not examined when the provider is unavailable. */
export function RepoRow(props: { repo: RegisteredRepo; selected: boolean }): ReactElement {
	const r = props.repo;
	const sel = props.selected ? { color: 'cyan' as const } : {};
	const incomplete = r.completeness?.complete === false ? r.completeness : undefined;
	const causes = incomplete?.reasons.length ?? 0;
	return (
		<Box flexDirection="column">
			<Box>
				<Text {...sel}>{props.selected ? '❯ ' : '  '}</Text>
				<Text color={STATUS_COLOR[r.status]}>●</Text>
				<Text> {r.status.padEnd(8)} </Text>
				{incomplete !== undefined ? <Text color="yellow">incomplete </Text> : null}
				<Text {...sel} bold={props.selected}>{r.path}</Text>
				<Text dimColor>  (indexed {formatWhen(r.lastIndexed)})</Text>
			</Box>
			{incomplete !== undefined
				? <Text color="yellow" wrap="truncate-end">{`      ${causes} ${causes === 1 ? 'cause' : 'causes'}${incomplete.reasons[0] !== undefined ? `: ${incomplete.reasons[0]}` : ''}`}</Text>
				: null}
			{r.docRelations !== undefined
				? <Text {...(r.docRelations.extraction?.state === 'unavailable' ? { color: 'yellow' as const } : { dimColor: true })} wrap="truncate-end">{`      ${describeDocRelations(r.docRelations)}`}</Text>
				: null}
		</Box>
	);
}
