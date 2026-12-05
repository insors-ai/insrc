import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import * as vscode from 'vscode';
import { InstallerControl } from '../../installer-control.js';
import { resolveInstallerLaunchAsset } from '../../installer-assets.js';
import { registerInstallerTerminalCommands } from '../../installer-terminal.js';
import { createCommandRegistry } from '../../surfaces/command-registry.js';

interface ExactIdeSpec {
  home: string; installationId: string; endpoint: string; cwd: string; output: string; mode: 'bundle' | 'dev';
  phase: 'install' | 'upgrade'; packageVersion: string; scriptSha256: string;
  source: { repository: string; branch: string }; previous: string; candidate: string; readinessMs: number; installOllama: boolean;
}

/** This test extension is outside the VSIX. It drives the real terminal host
 * and reads the production manager's public installation observation. */
export async function run() {
  const spec = JSON.parse(readFileSync(process.env['INSRC_EXACT_IDE_SCENARIO']!, 'utf8')) as ExactIdeSpec;
  const sleepUntil = async <T>(read: () => T | Promise<T>, message: string): Promise<NonNullable<T>> => {
    const end = performance.now() + spec.readinessMs;
    while (performance.now() < end) {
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
  await extension.activate();
  const control = new InstallerControl(extension.extensionPath, { home: spec.home, installationId: spec.installationId });
  assert.equal(control.location.daemonEndpoint.address, spec.endpoint);
  const host = process.platform + '-' + process.arch;
  const asset = await resolveInstallerLaunchAsset(extension.extensionPath, host, spec.home, spec.installationId);
  assert.equal(asset.kind, 'available');
  assert.equal(asset.scriptSha256, spec.scriptSha256);
  const prefix = 'insrc.exactHarness.';
  const subscriptions: { dispose(): unknown }[] = [];
  const commands = createCommandRegistry((id, operation) => vscode.commands.registerCommand(prefix + id, operation), subscriptions);
  let terminal: vscode.Terminal | undefined, text = '', accepted = false;
  const terminalData = (vscode.window as typeof vscode.window & {
    onDidWriteTerminalData: vscode.Event<{ terminal: vscode.Terminal; data: string }>;
  }).onDidWriteTerminalData(event => {
    if (event.terminal === terminal) text = (text + event.data).slice(-256 * 1024).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replaceAll('\r', '');
  });
  const errors: string[] = [];
  const actions = registerInstallerTerminalCommands({ commands, extensionPath: extension.extensionPath,
    createControl: () => control, isLocal: true, cwd: spec.cwd,
    host: {
      createTerminal(options) { terminal = vscode.window.createTerminal(options); return terminal; },
      onDidCloseTerminal: listener => vscode.window.onDidCloseTerminal(listener),
    },
    acceptOffer: async offer => {
      accepted = offer.currentReleaseId === spec.previous && offer.candidateReleaseId === spec.candidate && offer.delivery.mode === spec.mode;
      return accepted;
    },
    confirmImmediate: async () => false, showFailure: message => errors.push(message), noUpgrade: () => errors.push('Expected a real upgrade offer'), refresh() {},
  });
  try {
    const observedBefore = await control.inspect();
    assert.equal(observedBefore.status, spec.phase === 'install' ? 'missing' : 'ready');
    if (spec.phase === 'upgrade') assert.equal(observedBefore.selected?.releaseId, spec.previous);
    await vscode.commands.executeCommand(prefix + 'insrc.daemon.' + spec.phase);
    const tty = terminal, operationId = actions.operationId();
    assert.ok(tty && operationId, errors.join('\n'));
    const delivery: Array<[RegExp, string]> = spec.mode === 'bundle'
      ? [[/GitHub repository/, 'insors-ai/insrc'], [/Release channel/, 'stable']]
      : [[/Source repository URL:/, spec.source.repository], [/Source branch:/, spec.source.branch]];
    const answers: Array<[RegExp, string]> = spec.phase === 'upgrade'
      ? [[/Upgrade [^\n]+ to [^\n]+\? \[y\/N\]/, 'yes']]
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
    const confirm = /(?:Upgrade|Install) this installation at [^\n]+\? \[y\/N\]/;
    const dependency = /Install and start Ollama [^\n]+\? \[y\/N\]/;
    const optional = await sleepUntil(() => {
      const suffix = text.slice(cursor);
      return dependency.test(suffix) ? 'dependency' : confirm.test(suffix) ? 'confirm' : undefined;
    }, 'Missing installer consent');
    if (optional === 'dependency') await reply(dependency, spec.installOllama ? 'yes' : 'no');
    await reply(confirm, 'yes');
    await sleepUntil(() => /Daemon.{0,80}Repos.{0,80}Workflows/s.test(text), 'The original native terminal did not display the installed TUI');
    const observation = await sleepUntil(async () => {
      const value = await control.inspect({ operationId });
      return value.status === 'ready' && value.selected?.releaseId === spec.candidate && value.daemon?.instanceId ? value : undefined;
    }, 'The installed manager did not report the exact active release');
    tty.sendText('q', false);
    if (spec.phase === 'upgrade') assert.equal(accepted, true);
    writeFileSync(spec.output, JSON.stringify({ ok: true, operationId, packageVersion: spec.packageVersion, scriptSha256: spec.scriptSha256,
      endpoint: spec.endpoint, selected: observation.selected, daemon: observation.daemon, sawTui: true, consent: true, terminal: text }) + '\n', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    writeFileSync(spec.output, JSON.stringify({ ok: false, terminal: text,
      error: error instanceof Error ? error.message : String(error) }) + '\n', { flag: 'wx', mode: 0o600 });
    throw error;
  } finally {
    actions.dispose();
    terminalData.dispose();
    subscriptions.forEach(item => item.dispose());
    terminal?.dispose();
  }
}
