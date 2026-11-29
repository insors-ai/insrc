/** Saved-note card presentation, shared by the list shell and render qualification.
 * Actions and request lifetimes belong to the caller; note text is always inert. */
import type { ScratchpadListCard } from '../../../src/shared/scratchpad-list.js';
import { escapeHtml } from './html.js';

export const scratchCardStyles = `
.scratch-card-title { overflow-wrap: anywhere; }
.scratch-card-preview {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  line-height: 1.5;
  max-height: 4.5em;
  overflow: hidden;
}`;

/** The protocol has already bounded title characters and preview UTF8 bytes. */
export function renderScratchCardContent(card: ScratchpadListCard): string {
  return `<div class="scratch-card-title">${escapeHtml(card.titleDisplay)}</div>`
    + `<div class="scratch-card-preview">${escapeHtml(card.previewText)}</div>`;
}
