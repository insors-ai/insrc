import { ScratchEditorPane } from '../../scratch-editor-webview.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { scratchBrowserDigest } from './scratch-browser-digest.js';
const delay = (ms = 20) => new Promise<void>(r => setTimeout(r, ms));
async function wait(check: () => boolean, label: string) {
    const end = performance.now() + 15000;
    while (!check()) {
        if (performance.now() > end)
            throw Error(label);
        await delay();
    }
}
const ensure = (value: unknown, label: string) => {
    if (!value)
        throw Error(label);
};
void (async () => {
    const compositions: {
        type: string;
        trusted: boolean;
        target: string;
    }[] = [];
    for (const type of ['compositionstart', 'compositionupdate', 'compositionend'])
        document.addEventListener(type, event => compositions.push({ type, trusted: event.isTrusted, target: (event.target as HTMLElement).className }));
    const root = document.createElement('main');
    root.id = 'typing-panel';
    document.body.append(root);
    let version = 1, pane: ScratchEditorPane;
    const frames: any[] = [];
    const source = '# Typing panel\n\n## 2026-12-04\n\n### 2026-12-04T14:50:59.999+05:30\n\nEditable body starts here.\n\n' + Array.from({ length: 50 }, (_, i) => `Padding paragraph ${i}.`).join('\n\n') + '\n\n```text\n' + Array.from({ length: 60 }, (_, i) => `const code_line_${i} = ${i};`).join('\n') + '\nconst innercodeneedle = 1;\n```\n\nfooterneedle last line.\n';
    pane = new ScratchEditorPane(root, { paneSessionId: 'typing_panel', post: message => {
            frames.push(message);
            if (message.type === 'draft' && message.apply)
                queueMicrotask(() => { void scratchBrowserDigest(message.markdown).then(digest => pane.receive({ type: 'apply-ack', paneSessionId: 'typing_panel', draftSeq: message.draftSeq, editId: message.editId, version: ++version, digest, markdown: message.markdown })); });
            if (message.type === 'lock')
                queueMicrotask(() => { void pane.receive({ type: 'lock-state', paneSessionId: 'typing_panel', requestId: message.requestId, locked: message.locked, success: true, message: '' }); });
        } });
    try {
        await pane.receive({ type: 'document-state', paneSessionId: 'typing_panel', version, digest: await scratchBrowserDigest(source), markdown: source, locked: false });
        await wait(() => root.querySelectorAll('.scratch-date-label').length === 2, 'panel ready');
        const view = pane['crepe']!.editor.action(ctx => ctx.get(editorViewCtx)), scroll = pane['scrollport'], footer = pane['messages'];
        ensure(footer.parentElement === root && footer.contains(pane['status']) && footer.contains(pane['dayStatus']) && !root.querySelector(':scope > .scratch-status,:scope > .scratch-day-status'), 'messages only in footer');
        ensure(footer.tabIndex === 0 && footer.getAttribute('role') === 'region' && footer.getAttribute('aria-label') === 'Editor messages', 'footer accessible scroll region');
        ensure(pane['retainedDraft'].parentElement === scroll && pane['retainedSelection'].parentElement === scroll && !view.dom.contains(pane['retainedDraft']), 'retention outside source');
        const geometry: any[] = [];
        for (const width of [280, 320, 900])
            for (const zoom of [1, 2]) {
                root.style.width = width + 'px';
                root.style.height = innerHeight / zoom + 'px';
                root.style.zoom = String(zoom);
                scroll.scrollTop = 40;
                await delay(40);
                const title = view.dom.querySelector('h1')!, before = title.getBoundingClientRect().top, selection = view.state.selection, top = root.querySelector('nav')!.getBoundingClientRect().top, bottom = footer.getBoundingClientRect().bottom;
                for (const [text, error, day] of [['', false, ''], ['Waiting for a typing gap…', false, 'Preparing day sections.'], ['Checking…', false, ''], ['Error retained. '.repeat(80), true, 'Secondary diagnostic.']] as const) {
                    pane['status'].textContent = text;
                    pane['status'].setAttribute('role', error ? 'alert' : 'status');
                    pane['dayStatus'].textContent = day;
                    pane['dayStatus'].hidden = !day;
                    await delay();
                    ensure(Math.abs(footer.getBoundingClientRect().height / zoom - 48) < .1, '48px footer');
                    ensure(title.getBoundingClientRect().top === before && scroll.scrollTop === 40 && view.state.selection === selection, 'message cannot move document/selection');
                    ensure(root.querySelector('nav')!.getBoundingClientRect().top === top && footer.getBoundingClientRect().bottom === bottom, 'fixed controls');
                    ensure(Math.abs(scroll.getBoundingClientRect().bottom - footer.getBoundingClientRect().top) < 1, 'reserved footer, no overlay');
                }
                ensure(footer.scrollHeight > footer.clientHeight, 'long error has scrollable content');
                ensure(Math.abs(root.getBoundingClientRect().width - width * zoom) < 1, 'actual requested width');
                geometry.push({ width, zoom, footer: footer.getBoundingClientRect().height / zoom, stable: true });
            }
        root.style.width = 'min(900px,100%)';
        root.style.height = '100vh';
        root.style.zoom = '1';
        scroll.scrollTop = 0;
        pane['dayStatus'].hidden = true;
        const retainedError = 'Asset error retained while typing. ' + 'Long diagnostic detail. '.repeat(100);
        pane['assetError'](new Error(retainedError));
        footer.scrollTop = 0;
        Object.assign(globalThis, { typingPanelCompositions: compositions, typingPanelReady: true, typingPanelDone: false, typingPanelState: () => ({ pending: pane['state']?.hasPending, locked: pane['locked'], error: pane['status'].textContent }), typingPanelLock: (locked: boolean) => pane['setLocked'](locked) });
        await wait(() => !!(globalThis as any).typingPanelDone, 'trusted caret and footer checks');
        ensure(pane['status'].textContent === retainedError && pane['status'].getAttribute('role') === 'alert', 'progress cannot clear active error');
        pane['clearActionFailure']();
        pane['setLocked'](false);
        const input = pane['findBar'].query, find = pane['find'];
        const searches: any[] = [];
        for (const width of [280, 320, 900])
            for (const zoom of [1, 2]) {
                root.style.width = width + 'px';
                root.style.height = innerHeight / zoom + 'px';
                root.style.zoom = String(zoom);
                await delay(40);
                for (const [query, selector] of [['footerneedle', '.scratch-find-prose.scratch-find-current'], ['04, December 2026 14:50', '.scratch-find-date.scratch-find-current'], ['innercodeneedle', '.cm-editor .scratch-find-current']] as const) {
                    input.focus();
                    input.value = query;
                    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
                    await wait(() => !!find.current && !find.canReveal(find.current) && !!root.querySelector(selector), 'inner Find ' + query);
                    await delay(50);
                    const mark = root.querySelector(selector)!.getBoundingClientRect(), bounds = scroll.getBoundingClientRect();
                    ensure(mark.top >= bounds.top - 1 && mark.bottom <= bounds.bottom + 1, 'Find target clears toolbar/footer ' + query + ' ' + JSON.stringify({ mark: mark.toJSON(), bounds: bounds.toJSON() }));
                    ensure(scroll.scrollTop > 0 && window.scrollY === 0, 'Find scrolls inner region only');
                    for (const box of root.querySelectorAll<HTMLElement>('.scratch-find-overlay i')) {
                        const r = box.getBoundingClientRect();
                        ensure(r.top >= bounds.top - 1 && r.bottom <= bounds.bottom + 1, 'overlay clipped to scrollport');
                    }
                    searches.push({ width, zoom, query, visible: true });
                }
            }
        ensure(!frames.some(m => m.type === 'send-selection' || m.type === 'save'), 'no automatic Send/save');
        const pre = document.createElement('pre');
        pre.id = 'scratch-result';
        pre.textContent = JSON.stringify({ caret: (globalThis as any).typingPanelCaret, footer: true, geometry, bottoms: (globalThis as any).typingPanelBottoms, searches, sourceAuthority: true });
        document.body.append(pre);
    }
    finally {
        await pane.dispose();
        root.remove();
    }
})().catch(error => { const pre = document.createElement('pre'); pre.id = 'scratch-error'; pre.textContent = String(error?.stack ?? error); document.body.append(pre); });
