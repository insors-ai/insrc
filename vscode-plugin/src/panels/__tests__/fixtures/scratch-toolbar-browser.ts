import { ScratchEditorPane } from '../../scratch-editor-webview.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
import type { ScratchEditorToHost } from '../../scratch-editor-protocol.js';

const delay = (ms = 20) => new Promise<void>(resolve => setTimeout(resolve, ms));
const wait = async (test: () => boolean, label: string) => { const end = performance.now() + 12_000; while (!test()) { if (performance.now() > end) throw Error(label); await delay(); } };
const ensure = (test: unknown, label: string) => { if (!test) throw Error(label); };
const key = (el: Element, value: string, extra: KeyboardEventInit = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...extra }));
declare global { interface Window { toolbarCaptureReady?: boolean; toolbarCaptureDone?: boolean; toolbarActiveColor?: string; toolbarHandles?: unknown[]; toolbarHistory?: { typed: string; undo: string; redo: string; trusted: boolean }; toolbarTrusted?: { hover: string; active: string; pending: boolean } } }

void (async () => {
 const NativeWorker = Worker; let scans = 0;
 globalThis.Worker = class extends NativeWorker { override postMessage(message: any, transfer: Transferable[] = []) { if (message?.channel === 'scratch-find-v1' && message.kind === 'scan') scans++; super.postMessage(message, transfer); } };
 const root = document.createElement('main'); root.id = 'toolbar-case'; root.style.width = '900px'; document.body.append(root);
 const frames: ScratchEditorToHost[] = [];
 const pane = new ScratchEditorPane(root, { paneSessionId: 'toolbar_case', post: m => frames.push(m) });
 const source = '# Toolbar with a long natural language heading that wraps in narrow editor panes\n\nA note to find. Another note.\n\n- Outer list\n  - Nested list\n    - Deep list item\n\n> Quoted note body.\n\n```text\n    const note = 1;\n        const deeper = 2;\n```\n';
 try {
  const query = root.querySelector<HTMLInputElement>('.scratch-find-bar input')!;
  ensure(query.disabled, 'query is gated during initial load');
  await pane.receive({ type: 'document-state', paneSessionId: 'toolbar_case', version: 1, digest: await scratchBrowserDigest(source), markdown: source, locked: true });
  const view = pane['crepe']!.editor.action(ctx => ctx.get(editorViewCtx)), before = view.state.doc;
  const nav = root.querySelector('nav')!, bar = root.querySelector<HTMLElement>('.scratch-find-bar')!;
  const toggle = root.querySelector<HTMLButtonElement>('.scratch-lock-toggle')!, entry = root.querySelector<HTMLButtonElement>('.scratch-new-entry')!;
  await wait(() => !entry.disabled, 'dated projection ready'); await delay(100);
  ensure(!query.disabled && !bar.hidden && scans === 0 && document.activeElement !== query, 'persistent search must not start a worker or steal focus');
  ensure(!root.querySelector('button[aria-label="Find in note"]') && root.querySelectorAll('.scratch-new-entry').length === 1, 'no launcher or bottom duplicate');
  ensure(entry.closest('nav') === nav && toggle.nextElementSibling === entry, 'adjacent primary actions in toolbar');
  ensure(toggle.querySelector('[data-icon="lock"]') && toggle.getAttribute('aria-pressed') === 'true', 'acknowledged read-only icon/state');
  const lock = async (success: boolean) => {
   const previous = pane['locked']; toggle.click();
   const request = frames.filter((m): m is Extract<ScratchEditorToHost, { type: 'lock' }> => m.type === 'lock').at(-1)!;
   ensure(request && toggle.disabled && entry.disabled && toggle.getAttribute('aria-busy') === 'true' && pane['locked'] === previous && !!toggle.querySelector(`[data-icon="${previous ? 'lock' : 'unlock'}"]`), 'pending lock retains acknowledged icon');
   await pane.receive({ type: 'lock-state', paneSessionId: 'toolbar_case', requestId: request.requestId, locked: success ? request.locked : previous, success, message: success ? '' : 'Fixture lock refusal' });
   ensure(pane['locked'] === (success ? !previous : previous) && !toggle.disabled, 'host acknowledgment owns lock state');
  };
  await lock(false); ensure(toggle.querySelector('[data-icon="lock"]'), 'refused unlock retains lock');
  await lock(true); ensure(toggle.querySelector('[data-icon="unlock"]') && toggle.getAttribute('aria-pressed') === 'false', 'confirmed unlocked icon');
  let codeAt = -1; before.descendants((node, at) => { if(node.type.spec.code)codeAt = at; });
  const codeOwner = view.nodeDOM(codeAt) as HTMLElement; codeOwner.scrollIntoView();
  await wait(() => !!codeOwner.querySelector('.cm-content'), 'real code mounts for indentation checks'); window.scrollTo(0, 0);
  const geometry: any[] = [];
  for (const width of [900, 320, 280]) for (const zoom of [1, 2]) {
   root.style.width = width + 'px'; root.style.zoom = String(zoom); await delay(40);
   const q = query.getBoundingClientRect(), l = toggle.getBoundingClientRect(), n = entry.getBoundingClientRect(), t = nav.getBoundingClientRect();
   const pm = root.querySelector<HTMLElement>('.ProseMirror')!, heading = pm.querySelector('h1')!;
   ensure(q.width > 0 && q.right <= l.left + 1 && l.right <= n.left + 1 && n.right <= t.right + 1 && Math.abs(l.top - n.top) < 1, `toolbar geometry ${width}/${zoom}`);
   const gutter = (heading.getBoundingClientRect().left - pm.getBoundingClientRect().left) / zoom;
   ensure(getComputedStyle(pm).paddingLeft === '16px' && gutter >= 15 && gutter <= 17, `compact gutter ${width}/${zoom}: ${gutter}`);
   for (const control of [...nav.querySelectorAll<HTMLElement>('input,button')].filter(el => el.getClientRects().length)) { const r = control.getBoundingClientRect(); ensure(r.left >= t.left - 1 && r.right <= t.right + 1, `control overflow ${width}/${zoom}`); }
   ensure(root.scrollWidth <= root.clientWidth + 1 && pm.scrollWidth <= pm.clientWidth + 1, `document overflow ${width}/${zoom}: ${root.scrollWidth}/${root.clientWidth}, ${pm.scrollWidth}/${pm.clientWidth}`);
   const lists = [...pm.querySelectorAll<HTMLElement>('.milkdown-list-item-block > .list-item')].map(li => li.getBoundingClientRect().left);
   ensure(lists.length === 3 && lists[0]! < lists[1]! && lists[1]! < lists[2]!, 'nested list indentation retained: ' + JSON.stringify(lists));
   const quote = pm.querySelector('blockquote')!, code = pm.querySelector('.cm-content')!;
   ensure(quote.getBoundingClientRect().left >= heading.getBoundingClientRect().left && code.textContent?.includes('    const note = 1;') && code.textContent.includes('        const deeper = 2;'), 'blockquote and code indentation retained');
   geometry.push({ width, zoom, gutter, documentOverflow: false, listNesting: lists, codeIndentation: true });
  }
  root.style.width = '900px'; root.style.zoom = '1';
  const themes: any[] = [];
  for (const [foreground, disabled, background] of [['rgb(17, 34, 51)', 'rgb(100, 110, 120)', 'rgb(255, 255, 255)'], ['rgb(220, 230, 240)', 'rgb(90, 100, 110)', 'rgb(30, 30, 30)'], ['rgb(255, 255, 0)', 'rgb(160, 160, 160)', 'rgb(0, 0, 0)']]) {
   for (const [name, value] of Object.entries({ '--vscode-icon-foreground': foreground!, '--vscode-editor-foreground': foreground!, '--vscode-disabledForeground': disabled!, '--vscode-editor-background': background!, '--vscode-input-background': background!, '--vscode-input-foreground': foreground!, '--vscode-focusBorder': foreground! })) root.style.setProperty(name, value);
   ensure([...root.querySelectorAll<SVGSVGElement>('svg[data-icon]')].filter(svg => svg.getClientRects().length && !svg.closest('button')?.disabled).every(svg => getComputedStyle(svg).stroke === foreground && svg.getAttribute('stroke') === 'currentColor' && svg.getAttribute('fill') === 'none'), 'all toolbar icons inherit theme');
   entry.disabled = true; ensure(getComputedStyle(entry.querySelector('svg')!).stroke === disabled, 'disabled icon theme'); entry.disabled = false;
   query.focus(); ensure(getComputedStyle(query.parentElement!).outlineColor === foreground, 'focus theme');
   themes.push({ foreground, disabled, background });
  }
  const day = root.querySelector<HTMLButtonElement>('.scratch-day-toggle')!;
  ensure(day.querySelector('[data-icon=expanded]'), 'expanded day uses an owned SVG');
  view.dom.focus(); day.click(); await wait(() => !!day.querySelector('[data-icon=collapsed]'), 'collapsed day uses owned SVG');
  day.click(); await wait(() => !!day.querySelector('[data-icon=expanded]'), 'day expansion SVG restored');
  view.dom.focus(); query.focus(); query.value = 'n'; query.setSelectionRange(1, 1); query.dispatchEvent(new InputEvent('input', { bubbles: true }));
  ensure(query.value === 'n' && query.selectionStart === 1, 'first character/caret preserved');
  await wait(() => bar.dataset['phase'] === 'ready', 'typed query searches');
  key(query, 'Escape'); ensure(!bar.hidden && bar.dataset['phase'] === 'closed' && query.value === 'n' && document.activeElement === view.dom, 'Escape retains visible query and restores focus');
  key(view.dom, 'f', { ctrlKey: true }); ensure(document.activeElement === query && query.selectionStart === 0 && query.selectionEnd === 1, 'CtrlF selects retained query');
  root.querySelector<HTMLButtonElement>('[aria-label="Clear search"]')!.click(); ensure(query.value === '' && bar.dataset['phase'] === 'empty', 'explicit clear');
  ensure(view.state.doc === before && !frames.some(m => ['draft', 'validate-draft', 'save', 'send-selection', 'undo', 'redo'].includes(m.type)), 'toolbar does not mutate or send note');
  root.style.width = 'min(900px, 100%)'; window.scrollTo(0, 0);
  root.style.background = 'var(--vscode-editor-background)'; root.style.color = 'var(--vscode-editor-foreground)';
  root.style.setProperty('--vscode-toolbar-hoverBackground', 'rgb(40, 50, 60)'); root.style.setProperty('--vscode-toolbar-activeBackground', 'rgb(60, 70, 80)');
  toggle.addEventListener('pointerdown', () => { window.toolbarActiveColor = getComputedStyle(toggle).backgroundColor; }, { once: true });
  key(query, 'Escape');
  const trustedInput: boolean[] = []; query.addEventListener('input', event => trustedInput.push(event.isTrusted));
  window.toolbarCaptureReady = true;
  await wait(() => window.toolbarCaptureDone === true, 'trusted hover/click capture');
  ensure(window.toolbarTrusted?.hover === 'rgb(40, 50, 60)' && window.toolbarTrusted.active === 'rgb(60, 70, 80)' && window.toolbarTrusted.pending, 'trusted theme hover/active and pending controls: ' + JSON.stringify(window.toolbarTrusted));
  ensure(window.toolbarHistory?.typed === 'alpha' && window.toolbarHistory.undo === '' && window.toolbarHistory.redo === 'alpha' && window.toolbarHistory.trusted && trustedInput.length >= 3 && trustedInput.every(Boolean), 'real query Undo/Redo values and trusted input: ' + JSON.stringify(window.toolbarHistory));
  ensure(view.state.doc === before && !frames.some(m => ['draft', 'validate-draft', 'save', 'send-selection', 'undo', 'redo'].includes(m.type)), 'native query history stays local');
  const pre = document.createElement('pre'); pre.id = 'scratch-result'; pre.textContent = JSON.stringify({ geometry, themes, layout: true, persistentSearch: true, lockConfirmation: true, trusted: window.toolbarTrusted, nativeHistory: window.toolbarHistory, blockHandles: window.toolbarHandles }); document.body.append(pre);
 } finally { await pane.dispose(); root.remove(); }
})().catch(error => { const pre = document.createElement('pre'); pre.id = 'scratch-error'; pre.textContent = String(error?.stack ?? error); document.body.append(pre); });
