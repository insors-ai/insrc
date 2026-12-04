import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';
import { nativeBrowserAction } from './fixtures/scratch-native-cdp.js';
async function qualify() {
    const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
    assert.ok(chrome);
    const dir = mkdtempSync(join(tmpdir(), 'insrc-typing-panel-')), evidence = process.env['INSRC_TYPING_PANEL_EVIDENCE'];
    if (evidence)
        mkdirSync(evidence, { recursive: true });
    try {
        await build({ entryPoints: [fileURLToPath(new URL('./fixtures/scratch-typing-panel-browser.ts', import.meta.url))], outfile: join(dir, 'fixture.js'), bundle: true, platform: 'browser', format: 'iife', target: 'chrome120', loader: { '.woff': 'file', '.woff2': 'file', '.ttf': 'file' }, logLevel: 'silent' });
        writeFileSync(join(dir, 'index.html'), '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><script defer src="fixture.js"></script>');
        const output = await runScratchBrowser(chrome, dir, 'scratch-result', '', async (port) => {
            const act = (selector: string, options: Parameters<typeof nativeBrowserAction>[2]) => nativeBrowserAction(port, selector, options);
            const end = Date.now() + 15000;
            while (!(await act('#typing-panel', { mode: 'observe', expression: 'return !!globalThis.typingPanelReady;' })).value) {
                assert.ok(Date.now() < end, 'panel fixture ready');
                await new Promise(r => setTimeout(r, 30));
            }
            const footScroll = await act('.scratch-message-rail', { click: true, keys: [{ key: 'PageDown' }], afterInputExpression: 'return {tabIndex:el.tabIndex,scrollTop:el.scrollTop,active:document.activeElement===el};' });
            assert.equal(footScroll.tabIndex, 0);
            assert.equal(footScroll.active, true);
            const footEnd = Date.now() + 1500;
            let messageScroll = 0;
            do {
                messageScroll = (await act('.scratch-message-rail', { mode: 'observe', expression: 'return el.scrollTop;' })).value;
                if (messageScroll > 0)
                    break;
                await new Promise(r => setTimeout(r, 20));
            } while (Date.now() < footEnd);
            assert.ok(messageScroll > 0, 'long message keyboard scroll');
            const cursorState = `
                const active=document.activeElement, port=el.querySelector('.scratch-content').getBoundingClientRect();
                const visible=[...el.querySelectorAll('.prosemirror-virtual-cursor,.cm-cursor')].filter(c=>c.checkVisibility({checkVisibilityCSS:true})&&c.getBoundingClientRect().height>0&&c.getBoundingClientRect().width>0);
                return {count:visible.length,colors:visible.map(c=>getComputedStyle(c).borderLeftColor),rects:visible.map(c=>c.getBoundingClientRect().toJSON()),native:getComputedStyle(active).caretColor,composing:globalThis.typingPanelCompositions.at(-1)?.type,port:port.toJSON(),text:active.textContent,events:globalThis.typingPanelCompositions};`;
            const singleCursor = async (color: string) => {
                const state = (await act('#typing-panel', { mode: 'observe', expression: cursorState })).value;
                assert.equal(state.count, 1, JSON.stringify(state));
                assert.deepEqual(state.colors, [color]);
                assert.equal(state.native, 'rgba(0, 0, 0, 0)');
                return state;
            };
            let compositionSequence = 0;
            const compose = async (selector: string, color: string) => {
                const before = (await act(selector, { mode: 'observe', expression: 'return el.textContent;' })).value;
                const eventStart = (await act('#typing-panel', { mode: 'observe', expression: 'return globalThis.typingPanelCompositions.length;' })).value;
                const ime = '文' + (++compositionSequence);
                await act(selector, { imeText: ime });
                const during = await singleCursor(color);
                assert.equal(during.composing, 'compositionupdate');
                await act(selector, { text: ime });
                await new Promise(r => setTimeout(r, 60));
                const after = await singleCursor(color);
                assert.equal(after.composing, 'compositionend');
                assert.equal(after.text.replace(ime, ''), before, 'IME commits exactly the composed text');
                for (const type of ['compositionstart', 'compositionupdate'])
                    assert.ok(after.events.slice(eventStart).some((event: {
                        trusted: boolean;
                        type: string;
                    }) => event.trusted && event.type === type), 'trusted ' + type + ' ' + JSON.stringify(after.events.slice(eventStart)));
                return { during, after };
            };
            const carets: unknown[] = [];
            for (const [name, cursor, foreground, background] of [['light', 'rgb(170, 0, 170)', 'rgb(34, 34, 34)', 'rgb(255, 255, 255)'], ['dark', 'rgb(255, 255, 255)', 'rgb(210, 210, 210)', 'rgb(30, 30, 30)'], ['contrast', 'rgb(255, 255, 0)', 'rgb(255, 255, 255)', 'rgb(0, 0, 0)']]) {
                await act('#typing-panel', { expression: `el.style.setProperty('--vscode-editorCursor-foreground',${JSON.stringify(cursor)});el.style.setProperty('--vscode-editor-foreground',${JSON.stringify(foreground)});el.style.setProperty('--vscode-icon-foreground',${JSON.stringify(foreground)});el.style.setProperty('--vscode-editor-background',${JSON.stringify(background)});el.style.background=${JSON.stringify(background)};el.querySelector('.scratch-content').scrollTop=0;return true;` });
                await act('.ProseMirror > p', { click: true, keys: [{ key: 'End' }], text: ' x' });
                const prose = (await act('.ProseMirror', { mode: 'observe', expression: `const c=el.querySelector('.prosemirror-virtual-cursor'),s=c&&getComputedStyle(c);return {native:getComputedStyle(el).caretColor,color:s?.borderLeftColor,display:s?.display,visibility:s?.visibility,width:s?.borderLeftWidth,height:c?.getBoundingClientRect().height,opacity:s?.opacity,focus:el===document.activeElement};` })).value;
                assert.equal(prose.color, cursor, JSON.stringify(prose));
                assert.ok(prose.focus && prose.display !== 'none' && prose.visibility !== 'hidden' && prose.width === '2px' && prose.height > 0, JSON.stringify(prose));
                assert.equal(prose.native, 'rgba(0, 0, 0, 0)');
                const proseIme = await compose('.ProseMirror', cursor!);
                await act('.milkdown-code-block', { expression: "el.scrollIntoView({block:'center'});return true;" });
                await act('.cm-content', { click: true, keys: [{ key: 'End' }], text: ' y' });
                const code = (await act('.cm-editor', { mode: 'observe', expression: `const c=el.querySelector('.cm-cursor'),s=c&&getComputedStyle(c);return {color:s?.borderLeftColor,display:s?.display,visibility:s?.visibility,height:c?.getBoundingClientRect().height,native:getComputedStyle(el.querySelector('.cm-content')).caretColor,focus:el.classList.contains('cm-focused')};` })).value;
                assert.equal(code.color, cursor, JSON.stringify(code));
                assert.ok(code.focus && code.display !== 'none' && code.visibility !== 'hidden' && code.height > 0, JSON.stringify(code));
                assert.equal(code.native, 'rgba(0, 0, 0, 0)');
                const codeIme = await compose('.cm-content', cursor!);
                await act('.scratch-find-bar input', { click: true });
                await new Promise(r => setTimeout(r, 80));
                const blurred = (await act('.cm-editor', { mode: 'observe', expression: "return {focused:el.classList.contains('cm-focused'),cursor:el.querySelector('.cm-cursor')&&getComputedStyle(el.querySelector('.cm-cursor')).display};" })).value;
                assert.equal(blurred.focused, false, JSON.stringify(blurred));
                assert.ok(!blurred.cursor || blurred.cursor === 'none');
                await act('#typing-panel', { expression: 'globalThis.typingPanelLock(true);return true;' });
                const locked = (await act('.ProseMirror', { mode: 'observe', expression: "const c=el.querySelector('.prosemirror-virtual-cursor');return {editable:el.getAttribute('contenteditable'),cursor:c&&getComputedStyle(c).visibility};" })).value;
                assert.equal(locked.editable, 'false');
                assert.ok(!locked.cursor || locked.cursor === 'hidden');
                await act('.cm-content', { click: true });
                const lockedCode = (await act('.cm-editor', { mode: 'observe', expression: "return {layer:getComputedStyle(el.querySelector('.cm-cursorLayer')).visibility,cursor:el.querySelector('.cm-cursor')&&getComputedStyle(el.querySelector('.cm-cursor')).visibility};" })).value;
                assert.equal(lockedCode.layer, 'hidden');
                await act('#typing-panel', { expression: 'globalThis.typingPanelLock(false);return true;' });
                carets.push({ name, prose, proseIme, code, codeIme, blurred, locked });
                await act('.scratch-content', { expression: 'el.scrollTop=0;return true;', ...(evidence ? { screenshot: join(evidence, `panel-${name}.png`) } : {}) });
            }
            await act('#typing-panel', { expression: "el.style.removeProperty('--vscode-editorCursor-foreground');el.querySelector('.scratch-content').scrollTop=0;return true;" });
            await act('.ProseMirror > p', { click: true });
            const fallback = (await act('.ProseMirror', { mode: 'observe', expression: "return getComputedStyle(el.querySelector('.prosemirror-virtual-cursor')).borderLeftColor;" })).value;
            assert.equal(fallback, 'rgb(255, 255, 255)', 'editor foreground cursor fallback');
            const bottoms: unknown[] = [];
            for (const width of [280, 320, 900])
                for (const zoom of [1, 2]) {
                    await act('#typing-panel', { expression: `el.style.width='${width}px';el.style.height=innerHeight/${zoom}+'px';el.style.zoom='${zoom}';return true;` });
                    await act('.ProseMirror', { click: true, keys: [{ key: 'End', ctrl: true }], text: ' bottom' });
                    await new Promise(r => setTimeout(r, 80));
                    const bottom = (await act('#typing-panel', { mode: 'observe', expression: cursorState })).value;
                    assert.equal(bottom.count, 1, JSON.stringify(bottom));
                    assert.ok(bottom.rects[0].top >= bottom.port.top && bottom.rects[0].bottom <= bottom.port.bottom, 'bottom prose caret clears footer ' + JSON.stringify({ width, zoom, bottom }));
                    await act('.milkdown-code-block', { expression: "el.scrollIntoView({block:'center'});return true;" });
                    await act('.cm-content', { click: true, keys: [{ key: 'End', ctrl: true }], text: ' bottom' });
                    await new Promise(r => setTimeout(r, 80));
                    const codeBottom = (await act('#typing-panel', { mode: 'observe', expression: cursorState })).value;
                    assert.equal(codeBottom.count, 1, JSON.stringify(codeBottom));
                    assert.ok(codeBottom.rects[0].top >= codeBottom.port.top && codeBottom.rects[0].bottom <= codeBottom.port.bottom, 'bottom code caret clears footer ' + JSON.stringify({ width, zoom, codeBottom }));
                    bottoms.push({ width, zoom, prose: bottom, code: codeBottom });
                    if (evidence)
                        await act('#typing-panel', { screenshot: join(evidence, `panel-${width}-${zoom}.png`) });
                }
            await act('#typing-panel', { expression: `globalThis.typingPanelCaret=${JSON.stringify(carets)};globalThis.typingPanelBottoms=${JSON.stringify(bottoms)};globalThis.typingPanelDone=true;return true;` });
        }, { width: 1800, height: 1200 });
        const match = /<pre id="scratch-result">([\s\S]*?)<\/pre>/.exec(output);
        assert.ok(match, output);
        const result = JSON.parse(match[1]!.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&'));
        if (evidence)
            writeFileSync(join(evidence, 'panel-runtime.json'), JSON.stringify(result, null, 2));
        return result;
    }
    finally {
        rmSync(dir, { recursive: true, force: true });
    }
}
let result: ReturnType<typeof qualify> | undefined;
const get = () => result ??= qualify();
test('ScratchTypingCaret: trusted prose code and IME typing keeps one theme cursor through focus and lock', async () => { assert.equal((await get()).caret.length, 3); });
test('ScratchBottomMessageRail: fixed accessible footer preserves document geometry and recovery placement', async () => { const r = await get(); assert.equal(r.footer, true); assert.equal(r.geometry.length, 6); });
test('ScratchBottomMessageRail: Find reveals prose dates and real code inside the inner scrollport', async () => { const r = await get(); assert.equal(r.searches.length, 18); assert.equal(r.sourceAuthority, true); });
