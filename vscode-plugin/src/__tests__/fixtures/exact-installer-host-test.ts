import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import type { InstallationInspection } from '../../../../src/installer/manager-observation.js';
import { observeDetailedStatus } from './exact-gateway-observation.js';
import { awaitInstallerDiscoveryStep, findInstallerTerminal, installerDiscoveryTimeoutMs, observeVSCodeUpgradeOffer } from './installer-terminal-discovery.js';
import { clickVSCodeUpgradeOffer } from './installer-workbench-notification.js';

interface ExactIdeSpec {
  home: string; userHome: string; installationId: string; endpoint: string; cwd: string; output: string; mode: 'bundle' | 'dev';
  phase: 'install' | 'upgrade'; packageVersion: string; scriptSha256: string;
  source: { repository: string; branch: string }; previous: string; candidate: string; readinessMs: number; installOllama: boolean;
  ideLog: string; rendererPortFile?: string;
}

/** This test extension is outside the VSIX. It drives the real terminal host
 * and checks manager readiness and ordinary extension IPC independently. */
export async function run() {
  const spec = JSON.parse(readFileSync(process.env['INSRC_EXACT_IDE_SCENARIO']!, 'utf8')) as ExactIdeSpec;
  process.env['HOME'] = spec.userHome;
  const progress = (detail: string) => console.info('insrc desktop test: ' + detail);
  let terminal: vscode.Terminal | undefined;
  let discovering = true;
  progress('observing installed package for ' + spec.phase);
  const sleepUntil = async <T>(read: () => T | Promise<T>, message: string): Promise<NonNullable<T>> => {
    const end = performance.now() + spec.readinessMs;
    while (performance.now() < end) {
      if (terminal && !vscode.window.terminals.includes(terminal)) {
        throw new Error(`VS Code ${spec.phase} installer terminal closed. ${message}`);
      }
      const value = await read();
      if (value) return value as NonNullable<T>;
      await delay(100);
    }
    throw new Error(message);
  };
  const extension = vscode.extensions.getExtension('insors.insrc-vscode');
  assert.ok(extension);
  assert.equal(vscode.env.uiKind, vscode.UIKind.Desktop);
  assert.equal(extension.packageJSON.version, spec.packageVersion);
  const script = join(extension.extensionPath, 'assets/installer/install.sh');
  const scriptDigest = () => createHash('sha256').update(readFileSync(script)).digest('hex');
  assert.equal(scriptDigest(), spec.scriptSha256);
  const inspect = async (signal?: AbortSignal) => {
    const result = await promisify(execFile)('/bin/sh', [script, '--inspect', '--home', spec.home, '--installation-id', spec.installationId],
      { timeout: spec.readinessMs, ...(signal ? { signal } : {}), maxBuffer: 1024 * 1024 });
    return JSON.parse(result.stdout) as InstallationInspection;
  };
  const observeGateway = (daemon: NonNullable<InstallationInspection['daemon']>, timeoutMs: number) => observeDetailedStatus({
    home: spec.home, endpoint: spec.endpoint, installationId: spec.installationId,
    releaseId: daemon.releaseId, instanceId: daemon.instanceId,
  }, () => vscode.commands.executeCommand('insrc.status.detailed'), timeoutMs);
  const initialTerminals = new Set(vscode.window.terminals);
  const installerTerminal = (terminal: vscode.Terminal) => terminal.name === 'Insrc Installation' && !initialTerminals.has(terminal);
  let openedTerminal: vscode.Terminal | undefined;
  const terminalOpened = vscode.window.onDidOpenTerminal(terminal => {
    if (installerTerminal(terminal)) openedTerminal = terminal;
  });
  let text = '';
  const terminalData = (vscode.window as typeof vscode.window & {
    onDidWriteTerminalData: vscode.Event<{ terminal: vscode.Terminal; data: string }>;
  }).onDidWriteTerminalData(event => {
    if (installerTerminal(event.terminal)) text = (text + event.data).slice(-256 * 1024).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replaceAll('\r', '');
  });
  try {
    const inspectionDeadline = AbortSignal.timeout(installerDiscoveryTimeoutMs);
    const observedBefore = await inspect(inspectionDeadline).catch((cause: unknown) => {
      const reason = inspectionDeadline.aborted ? `discovery exceeded ${installerDiscoveryTimeoutMs} ms`
        : cause instanceof Error ? cause.message : String(cause);
      throw new Error(`Packaged installer inspection failed before VS Code ${spec.phase}: ${reason}`, { cause });
    });
    progress('packaged inspection returned ' + observedBefore.status);
    const expectedStatus = spec.phase === 'install' ? 'missing' : 'ready';
    assert.equal(observedBefore.status, expectedStatus,
      `VS Code ${spec.phase} preflight expected installation status ${expectedStatus}, observed ${observedBefore.status}`);
    if (spec.phase === 'upgrade') {
      assert.equal(observedBefore.selected?.releaseId, spec.previous,
        `VS Code upgrade preflight expected predecessor release ${spec.previous}, observed ${observedBefore.selected?.releaseId ?? 'none'}`);
      assert.equal(observedBefore.daemon?.endpoint.address, spec.endpoint,
        `VS Code upgrade preflight expected daemon endpoint ${spec.endpoint}, observed ${observedBefore.daemon?.endpoint.address ?? 'none'}`);
    }
    await awaitInstallerDiscoveryStep('extension activation', () => extension.activate());
    const predecessorGateway = spec.phase === 'upgrade' && observedBefore.daemon
      ? await observeGateway(observedBefore.daemon, installerDiscoveryTimeoutMs).catch((cause: unknown) => {
        throw new Error(`VS Code upgrade predecessor gateway preflight failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
      }) : undefined;
    progress('invoking the installed ' + spec.phase + ' command');
    const offerAppeared = observeVSCodeUpgradeOffer(spec.ideLog, spec.previous, spec.candidate);
    if (spec.phase === 'upgrade') assert.ok(spec.rendererPortFile, 'the isolated upgrade window exposes its renderer port file');
    const tty = terminal = await findInstallerTerminal({
      phase: spec.phase,
      invoke: () => vscode.commands.executeCommand('insrc.daemon.' + spec.phase),
      find: () => openedTerminal && vscode.window.terminals.includes(openedTerminal) ? openedTerminal : undefined,
      requested: () => vscode.window.terminals.some(installerTerminal),
      ...(spec.phase === 'upgrade' ? { offer: {
        appeared: offerAppeared,
        showList: () => vscode.commands.executeCommand('notifications.showList'),
        accept: dispatch => clickVSCodeUpgradeOffer(spec.rendererPortFile!, spec.previous, spec.candidate, dispatch),
      } } : {}),
    });
    discovering = false;
    progress('native terminal opened');
    const delivery: Array<[RegExp, string]> = spec.mode === 'bundle'
      ? [[/GitHub repository/, 'insors-ai/insrc'], [/Release channel/, 'stable']]
      : [[/Source repository URL:/, spec.source.repository], [/Source branch:/, spec.source.branch]];
    const literal = (value: string) => value.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&');
    const answers: Array<[RegExp, string]> = spec.phase === 'upgrade'
      ? [[new RegExp('Upgrade ' + literal(spec.previous) + ' to ' + literal(spec.candidate) + '\\? \\[y/N\\]'), 'yes']]
      : [[/Delivery mode: bundle or dev/, spec.mode], ...delivery];
    let cursor = 0;
    const reply = async (prompt: RegExp, answer: string) => {
      cursor += await sleepUntil(() => {
        const match = prompt.exec(text.slice(cursor));
        return match && match.index + match[0].length;
      }, 'Missing native terminal prompt: ' + prompt.source);
      tty.sendText(answer, true);
    };
    for (const [prompt, answer] of answers) await reply(prompt, answer);
    progress('native terminal accepted the delivery prompts');
    const confirm = /(?:Upgrade|Install) this installation at [^\n]+\? \[y\/N\]/;
    const dependency = /Install and start Ollama [^\n]+\? \[y\/N\]/;
    const optional = await sleepUntil(() => {
      const suffix = text.slice(cursor);
      return dependency.test(suffix) ? 'dependency' : confirm.test(suffix) ? 'confirm' : undefined;
    }, 'Missing installer consent');
    if (optional === 'dependency') await reply(dependency, spec.installOllama ? 'yes' : 'no');
    await reply(confirm, 'yes');
    await sleepUntil(() => {
      assert.doesNotMatch(text, /Installation completed; the TUI could not open/, 'The installed TUI failed after readiness');
      return /Daemon.{0,80}Repos.{0,80}Workflows/s.test(text);
    }, 'The original native terminal did not display the installed TUI');
    const observation = await sleepUntil(async () => {
      const value = await inspect();
      return value.status === 'ready' && value.selected?.releaseId === spec.candidate && value.daemon?.instanceId
        && value.daemon.endpoint.address === spec.endpoint && value.last?.phase === 'ready'
        && value.last.operationId !== observedBefore.last?.operationId ? value : undefined;
    }, 'The installed manager did not report the exact active release');
    assert.ok(observation.daemon);
    const gateway = await observeGateway(observation.daemon, spec.readinessMs);
    if (predecessorGateway) assert.notEqual(gateway.instanceId, predecessorGateway.instanceId);
    progress('ordinary Detailed Status reached daemon ' + gateway.instanceId);
    tty.sendText('q', false);
    assert.equal(scriptDigest(), spec.scriptSha256);
    writeFileSync(spec.output, JSON.stringify({ ok: true, operationId: observation.last?.operationId,
      packageVersion: extension.packageJSON.version, scriptSha256: scriptDigest(),
      endpoint: spec.endpoint, selected: observation.selected, daemon: observation.daemon, sawTui: true, consent: true,
      gateway, predecessorGateway, terminal: text }) + '\n', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    writeFileSync(spec.output, JSON.stringify({ ok: false, terminal: text, discoveryFailure: discovering,
      error: error instanceof Error ? error.message : String(error) }) + '\n', { flag: 'wx', mode: 0o600 });
    throw error;
  } finally {
    terminalData.dispose();
    terminalOpened.dispose();
    (terminal ?? vscode.window.terminals.find(installerTerminal))?.dispose();
  }
}
