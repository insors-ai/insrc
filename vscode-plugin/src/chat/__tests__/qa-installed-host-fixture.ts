/** Only loaded by --extensionTestsPath in this test's isolated actual Code. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { realpathSync, lstatSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { nativeBrowserAction } from '../../panels/__tests__/fixtures/scratch-native-cdp.js';
import { createNativeBrowserObserver } from '../../panels/__tests__/fixtures/scratch-native-observation.js';
import { captureQaGenerationScope } from '../qa-generation-paths.js';
import { openQaPublishedGeneration, readQaVerifiedGeneration, resolveQaPublishedAttachment } from '../qa-generation-selection.js';
import { openQaInstalledPolicy } from '../qa-release-policy.js';
import { qaReleasePayload } from '../qa-release-files.js';
import { qaMetadataHash } from '../qa-origin-binding.js';
import { discoverQaRuntimeLayout } from '../qa-runtime-layout.js';
import { qaRuntimeClosureHash } from '../qa-runtime-preparation.js';
import { runInProcessGroup } from '../../../../src/shared/process-group.js';

const sha = (v: Uint8Array | string) => createHash('sha256').update(v).digest('hex');
export async function run() {
  const planFile = process.env['INSRC_QA_INSTALLED_PLAN']; assert.ok(planFile);
  const p = JSON.parse(await readFile(planFile, 'utf8')), phase = process.env['INSRC_QA_INSTALLED_PHASE'];
  assert.ok(phase === 'first' || phase === 'restart');
  assert.equal(realpathSync(dirname(planFile)), p.root); assert.equal(lstatSync(p.root).uid, process.getuid?.());
  assert.equal(lstatSync(p.root).mode & 0o077, 0); assert.equal(realpathSync(homedir()), p.home);
  assert.equal(realpathSync(join(homedir(), '.insrc')), p.input.insrcHome);
  assert.equal(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath, p.input.workspaceRoot);
  assert.equal(lstatSync(p.paths.queuePath).dev, p.queueIdentity.dev); assert.equal(lstatSync(p.paths.queuePath).ino, p.queueIdentity.ino);
  const port = Number(process.env['INSRC_NATIVE_DEBUG_PORT']); assert.ok(Number.isSafeInteger(port) && port > 0);
  const observe = createNativeBrowserObserver((selector, options) => nativeBrowserAction(port, selector, options));
  const click = async (selector: string) => {
    // Controls may be clipped by the recovery panel's own scroll container even
    // when their rectangles fall inside the overall webview viewport.
    await nativeBrowserAction(port, selector, { expression: 'el.scrollIntoView({block:"nearest",inline:"nearest"});return true;', timeoutMs: 5000 });
    return nativeBrowserAction(port, selector, { click: true, timeoutMs: 5000 });
  };
  const wait = async (check: () => Promise<boolean>, reason: string) => {
    const until = Date.now() + 45_000;
    while (Date.now() < until) { try { if (await check()) return; } catch { /* renderer may still be attaching */ } await new Promise(r => setTimeout(r, 60)); }
    throw Error(reason);
  };
  const target = vscode.extensions.getExtension('insors.insrc-vscode'); assert.ok(target);
  assert.equal(realpathSync(target.extensionUri.fsPath), p.installed);
  const runningCodeSha256 = sha(readFileSync('/proc/self/exe')); assert.equal(runningCodeSha256, p.codeExecutableSha256);
  const record: Record<string, unknown> = { passed: false, phase, vscode: vscode.version, node: process.versions.node, electron: process.versions.electron, platform: process.platform, arch: process.arch, codeExecutable: process.execPath, codeExecutableSha256: runningCodeSha256, installedPath: target.extensionUri.fsPath, productionActivation: false };
  let policy: Awaited<ReturnType<typeof openQaInstalledPolicy>> | undefined;
  const db = new DatabaseSync(p.paths.queuePath, { readOnly: true });
  const heads = async () => {
    const result = new Map<string, any>();
    for (const root of [p.paths.workspaceSessions, p.paths.profileSessions, p.paths.globalSessions]) {
      for (const file of await readdir(root)) if (file.endsWith('.head.json')) {
        const head = JSON.parse(await readFile(join(root, file), 'utf8')); if (!result.has(head.id)) result.set(head.id, { ...head, nativeRoot: root });
      }
    }
    return [...result.values()];
  };
  const original = () => readFile(join(p.paths.workspaceSessions, 's.head.json'), 'utf8').then(JSON.parse);
  const openChat = async (label: string) => {
    await click('#insrc-history');
    await wait(async () => (await observe('#insrc-histmenu', 'return el.textContent;')).includes(label), 'actual installed history must contain ' + label);
    const index = await observe('#insrc-histmenu', 'return Array.from(el.children).findIndex(row=>row.querySelector(".lbl")?.textContent===' + JSON.stringify(label) + ');');
    assert.ok(index >= 0);
    await nativeBrowserAction(port, '#insrc-histmenu [role="menuitem"]:nth-child(' + (index + 1) + ')', { expression: 'if(!el.textContent.includes(' + JSON.stringify(label) + '))throw Error("Unexpected history selection");return true;', click: true });
  };
  const openOriginal = async () => {
    await openChat('kept');
    await wait(async () => !!await observe('.insrc-migration button[title="Review resend of uncertain message 7"]', 'return true;'), 'actual installed host must project the held uncertain row');
  };
  try {
    const generation = await openQaPublishedGeneration(captureQaGenerationScope(p.input));
    assert.equal(readQaVerifiedGeneration(generation).generationId, p.generationId);
    assert.equal(qaMetadataHash(await qaReleasePayload(p.installed)), p.payloadHash);
    let approvalReads = 0;
    policy = await openQaInstalledPolicy({ extensionRoot: p.installed, extensionMode: vscode.ExtensionMode.Production, vscodeVersion: vscode.version, generation, readApproval: async () => { approvalReads++; throw Error('Preapproval installed candidate has no production approval'); } });
    assert.equal(policy.kind, 'disabled'); assert.equal(policy.policy.enabled(), false); assert.deepEqual(policy.policy.qualifications(), []); assert.equal(approvalReads, 0);
    await target.activate(); assert.equal(target.isActive, true);
    await vscode.commands.executeCommand('insrc.chat.open');
    await wait(async () => !!await observe('#insrc-history', 'return true;'), 'actual installed chat webview handshake');
    await openOriginal();
    assert.match(await observe('#insrc-term', 'return el.textContent;'), /kept/);
    assert.match(await observe('#insrc-term', 'return el.textContent;'), /image\.bin/);
    assert.equal((await original()).draft, 'unsent', 'unsupported legacy draft metadata is retained verbatim, not invented as a composer field');
    const sourceRows = (await readFile(join(p.paths.workspaceSessions, 's.rows.ndjson'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
    const ref = sourceRows.find(r => r.role === 'user' && r.attachments?.length)?.attachments[0]; assert.ok(ref);
    const attachment = resolveQaPublishedAttachment(generation, ref); assert.ok(attachment.startsWith(p.paths.attachmentRoot + '/')); assert.notEqual(attachment, ref.path);
    assert.equal(sha(await readFile(attachment)), p.originalAttachmentSha256, 'actual Code resolves historical references into independent generation custody');
    const held = db.prepare("SELECT seq,state,class FROM qa_import_rows ORDER BY seq").all();
    assert.ok(held.some(r => r['seq'] === 7 && r['state'] === 'held'));
    assert.equal(db.prepare('SELECT COUNT(*) n FROM session_leases').get()?.['n'], 0);
    if (phase === 'first') {
      await nativeBrowserAction(port, '#insrc-input', { click: true, text: 'Unsent composer text during recovery' });
      await click('.insrc-migration button[title="Review resend of uncertain message 7"]');
      await wait(async () => !(await observe('.insrc-migration .mg-confirm', 'return el.hidden;')), 'uncertain delivery requires a separate confirmation');
      assert.match(await observe('.insrc-migration .mg-confirm', 'return el.textContent;'), /may already have been delivered/i);
      await click('.insrc-migration button[title="Cancel resend confirmation"]');
      assert.equal(await observe('#insrc-input', 'return el.value;'), 'Unsent composer text during recovery');
      await click('.insrc-migration button[title="Skip held message 2"]');
      await wait(async () => db.prepare('SELECT state FROM qa_import_rows WHERE seq=2').get()?.['state'] === 'skipped', 'explicit native skip is committed');
      await click('.insrc-migration button[title="Continue in an independent new chat"]');
      await wait(async () => (await heads()).some(h => h.recoveryOrigin?.sessionId === 's' && h.mode === 'manual'), 'fresh recovery creates an independent manual head');
      assert.equal((await original()).draft, 'unsent');
      await openOriginal();
    } else {
      assert.equal(db.prepare('SELECT state FROM qa_import_rows WHERE seq=2').get()?.['state'], 'skipped');
      const fresh = (await heads()).find(h => h.recoveryOrigin?.sessionId === 's'); assert.ok(fresh); assert.equal(fresh.mode, 'manual'); assert.equal(fresh.nativeSessionId, undefined);
    }
    assert.equal(db.prepare('SELECT COUNT(*) n FROM messages').get()?.['n'], p.initialQueueMessages, 'GUI actions cannot enqueue any send beyond the actual preserved baseline');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM session_leases').get()?.['n'], 0);
    const uncertain = db.prepare('SELECT state,attempts FROM messages WHERE seq=7').get(); assert.equal(uncertain?.['state'], 'retrying'); assert.equal(uncertain?.['attempts'], 2);
    assert.equal(db.prepare('SELECT state FROM qa_import_rows WHERE seq=7').get()?.['state'], 'held');
    assert.equal(sha(readFileSync(p.sourceHead)), p.sourceHeadSha256);
    const icons = await observe('.insrc-migration', 'return Array.from(el.querySelectorAll("button")).filter(b=>b.getClientRects().length).map(b=>({label:b.getAttribute("aria-label"),title:b.title,text:b.textContent.trim(),color:getComputedStyle(b).color,stroke:getComputedStyle(b.querySelector("svg")).stroke}));');
    assert.ok(icons.length); for (const b of icons) { assert.equal(b.label, b.title); assert.equal(b.text, ''); assert.equal(b.stroke, b.color); }
    const nativeTuples = [];
    for (const provider of ['claude', 'codex', 'vibe'] as const) {
      const layout = await discoverQaRuntimeLayout(provider), artifactHashes: Record<string, string> = {};
      for (const [name, artifact] of Object.entries(layout.artifacts)) artifactHashes[name] = await qaRuntimeClosureHash(artifact.path, artifact.kind, Object.values(layout.artifacts));
      const version = await runInProcessGroup(layout.artifacts['executable']!.path, [...layout.argsPrefix, '--version'], { cwd: p.input.workspaceRoot, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }, timeoutMs: 20_000 });
      assert.equal(version.exitCode, 0); assert.equal(version.timedOut, false);
      const expected = p.nativeTuples[provider].find((t: { permissionMode: string }) => t.permissionMode === 'auto'); assert.ok(expected);
      assert.equal(layout.binaryPath, expected.binaryPath); assert.equal(version.stdout.trim(), expected.version); assert.deepEqual(artifactHashes, expected.artifactHashes);
      nativeTuples.push({ provider, binaryPath: layout.binaryPath, artifactHashes, version: version.stdout.trim(), runConfig: expected.runConfig });
    }
    await openChat(p.qaChatTitle);
    await wait(async () => { const view = await observe('.insrc-qa', 'return {text:el.textContent,values:Array.from(el.querySelectorAll("textarea,input")).map(n=>n.value)};'); return JSON.stringify(view).includes(p.qaDraft); }, 'supported canonical Q&A draft must restore in actual installed Code');
    await nativeBrowserAction(port, '.insrc-migration', { mode: 'observe', screenshot: join(p.root, phase + '.png'), expression: 'return true;' });
    record.passed = true; record.checks = { actualInstalledExtensionActivated: true, publishedGenerationRestored: true, canonicalQaDraftRestored: true, unknownLegacyDraftMetadataRetained: true, attachmentsVisible: true, attachmentAliasBytesVerified: true, sourceBytesUnchanged: true, attemptedRowHeld: true, explicitSkipPersisted: true, cancelledResendHasNoSend: true, independentManualHeadRetained: true, newProviderCalls: 0, installedAuthoringDisabled: true, icons }; record.nativeTuples = nativeTuples; record.heads = (await heads()).map(h => ({ id: h.id, draft: h.draft, mode: h.mode, nativeSessionId: h.nativeSessionId }));
  } catch (error) {
    record.error = String(error); record.stack = error instanceof Error ? error.stack : undefined;
    await nativeBrowserAction(port, 'body', { mode: 'observe', screenshot: join(p.root, phase + '-failure.png'), expression: 'return {text:el.textContent.slice(0,3000)};' }).then(v => { record.failureView = v; }).catch(() => {});
    throw error;
  } finally {
    policy?.dispose(); await policy?.settled(); db.close(); await writeFile(join(p.root, phase + '.json'), JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
  }
}
