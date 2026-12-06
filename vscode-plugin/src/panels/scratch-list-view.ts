import type { ScratchpadListCard, ScratchpadListResult } from '../../../src/shared/scratchpad-list.js';
import { escapeHtml } from './html.js';
import { renderScratchCardContent, scratchCardStyles } from './scratch-card.js';
import { shellHtml } from './shell.js';
import { scratchListBootstrap } from './scratch-list-webview.js';
const DELETE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" d="M3 4h10M6.5 4V2.8A.8.8 0 0 1 7.3 2h1.4a.8.8 0 0 1 .8.8V4M5 4l.6 9.2A.8.8 0 0 0 6.4 14h3.2a.8.8 0 0 0 .8-.8L11 4"/></svg>';
export function renderScratchListCards(cards: readonly ScratchpadListCard[]): string {
  return cards.slice(0, 20).map(card => {
    const id = escapeHtml(card.ref.stableId), name = escapeHtml(card.titleDisplay);
    const date = new Date(card.mtime).toLocaleString();
    const truncation = [card.titleTruncated ? 'Title shortened' : '', card.previewTruncated ? 'Preview shortened' : ''].filter(Boolean).join(' · ');
    return `<article class="scratch-card" data-id="${id}"><button type="button" class="scratch-open" data-id="${id}" title="Open note" aria-label="Open ${name}">`
      + renderScratchCardContent(card) + `<div class="scratch-mtime">Modified ${escapeHtml(date)}</div>`
      + (truncation ? `<div class="scratch-truncated">${truncation}</div>` : '')
      + `</button><button type="button" class="scratch-delete" data-id="${id}" title="Delete" aria-label="Delete ${name}">${DELETE_ICON}</button></article>`;
  }).join('');
}
export function scratchListPresentation(result: ScratchpadListResult, query: string): { state: string; label: string } {
  if (result.status === 'indexing') return { state: 'indexing', label: `Indexing saved notes… Showing ${result.entries.length} available matches; count incomplete.` };
  if (result.status === 'degraded') return { state: 'degraded', label: `Showing ${result.entries.length} matches in available notes; ${result.unavailableCount} notes unavailable. Results incomplete.` };
  if (!result.totalNotes) return { state: 'empty', label: 'No scratchpads yet. Create one from the chat menu.' };
  if (!result.totalMatches) return { state: 'no-matches', label: 'No matches in saved notes.' };
  return { state: 'ready', label: `Showing ${result.entries.length} of ${result.totalMatches} ${query.trim() ? 'matches' : 'saved notes'} · Saved notes` };
}
export function scratchListShell(nonce: string): string {
  return shellHtml('insrc scratchpads', `<section class="scratch-list"><div class="scratch-searchbar"><label for="scratch-search">Search scratchpads</label><div class="scratch-query"><input id="scratch-search" type="search" autocomplete="off" spellcheck="false" aria-label="Search scratchpads"><button id="scratch-clear" type="button">Clear</button><button id="scratch-retry" type="button" hidden>Retry</button></div></div><p id="scratch-status" role="status" aria-live="polite" aria-atomic="true" data-state="loading">Loading saved notes…</p><p id="scratch-notice" role="status" aria-live="polite"></p><div id="scratch-cards" aria-label="Saved scratchpads"></div><p class="scratch-help">Titles: up to 128 characters, including … when clipped. Preview: 3 lines per record. Full saved text is searchable.</p></section><style>${scratchCardStyles}
    .scratch-list{max-width:960px;margin:auto}.scratch-searchbar{position:sticky;top:0;background:var(--vscode-editor-background,#1e1e1e);padding:8px 0;z-index:1}.scratch-query{display:flex;gap:8px;align-items:center;margin-top:6px}.scratch-query input{flex:1;min-width:0;padding:6px;border:1px solid var(--vscode-input-border,#666);background:var(--vscode-input-background,#333);color:var(--vscode-input-foreground,#eee)}
    #scratch-cards{display:grid;gap:10px}.scratch-card{display:flex;align-items:flex-start;border:1px solid var(--vscode-panel-border,#666);border-radius:5px;padding:4px}.scratch-open{display:block;flex:1;min-width:0;text-align:left;background:transparent;color:inherit;padding:10px}.scratch-open:hover{background:var(--vscode-list-hoverBackground,#ffffff0b)}.scratch-open:focus-visible,.scratch-delete:focus-visible{outline:2px solid var(--vscode-focusBorder,#08f);outline-offset:1px}.scratch-card-title{font-weight:600;margin-bottom:6px}.scratch-card-preview{font-weight:normal}.scratch-mtime,.scratch-truncated,.scratch-help{font-size:12px;opacity:.75;margin-top:8px}.scratch-delete{display:flex;align-items:center;justify-content:center;width:30px;height:30px;padding:6px;background:transparent;color:inherit}.scratch-delete svg{width:16px;height:16px}#scratch-notice:empty{display:none}#scratch-status[data-state=error],#scratch-status[data-state=degraded]{color:var(--vscode-editorWarning-foreground,#dcb67a)}
    .scratch-card button[aria-disabled=true]{opacity:.5;cursor:default}
  </style>`, nonce, scratchListBootstrap);
}
