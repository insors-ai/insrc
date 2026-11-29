import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scratchCardStyles, renderScratchCardContent } from '../scratch-card.js';
import { scratchpadCard, projectScratchpad } from '../../../../src/scratchpads/projection.js';
import { HOME_SCRATCHPAD_SCOPE } from '../../../../src/shared/scratchpad-identity.js';
import { runScratchBrowser } from './fixtures/scratch-browser-runner.js';

test('scratch card Chromium renderer clamps wrapped preview to three visible lines and keeps source markup inert', async () => {
  const chrome = process.env['INSRC_CHROME_BIN'] ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
  assert.ok(chrome, 'Chromium is required for visible-line qualification');
  const dir = mkdtempSync(join(tmpdir(), 'scratch-card-browser-'));
  try {
    const cards = ['🙂'.repeat(5000), 'one\n\nthree', '<img src=x onerror="window.injected=true">' + 'wrapped '.repeat(200)].map(body => {
      const content = '# ' + '🙂'.repeat(129) + '\n\n' + body;
      return scratchpadCard(projectScratchpad({ ref: { repo: HOME_SCRATCHPAD_SCOPE, stableId: 'card.md' }, filePath: '/fixture/card.md', bytes: Buffer.from(content), content, sourceDigest: 'a'.repeat(64), stat: { isFile: true, ino: 1, size: Buffer.byteLength(content), mtimeMs: 1, identity: { dev: '1', ino: '1', mtimeNs: '1', ctimeNs: '1' } } }));
    });
    writeFileSync(join(dir, 'index.html'), `<!doctype html><meta charset="utf-8"><style>${scratchCardStyles}
      .card { width: 180px; font: 16px monospace; }</style>${cards.map(card => `<section class="card">${renderScratchCardContent(card)}</section>`).join('')}
      <script>requestAnimationFrame(()=>requestAnimationFrame(()=>{
        const result = { injected: Boolean(window.injected), images: document.querySelectorAll('img').length,
          rows: [...document.querySelectorAll('.card')].map(card=>{
            const preview=card.querySelector('.scratch-card-preview');
            return { height: preview.clientHeight, scroll: preview.scrollHeight, line: parseFloat(getComputedStyle(preview).lineHeight),
              titleCharacters: [...card.querySelector('.scratch-card-title').textContent].length, text: preview.textContent };
          }) };
        const out=document.createElement('pre');out.id='scratch-result';out.textContent=JSON.stringify(result);document.body.append(out);
      }));</script>`);
    const html = await runScratchBrowser(chrome, dir);
    const match = html.match(/<pre id="scratch-result">([\s\S]*?)<\/pre>/); assert.ok(match, html);
    const data = JSON.parse(match[1]!.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    assert.equal(data.injected, false); assert.equal(data.images, 0);
    for (const row of data.rows) { assert.ok(row.height <= 3 * row.line + 1, JSON.stringify(row)); assert.equal(row.titleCharacters, 128); }
    for (const index of [0, 2]) assert.ok(data.rows[index].scroll > data.rows[index].height, 'Long physical line must actually wrap beyond the visible clamp');
    assert.equal(data.rows[1].text, 'one\n\nthree'); assert.equal(data.rows[1].height, 3 * data.rows[1].line);
    assert.equal(data.rows[0].text, '🙂'.repeat(4096));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
