/** Actual native input, production browse controller and same-renderer clocks. */
import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createScratchStore } from '../../../chat/scratch-store.js';
import { createScratchPanels } from '../../scratch-panels.js';
import { registerScratchEditor } from '../../scratch-editor-native.js';
import { ScratchRecoveryStore } from '../../scratch-editor-recovery.js';
import { ScratchLockPreference } from '../../scratch-editor-lock.js';
import type { ScratchpadListQueryRequest } from '../../../../../src/shared/scratchpad-list.js';
import { nativeScratchListModels } from './scratch-native-list-models.js';
import { nativeBrowserAction } from './scratch-native-cdp.js';
import { savedPerformanceQueries, scratchHash } from './scratch-list-performance-data.js';
export function activate() {}
export async function run() {
  const root = process.env['INSRC_NATIVE_FIXTURE_ROOT']!, port = Number(process.env['INSRC_NATIVE_DEBUG_PORT']);
  const source = process.env['INSRC_NATIVE_SAVED_SOURCE']!; assert.equal(source, join(process.env['HOME']!, '.insrc', 'scratches'));
  const store = createScratchStore({ root: source }), models = nativeScratchListModels(store, true), warnings: string[] = [];
  const native = registerScratchEditor({ api: vscode, extensionPath: process.env['INSRC_NATIVE_FIXTURE_EXTENSION']!, store, recovery: new ScratchRecoveryStore(join(root, 'recovery')), preference: new ScratchLockPreference({ get: <T>() => false as T, update: async () => {} }), warn: message => warnings.push(message) });
  const queries: any[] = [], warm: any[] = []; let wire: any, result: Record<string, unknown> = { passed: false, vscode: vscode.version };
  const panels = createScratchPanels({ store, editor: native, list: { ...models.browse, query: async (request: ScratchpadListQueryRequest) => {
    const captured = wire, started = performance.now();
    try {
      const value = await models.browse.query(request);
      queries.push({ requestId: request.requestId, wireId: captured?.requestId, inputAt: captured?.inputAt, queryHash: scratchHash(request.search ?? ''), started, hostRoundTripMs: performance.now() - started, passed: true, totalMatches: value.totalMatches, totalNotes: value.totalNotes, indexEpoch: value.indexEpoch, generation: value.generation, status: value.status }); return value;
    } catch (error) { queries.push({ requestId: request.requestId, wireId: captured?.requestId, inputAt: captured?.inputAt, queryHash: scratchHash(request.search ?? ''), started, hostRoundTripMs: performance.now() - started, passed: false, error: String(error) }); throw error; }
  } }, panels: ({ viewType, title }) => {
    const panel = vscode.window.createWebviewPanel(viewType, title, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
    return { setHtml: html => { panel.webview.html = html; }, reveal: preserve => panel.reveal(undefined, preserve), postMessage: message => panel.webview.postMessage(message), onDidDispose: fn => { panel.onDidDispose(fn); }, onMessage: fn => { panel.webview.onDidReceiveMessage(raw => { if (raw?.payload?.type === 'scratch-search') wire = raw.payload; fn(raw); }); }, dispose: () => panel.dispose() };
  }, logger: { warn: message => warnings.push(message) } });
  const act = (options: Parameters<typeof nativeBrowserAction>[2]) => nativeBrowserAction(port, '#scratch-search', options);
  const inspect = () => act({ expression: "return {query:el.value,state:document.getElementById('scratch-status').getAttribute('data-state'),perf:window.__savedPerf};" });
  const until = async (check: () => Promise<boolean>, label: string) => { const end = performance.now() + 20000; for (;;) { if (await check()) return; assert.ok(performance.now() < end, label); await new Promise(resolve => setTimeout(resolve, 20)); } };
  const persist = async (final = false) => {
    let browser; try { browser = await inspect(); } catch {}
    await writeFile(join(root, final?'search-performance.json':'search-performance-progress.json'), JSON.stringify({ ...result, queries, warm, browser, warnings }, null, 2));
  };
  try {
    await panels.openBrowse(); await until(async () => (await inspect()).state === 'ready', 'Initial full corpus did not render');
    assert.equal(queries.at(-1)?.totalNotes, 1020);
    await act({ expression: `window.__savedPerf={inputs:[],paints:[],cohort:'warm',ordinal:-1};el.addEventListener('input',event=>{const p=window.__savedPerf;const previous=p.inputs.at(-1);if(previous&&!previous.painted)previous.superseded=true;p.inputs.push({query:el.value,observedAt:performance.now(),trusted:event.isTrusted,cohort:p.cohort,ordinal:p.ordinal,painted:false});});window.addEventListener('insrc-scratch-list-painted',event=>{const p=window.__savedPerf,detail=event.detail,last=p.inputs.at(-1);if(last)last.painted=true;p.paints.push({...detail,query:el.value,cohort:p.cohort,ordinal:p.ordinal});});return true;` });
    for (const [ordinal, query] of savedPerformanceQueries().entries()) {
      const before = (await inspect()).perf.paints.length;
      await act({ click: true, expression: `window.__savedPerf.ordinal=${ordinal};return true;`, keys: [{ key: 'a', ctrl: true }], text: query.query });
      await until(async () => { const view = await inspect(); return view.perf.paints.length > before && view.perf.paints.at(-1).query === query.query && ['ready', 'no-matches'].includes(view.state); }, `Missing final paint ${ordinal}`);
      const view = await inspect(), paint = view.perf.paints.at(-1), rpc = queries.find(row => row.wireId === paint.requestId && row.inputAt === paint.inputAt);
      assert.ok(rpc?.passed); assert.equal(rpc.totalMatches, query.expected); assert.equal(rpc.totalNotes, 1020); assert.equal(rpc.status, 'ready');
      assert.ok(paint.paintedAt >= paint.inputAt); assert.equal(paint.indexEpoch, rpc.indexEpoch); assert.equal(paint.generation, rpc.generation);
      warm.push({ ordinal, kind: query.kind, queryHash: scratchHash(query.query), expected: query.expected, requestId: rpc.requestId, wireId: paint.requestId, inputAt: paint.inputAt, paintedAt: paint.paintedAt, paintMs: paint.paintedAt - paint.inputAt, passed: true });
      await persist();
    }
    // Separate, disclosed supersession probe. Only the old reply is held; none
    // of the eighty final measured queries uses an artificial delivery delay.
    await act({ expression: "window.__savedPerf.cohort='superseded-probe';return true;" });
    const gate = models.holdBrowseReply('absent_superseded');
    try {
      await act({ click: true, keys: [{ key: 'a', ctrl: true }], text: 'absent_superseded' }); const held = await gate.reached;
      await act({ click: true, keys: [{ key: 'a', ctrl: true }], text: 'token0000' });
      await until(async () => (await inspect()).perf.paints.at(-1).query === 'token0000', 'Superseding final query did not paint');
      gate.release(); await until(async () => queries.some(row => row.requestId === held.requestId && !row.passed), 'Held old query was not rejected as superseded');
    } finally { gate.release(); }
    result = { ...result, passed: true, expectedFinalCount: 80, noSyntheticFrames: true, clocks: { daemon: 'route admission through full query response readiness, daemon performance.now', renderer: 'production last inputAt through two requestAnimationFrame callbacks, one renderer performance.now; includes150msdebounce' } };
    await persist(true);
  } catch (error) { result = { ...result, passed: false, error: String(error) }; await persist(true); throw error; }
  finally { panels.dispose(); models.dispose(); await native.dispose(); }
}
