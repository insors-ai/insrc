import { createNativeBrowserObserver } from './scratch-native-observation.js';
/** Real native input and production saved-list IPC, with retained checkpoints. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import type { ScratchStore } from '../../../chat/scratch-store.js';
import type { ScratchPanels } from '../../scratch-panels.js';
import type { createScratchRefresh } from '../../scratch-refresh.js';
import type { nativeBrowserAction } from './scratch-native-cdp.js';
import type { nativeScratchListModels } from './scratch-native-list-models.js';
import type { registerScratchEditor } from '../../scratch-editor-native.js';
const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
export async function savedListNativeChecks(deps: {
  store: ScratchStore; panels: ScratchPanels; refresh: ReturnType<typeof createScratchRefresh>; native: ReturnType<typeof registerScratchEditor>;
  holdBrowseReply: ReturnType<typeof nativeScratchListModels>['holdBrowseReply'];
  chatHost: { open(): unknown }; open(id: string): Promise<string>;
  act(selector: string, options?: Parameters<typeof nativeBrowserAction>[2]): Promise<any>;
  setTitlePrompt(prompt: () => Promise<string | undefined>): void;
  calls: { method: string; requestId?: string }[]; checks: Record<string, unknown>;
}) {
  const { store, panels, act } = deps, token2 = randomUUID().replaceAll("-", ""), savedTerm = `saved_${token2}`, dirtyTerm = `draft_${token2}`, externalTerm = `external_${token2}`;
  const checks = deps.checks;
  const observe=createNativeBrowserObserver(act);
  const until2 = async <T>(work: () => Promise<T>, accepts: (value: T) => boolean, label: string): Promise<T> => {
    const end = performance.now() + 2e4;
    for (; ; ) {
      const value = await work();
      if (accepts(value)) return value;
      assert.ok(performance.now() < end, label);
      await new Promise((resolve5) => setTimeout(resolve5, 30));
    }
  };
  const view = () => observe("#scratch-status", "return {state:el.getAttribute('data-state'),label:el.textContent,query:document.getElementById('scratch-search').value,ids:[...document.querySelectorAll('.scratch-card')].map(card=>card.getAttribute('data-id')),text:document.getElementById('scratch-cards').textContent};");
  const search = async (query: string, matches2: number) => {
    await panels.openBrowse();
    await act("#scratch-search", { click: true, keys: [{ key: "a", ctrl: true }], text: query });
    return until2(view, (value) => value.query === query && value.state !== "loading" && value.state !== "error" && (matches2 === 0 ? value.state === "no-matches" : value.ids.length === matches2), "Current saved search did not complete");
  };
  const openMenu = async () => {
    deps.chatHost.open();
    const state2 = await observe("#insrc-scratchmenu", "return el.classList.contains('open');");
    if (!state2) await act("#insrc-scratch", { click: true });
    await until2(()=>observe('#insrc-scratchmenu', "return {open:el.classList.contains('open'),loading:el.textContent.includes('Loading'),unavailable:el.textContent.includes('unavailable'),newAction:!!el.querySelector('[aria-label=\"New scratchpad\"]')};"),value=>value.open&&!value.loading&&!value.unavailable&&value.newAction,'Current menu did not finish rendering');
  };
  const before = new Set((await store.listScratches()).map((row) => row.id));
  deps.setTitlePrompt(async () => vscode.window.showInputBox({ prompt: "Native saved search title" }));
  await openMenu();
  await act('#insrc-scratchmenu [aria-label="New scratchpad"]', { click: true });
  await act(".quick-input-widget .quick-input-box input", { click: true, text: `Native saved flow ${token2}`, afterTextKeys: [{ key: "Enter" }] });
  const rows = await until2(() => store.listScratches(), (value) => value.some((row) => !before.has(row.id)), "Real New did not create its file");
  const entry = rows.find((row) => !before.has(row.id)); assert.ok(entry);
  deps.setTitlePrompt(async () => void 0);
  const resolved = await store.resolveScratch(entry.id), uri = vscode.Uri.file(resolved.filePath);
  await until2(async () => {
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    return input instanceof vscode.TabInputCustom && input.uri.toString() === uri.toString();
  }, (value) => value, "Real New did not open its native custom editor");
  const created = await readFile(resolved.filePath);
  checks["create"] = { id: entry.id, sourceHash: hash(created), autoOpenedNative: true };
  const content = `# Saved projection ${token2}

Visible first paragraph.

Visible second paragraph.

${savedTerm}
`;
  const doc = await vscode.workspace.openTextDocument(uri);
  const setup = new vscode.WorkspaceEdit();
  setup.replace(uri, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), content);
  assert.equal(await vscode.workspace.applyEdit(setup), true);
  assert.equal(await doc.save(), true);
  assert.equal(await readFile(resolved.filePath, "utf8"), content);
  await deps.refresh.request({ ref: resolved.ref });
  let state = await search(savedTerm, 1);
  assert.ok(state.ids.includes(entry.id));
  assert.ok(!state.text.includes(savedTerm), "Hidden saved text must be searchable beyond the three-line preview");
  checks["wholeSavedSearch"] = { hiddenSavedMatch: true, previewDoesNotContainTerm: true };
  const clearGate = deps.holdBrowseReply(savedTerm), oldClearRead = panels.refreshBrowse();
  try {
    const actual = await clearGate.reached; assert.equal(actual.totalMatches, 1); assert.equal(actual.entries[0]?.ref.stableId, entry.id);
    await act('#scratch-search', { click:true,expression: 'window.__savedSearchInput=el;return true;' });
    await act('#scratch-clear', { click: true });
    await until2(view, value => value.query === '' && value.state === 'ready', 'Clear did not supersede the held real RPC');
    clearGate.release(); await oldClearRead;
    assert.equal((await view()).query, '');
    assert.equal(await observe('#scratch-search', 'return el===window.__savedSearchInput&&document.activeElement===el;'), true);
    checks['lateReplyAfterClear'] = { requestId: actual.requestId, indexEpoch: actual.indexEpoch, generation: actual.generation, actualWireReply: true, currentQuery: '', sameInputAndFocus: true };
  } finally { clearGate.release(); }
  let pane = await deps.open(entry.id);
  if (await observe(`${pane} .ProseMirror`, "return el.getAttribute('contenteditable');") !== "true") await act(`${pane} [aria-label="Edit scratchpad"]`, { click: true });
  await until2(() => observe(`${pane} .ProseMirror`, "return el.getAttribute('contenteditable');"), (value) => value === "true", "Native editor did not finish unlocking");
  await act(`${pane} .ProseMirror`, { expression: "el.focus();const range=document.createRange();range.selectNodeContents(el.querySelector('p'));range.collapse(false);getSelection().removeAllRanges();getSelection().addRange(range);return true;", text: dirtyTerm + " " });
  await until2(async () => doc.isDirty && doc.getText().includes(dirtyTerm), (value) => value, "Actual rich edit did not become dirty");
  const savedBytes = await readFile(resolved.filePath);
  assert.equal(hash(savedBytes), hash(content));
  state = await search(dirtyTerm, 0);
  assert.equal(state.query, dirtyTerm);
  checks["savedOnlyWhileDirty"] = { sourceUnchanged: true, draftNotSearchable: true };
  pane = await deps.open(entry.id);
  await act(`${pane} .ProseMirror`, { expression: "el.focus();return true;", keys: [{ key: "s", ctrl: true }] });
  await until2(async () => !doc.isDirty && (await readFile(resolved.filePath, "utf8")).includes(dirtyTerm), (value) => value, "Native Ctrl+S did not save its captured draft");
  await search(dirtyTerm, 1);
  checks["nativeSave"] = { savedDraftSearchable: true, sourceHash: hash(await readFile(resolved.filePath)) };
  const external = await readFile(resolved.filePath, "utf8") + `
${externalTerm}
`;
  await writeFile(resolved.filePath, external);
  const { createScratchListClient: createScratchListClient2 } = await import('../../../chat/scratch-list-client.js');
  const observer = createScratchListClient2();
  try {
    await until2(() => observer.query({ protocolVersion: 1, requestId: randomUUID(), surface: "panel", limit: 20, search: externalTerm }), (value) => value.totalMatches === 1, "External saved change did not converge");
  } finally {
    observer.dispose();
  }
  await search(externalTerm, 1);
  checks["externalChange"] = { watcherConverged: true, sourceHash: hash(await readFile(resolved.filePath)) };
  // Search verifies daemon convergence independently of VS Code's open-file
  // refresh. Explicitly reload this clean native document before editing it;
  // otherwise the native save conflict guard correctly refuses stale source.
  pane = await deps.open(entry.id); assert.equal(doc.isDirty, false);
  await vscode.commands.executeCommand('workbench.action.files.revert');
  await until2(async()=>doc.getText(), value=>value===external, 'Native clean reload did not load external source');
  await until2(()=>observe(`${pane} .ProseMirror`, 'return el.textContent;'),value=>value.includes(externalTerm),'Native renderer did not load external source');
  await panels.openBrowse();
  await act("#scratch-clear", { click: true });
  await until2(view, (value) => value.query === "" && value.state === "ready" && value.ids.includes(entry.id), "Clear did not restore saved recents");
  await act(`.scratch-open[data-id="${entry.id}"]`, { click: true });
  await until2(async () => {
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    return (input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText) && input.uri.toString() === uri.toString();
  }, (value) => value, "Card did not open the exact native URI");
  checks["clearAndOpen"] = { clear: true, exactNativeUri: uri.toString() };
  pane = await deps.open(entry.id);
  await act(`${pane} .ProseMirror`, { expression: "el.focus();const range=document.createRange();range.selectNodeContents(el.querySelector('p'));range.collapse(false);getSelection().removeAllRanges();getSelection().addRange(range);return true;", text: "cancelled_delete_draft " });
  await until2(async () => doc.isDirty, (value) => value, "Delete-cancellation setup did not become dirty");
  const beforeCancel = hash(await readFile(resolved.filePath));
  await search(externalTerm, 1);
  await act(`.scratch-delete[data-id="${entry.id}"]`, { expression: "window.__savedDeleteButton=el;return true;", click: true });
  await until2(() => observe("#scratch-notice", "return el.textContent;"), (value) => value.includes("Deletion cancelled"), "Native dirty deletion was not cancelled");
  assert.equal(hash(await readFile(resolved.filePath)), beforeCancel);
  assert.ok(doc.isDirty);
  assert.ok(doc.getText().includes("cancelled_delete_draft"));
  assert.equal((await view()).query, externalTerm);
  assert.equal(await observe(`.scratch-delete[data-id="${entry.id}"]`, "return el===window.__savedDeleteButton&&document.activeElement===el;"), true);
  checks["cancelDelete"] = { sourceUnchanged: true, draftRetained: true, queryRetained: true, sameRowAndFocus: true };
  pane = await deps.open(entry.id);
  await act(`${pane} .ProseMirror`, { expression: "el.focus();return true;", keys: [{ key: "s", ctrl: true }] });
  await until2(async () => !doc.isDirty, (value) => value, "Explicit save before clean delete did not finish");
  await vscode.commands.executeCommand("workbench.action.splitEditorRight");
  const unrelated = vscode.Uri.file(join(process.env["INSRC_NATIVE_FIXTURE_ROOT"], "workspace", "unrelated-saved-list.md"));
  await writeFile(unrelated.fsPath, "# Unrelated native tab\n");
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(unrelated), vscode.ViewColumn.One);
  const matches = () => vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => {
    const input = tab.input;
    return (input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText) && input.uri.toString() === uri.toString();
  });
  assert.ok(matches().length >= 2, "Clean deletion qualification needs matching tabs in multiple groups");
  await search(externalTerm, 1);
  await act(`.scratch-delete[data-id="${entry.id}"]`, { click: true });
  await until2(async () => readFile(resolved.filePath).then(() => false, () => true), (value) => value, "Clean delete did not unlink its guarded source");
  await until2(async () => matches().length, (value) => value === 0, "Exact matching native tabs remained after delete");
  state = await until2(view, (value) => value.query === externalTerm && value.state === "no-matches" && !value.ids.includes(entry.id), "Confirmed delete did not refill the current query");
  assert.ok(vscode.window.tabGroups.all.some((group) => group.tabs.some((tab) => {
    const input = tab.input;
    return input instanceof vscode.TabInputText && input.uri.toString() === unrelated.toString();
  })));
  await openMenu();
  await until2(() => observe("#insrc-scratchmenu", `return {loading:el.textContent.includes('Loading'),unavailable:el.textContent.includes('unavailable'),present:!!el.querySelector('[data-id="${entry.id}"]')};`), (value) => !value.loading && !value.unavailable && !value.present, "Shared recent menu resurrected the deleted note");
  checks["cleanDelete"] = { allExactTabsClosed: true, unrelatedRetained: true, sourceRemoved: true, currentQueryRetained: true, menuRefreshed: true };
  const lateTerm = `late_${token2}`, late = await store.createScratch('Late real reply', `# Late real reply\n\n${lateTerm}\n`), lateSource = await store.resolveScratch(late.id);
  await deps.native.openDocument(late.id); await deps.refresh.request({ ref: lateSource.ref }); await search(lateTerm, 1);
  await act('#scratch-search', { click:true,expression: 'window.__savedSearchInput=el;return true;' });
  const mutationGate = deps.holdBrowseReply(lateTerm), oldMutationRead = panels.refreshBrowse();
  try {
    const actual = await mutationGate.reached; assert.equal(actual.entries[0]?.ref.stableId, late.id);
    assert.equal(await deps.native.deleteDocument(late.id), 'deleted');
    await until2(view, value => value.query === lateTerm && value.state === 'no-matches', 'Deletion did not publish its newer real generation');
    mutationGate.release(); await oldMutationRead;
    const current = await view(); assert.equal(current.query, lateTerm); assert.equal(current.state, 'no-matches'); assert.ok(!current.ids.includes(late.id));
    assert.equal(await observe('#scratch-search', 'return el===window.__savedSearchInput&&document.activeElement===el;'), true);
    await assert.rejects(readFile(lateSource.filePath), { code: 'ENOENT' });
    checks['lateReplyAfterMutation'] = { requestId: actual.requestId, indexEpoch: actual.indexEpoch, generation: actual.generation, actualWireReply: true, deletedRowNotResurrected: true, sameQueryInputAndFocus: true };
  } finally { mutationGate.release(); }
  assert.ok(deps.calls.some((call) => call.method === "scratchpad.list.query"));
  assert.ok(deps.calls.some((call) => call.method === "scratchpad.list.reconcile"));
  assert.ok(deps.calls.every((call) => Object.values({ a: "scratchpad.list.capabilities", b: "scratchpad.list.query", c: "scratchpad.list.reconcile", d: "scratchpad.list.cancel" }).includes(call.method)));
  checks["ipc"] = { calls: deps.calls, noDefaultSearchOrRegistryCalls: true };
  return checks;
}

