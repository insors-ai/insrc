/**
 * Story E20260926f9563bf5:S001 / sc1 — the webview-side render layer (t1 foundation).
 *
 * The single view-time rendering seam the chat overhaul builds on: a typed per-row
 * view-model ({@link RowViewModel}), a {@link RenderRegistry} that dispatches each
 * row kind to an inline {@link RowRenderer} (falling back to the flat `line()`
 * writer for any unmapped kind), and a {@link RenderHost} exposing the shared
 * icon-only chevron collapse primitive. S003 registers the concrete
 * markdown/JSON/role/collapse renderers and S004 the approval-card renderer into
 * the SAME registry, so the agreed mock (k5) + locked directions (k6) are
 * implemented once and cannot drift.
 *
 * t1 provides ONLY the mechanism: the types, the registry (with `line()` registered
 * as the 'fallback' renderer), and the collapse primitive. `toViewModel` and the
 * user/assistant-text/tool-command renderers land in t4; the approval renderer +
 * permission wiring in S004.
 *
 * Single-source parity mirrors {@link markerWebviewSource} (markers.ts): the host
 * owns the types here and {@link renderRegistryWebviewSource} emits the equivalent
 * JS-source factory the ONE nonce'd webview bootstrap embeds inline (k1 — no
 * import, no remote origin, textContent/className only, never innerHTML). A unit
 * test evals the factory and drives it against a fake document, so the webview
 * render logic is verified without a real DOM.
 */
import type { TranscriptEntry } from './session-store.js';
import type { TurnEvent } from './stream-events.js';
import { qaHistoryKey, qaHistoryKeySource } from './qa-history-key.js';
import { qaRecoveryUiSource } from './qa-recovery-ui.js';
import { qaWidgetClientSource } from './qa-widget-client.js';
import { MARKER_CLASS } from './markers.js';
import { COLLAPSED_LINES } from './diff-sections.js';
import { LINK_MARKUP_SOURCE } from './link-markup.js';
import { DIFF_HIGHLIGHT_SOURCE } from './diff-highlight.js';

/** The two conversational roles a message row can carry. */
export type ChatRole = 'user' | 'assistant';

/**
 * Every row kind the registry can render. S001 registers 'user', 'assistant-text',
 * 'tool-command' (t4) and 'fallback' (t1); S003 fills the markdown/JSON/result/diff
 * kinds and S004 the 'approval' kind. Any kind with no registered renderer routes to
 * 'fallback' (the flat line() writer), so no current row kind ever regresses (k2).
 */
export type RowKind =
  | 'user'
  | 'assistant-text'
  | 'assistant-markdown'
  | 'assistant-json'
  | 'tool-command'
  | 'tool-result'
  | 'inline-diff'
  | 'diff'
  | 'approval'
  | 'permission-outcome'
  | 'selection-request'
  | 'selection-outcome'
  | 'progress'
  | 'fallback';

/**
 * The view-time model a renderer consumes. Derived from the plain durable transcript
 * or a live TurnEvent at VIEW time and never persisted (k4).
 */
export interface RowViewModel {
  readonly kind: RowKind;
  readonly role?: ChatRole;
  readonly text: string;
  readonly cssClass?: string;
  readonly collapsible: boolean;
  readonly meta?: Readonly<Record<string, unknown>>;
}

/**
 * The host a renderer is handed: the shared collapse/chevron primitive plus the sc1
 * design tokens. Renderers build inline DOM through it (textContent/className only).
 */
export interface RenderHost {
  /**
   * Wrap `el` in the shared collapse container with the icon-only chevron (▸/▾)
   * toggle (k6 a). `defaultCollapsed` clamps the content to a 3-line preview (k6 b).
   */
  collapsible(el: unknown, opts: { defaultCollapsed: boolean }): unknown;
  readonly tokens: Readonly<Record<string, string>>;
}

/** An inline renderer producing the row's DOM node from its view-model. */
export interface RowRenderer {
  render(vm: RowViewModel, host: RenderHost): unknown;
}

/** The registry: register a renderer per kind; renderRow dispatches (or falls back). */
export interface RenderRegistry {
  register(kind: RowKind, r: RowRenderer): void;
  renderRow(vm: RowViewModel): unknown;
}

/**
 * Derive the view-time {@link RowViewModel} from a plain durable {@link TranscriptEntry}
 * or a live {@link TurnEvent}. Pure + total + deterministic: no DOM, no storage write,
 * no I/O (k4 — rendering is derived at view time, never persisted). An unrecognised
 * entry maps to kind:'fallback' so renderRow always resolves a renderer.
 *
 * Mapping (single-sourced with {@link renderRegistryWebviewSource}'s inline copy; a
 * parity test pins the two together):
 * - transcript role 'user'      -> { kind:'user', role:'user' }        (collapsible; `meta.attachments` when it carried files)
 * - transcript role 'assistant' -> { kind:'assistant-text', role:'assistant' } (collapsible)
 * - transcript role 'marker'    -> { kind:'fallback', cssClass }       (the sc1 marker row)
 * - transcript role 'diff'      -> { kind:'diff', meta: the row }      (the diff widget)
 *   (a persisted tool-call marker -> { kind:'tool-command' } so a replay pairs with its result)
 * - event 'assistant-delta'     -> { kind:'assistant-text', role:'assistant' } (ac2)
 * - event 'tool-call'           -> { kind:'tool-command', text: command ?? tool/mcp } (ac3; long commands collapse)
 * - anything else               -> { kind:'fallback', text:'' }
 */
/** Whether a text is long enough to fold: more than 3 lines or 240 characters (the webview's isLong). */
export function isLongText(s: string): boolean {
  return s.split('\n').length > 3 || s.length > 240;
}

export function toViewModel(entry: TranscriptEntry | TurnEvent): RowViewModel {
  // A TranscriptEntry carries `role`; a TurnEvent carries `kind`.
  if ('role' in entry) {
    if (entry.role === 'user') {
      // Story E2026101259da3204:S001: the files the message carried ride on `meta`.
      // Story e4ce70ad1ae43d31/s1: the row's `at` rides on `meta` too, so whoRow can show it.
      const meta: { attachments?: typeof entry.attachments; at?: string } = {
        ...(entry.attachments !== undefined && entry.attachments.length > 0 ? { attachments: entry.attachments } : {}),
        ...(entry.at !== undefined ? { at: entry.at } : {}),
      };
      return {
        kind: 'user', role: 'user', text: entry.text, collapsible: true,
        ...(Object.keys(meta).length > 0 ? { meta } : {}),
      };
    }
    if (entry.role === 'qa') { const key = qaHistoryKey(entry.identity); return { kind: 'fallback', text: 'Question history is not available in this view.', collapsible: false, ...(key ? { meta: { qaKey: key } } : {}) }; }
    if (entry.role === 'assistant') return { kind: 'assistant-text', role: 'assistant', text: entry.text, collapsible: true, ...(entry.at !== undefined ? { meta: { at: entry.at } } : {}) };
    // Story E20261013b2e8109f:S001: a diff row -> the diff widget; the row itself rides on `meta`.
    if (entry.role === 'diff') return { kind: 'diff', text: entry.path, collapsible: false, meta: entry };
    // S001 (dev-chat ux polish): a replayed tool-result row -> the structured tool-result view-model
    // (command line + separator + collapsed output). Single-sourced with the live-event branch below.
    if (entry.role === 'tool-result') {
      // Story E20261013b2e8109f:S001: only a long output folds; a short one is drawn plain.
      return { kind: 'tool-result', text: entry.command ?? '', collapsible: isLongText(entry.output), meta: (entry as { preview?: true }).preview === true ? { command: entry.command, output: entry.output, preview: true } : { command: entry.command, output: entry.output } };
    }
    // S003 (dev-chat ux polish): a replayed permission-outcome row -> the resolved-chip view-model
    // (tool name + decided badge). Single-sourced with the live-event branch below (dual-input parity).
    if (entry.role === 'permission-outcome') {
      return { kind: 'permission-outcome', text: entry.toolName, collapsible: false, meta: { toolName: entry.toolName, decision: entry.decision } };
    }
    // S004 (dev-chat ux polish): a replayed selection-outcome row -> the resolved-chip view-model
    // (chosen labels). Single-sourced with the live-event branch below (dual-input parity).
    if (entry.role === 'selection-outcome') {
      return { kind: 'selection-outcome', text: entry.chosen.join(', '), collapsible: false, meta: { chosen: entry.chosen } };
    }
    // ISSUE-1163888072faa9f2: a persisted tool-call marker replays as the SAME tool row the live
    // tool-call drew, so its following tool-result row attaches to it (one row per invocation).
    if (entry.role === 'marker' && entry.cssClass === MARKER_CLASS.tool) {
      return { kind: 'tool-command', text: entry.text, collapsible: false };
    }
    // 'marker' (S008): keep the sc1 marker class so a restored marker row renders identically.
    return entry.cssClass !== undefined
      ? { kind: 'fallback', text: entry.text, cssClass: entry.cssClass, collapsible: false }
      : { kind: 'fallback', text: entry.text, collapsible: false };
  }
  if (entry.kind === 'assistant-delta') {
    // Story e4ce70ad1ae43d31/s1: a live delta carries no `at` (stream-events.ts), so the
    // render-time stamp is the row's time while streaming.
    return { kind: 'assistant-text', role: 'assistant', text: entry.text, collapsible: true, meta: { at: new Date().toISOString() } };
  }
  if (entry.kind === 'tool-call') {
    const label = entry.command ?? (entry.mcp ? `${entry.mcp.server} · ${entry.mcp.name}` : entry.tool);
    // ISSUE-1163888072faa9f2: the provider call id (when reported) lets the result pair exactly.
    return entry.callId !== undefined
      ? { kind: 'tool-command', text: label, collapsible: false, meta: { callId: entry.callId } }
      : { kind: 'tool-command', text: label, collapsible: false };
  }
  // S001 (dev-chat ux polish): a live tool-result event -> the SAME structured view-model as its
  // replayed transcript twin (dual-input parity, a test pins the two).
  if (entry.kind === 'tool-result') {
    const meta = entry.callId !== undefined
      ? { command: entry.command, output: entry.output, callId: entry.callId }
      : { command: entry.command, output: entry.output };
    return { kind: 'tool-result', text: entry.command ?? '', collapsible: isLongText(entry.output), meta };
  }
  // S003 (dev-chat ux polish): a live permission-outcome event -> the SAME resolved-chip view-model
  // as its replayed transcript twin (dual-input parity, a test pins the two).
  if (entry.kind === 'permission-outcome') {
    return { kind: 'permission-outcome', text: entry.toolName, collapsible: false, meta: { toolName: entry.toolName, decision: entry.decision } };
  }
  // S004 (dev-chat ux polish): a live selection-request event -> the card view-model (the widget
  // renderer reads prompt/options/multi/requestId off meta). `multi` is normalized to a boolean.
  if (entry.kind === 'selection-request') {
    return {
      kind: 'selection-request',
      text: entry.prompt,
      collapsible: false,
      meta: { prompt: entry.prompt, options: entry.options, requestId: entry.requestId, multi: entry.multi === true },
    };
  }
  // S004 (dev-chat ux polish): a live selection-outcome event -> the SAME resolved-chip view-model
  // as its replayed transcript twin (dual-input parity, a test pins the two).
  if (entry.kind === 'selection-outcome') {
    return { kind: 'selection-outcome', text: entry.chosen.join(', '), collapsible: false, meta: { chosen: entry.chosen } };
  }
  return { kind: 'fallback', text: '', collapsible: false };
}

/**
 * The CSS the collapse primitive relies on: an icon-only chevron and a body that
 * clamps to a 3-line preview when collapsed (k6 a/b). Embedded once in the webview
 * `<style>` (t1). Kept as a single exported string so the shell and any test share
 * one source.
 */
export const RENDER_REGISTRY_STYLE =
  `.insrc-collapse{display:flex;align-items:flex-start;gap:6px;}` +
  `.insrc-collapse__chevron{color:var(--muted);cursor:pointer;user-select:none;flex:0 0 auto;line-height:1.5;}` +
  `.insrc-collapse__chevron:hover{color:var(--accent);}` +
  `.insrc-collapse__body{flex:1 1 auto;min-width:0;}` +
  `.insrc-collapse--collapsed .insrc-collapse__body{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;}` +
  // S001 (dev-chat ux polish): the tool-result row — a command line (green $ prompt) above a thin
  // separator, then the collapsed output. The command stays visible; only the output collapses.
  `.insrc-toolresult{}` +
  // Story E20261013b2e8109f:S001: the diff widget (docs/mocks/chat-diff-widget.html). Its ground,
  // border and text come from the shell's `.insrc-term-diff` rule. It never shrinks in the
  // transcript's flex column.
  `.insrc-diffw{flex:0 0 auto;padding:0;}` +
  `.insrc-diffw__head{display:flex;align-items:center;gap:8px;padding:4px 10px;background:var(--bg-inset);border-bottom:1px solid var(--border);user-select:none;}` +
  `.insrc-diffw__head[role=button]{cursor:pointer;}` +
  `.insrc-diffw__head:focus-visible{outline:1px solid var(--focus);outline-offset:-1px;}` +
  `.insrc-diffw__chev{color:var(--muted);flex:0 0 auto;width:1em;}` +
  `.insrc-diffw__glyph{color:var(--amber);flex:0 0 auto;}` +
  // A long path is cut at the front, so the file name stays readable.
  `.insrc-diffw__path{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:rtl;text-align:left;color:var(--fg);}` +
  `.insrc-diffw__kind{color:var(--muted);font-size:11.5px;flex:0 0 auto;}` +
  `.insrc-diffw__stat{display:flex;gap:6px;flex:0 0 auto;font-size:11.5px;}` +
  `.insrc-diffw__a{color:var(--pass);}` +
  `.insrc-diffw__d{color:var(--red);}` +
  `.insrc-diffw__body{overflow-x:auto;}` +
  `.insrc-diffw__line{display:flex;white-space:pre;}` +
  `.insrc-diffw__num{flex:0 0 4ch;text-align:right;padding-right:1ch;color:var(--muted);opacity:.7;user-select:none;}` +
  `.insrc-diffw__sign{flex:0 0 2ch;text-align:center;user-select:none;}` +
  `.insrc-diffw__text{flex:1 0 auto;padding-right:10px;}` +
  `.insrc-diffw__line--add{background:var(--add-bg);outline:1px solid var(--add-border);outline-offset:-1px;}` +
  `.insrc-diffw__line--add .insrc-diffw__sign{color:var(--pass);}` +
  `.insrc-diffw__line--del{background:var(--del-bg);outline:1px solid var(--del-border);outline-offset:-1px;}` +
  `.insrc-diffw__line--del .insrc-diffw__sign{color:var(--red);}` +
  `.insrc-diffw__line[data-diff-path]{cursor:pointer;}` +
  `.insrc-diffw__line--ctx{color:var(--muted);}` +
  // Epic 00d80121c593053c Story S001: syntax token colours. highlight.js has no token variables in a webview, so each class
  // takes one of the chat's existing :root colours (themselves VS Code theme variables); they approximate the editor's
  // token colours and do not reproduce them. A diff line keeps its add/del ground; only the text takes a colour.
  `.insrc-diffw__text .hljs-keyword,.insrc-diffw__text .hljs-selector-tag{color:var(--magenta);}` +
  `.insrc-diffw__text .hljs-string,.insrc-diffw__text .hljs-regexp{color:var(--accent);}` +
  `.insrc-diffw__text .hljs-number,.insrc-diffw__text .hljs-literal,.insrc-diffw__text .hljs-symbol,.insrc-diffw__text .hljs-bullet{color:var(--amber);}` +
  `.insrc-diffw__text .hljs-title,.insrc-diffw__text .hljs-section,.insrc-diffw__text .hljs-function{color:var(--user);}` +
  `.insrc-diffw__text .hljs-type,.insrc-diffw__text .hljs-built_in,.insrc-diffw__text .hljs-class{color:var(--accent2);}` +
  `.insrc-diffw__text .hljs-comment,.insrc-diffw__text .hljs-quote,.insrc-diffw__text .hljs-doctag{color:var(--muted);}` +
  `.insrc-diffw__text .hljs-meta,.insrc-diffw__text .hljs-attribute,.insrc-diffw__text .hljs-attr,.insrc-diffw__text .hljs-tag,.insrc-diffw__text .hljs-name,.insrc-diffw__text .hljs-selector-class,.insrc-diffw__text .hljs-selector-id{color:var(--link);}` +
  `.insrc-diffw__line--note{color:var(--muted);}` +
  `.insrc-diffw__omitted{display:none;color:var(--muted);padding:2px 10px;font-size:11.5px;}` +
  // Folded: the lines after the first 8 and the note of lines not saved are hidden until opened.
  `.insrc-diffw__line--more{display:none;}` +
  `.insrc-diffw--open .insrc-diffw__line--more{display:flex;}` +
  `.insrc-diffw--open .insrc-diffw__omitted{display:block;}` +
  `.insrc-diffw__more{display:block;width:100%;text-align:left;font:inherit;font-size:11.5px;padding:3px 10px;color:var(--link);background:var(--bg-inset);border:0;border-top:1px solid var(--border);cursor:pointer;}` +
  `.insrc-diffw__more:hover{text-decoration:underline;}` +
  `.insrc-diffw--empty .insrc-diffw__body{padding:4px 10px;color:var(--muted);font-size:12px;}` +
  `.insrc-diffw--gone{display:none;}` +
  // Story E2026101259da3204:S001: the attachment chips under a user message.
  `.insrc-attchips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;}` +
  `.insrc-bubble>.insrc-attchips:first-child{margin-top:0;}` +
  `.insrc-attchip{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:2px 8px;border:1px solid var(--border-lit);border-radius:4px;cursor:pointer;color:var(--fg);}` +
  `.insrc-attchip:hover{border-color:var(--accent);}` +
  `.insrc-attchip__glyph{color:var(--muted);flex:0 0 auto;}` +
  `.insrc-attchip__name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}` +
  `.insrc-attchip__size{color:var(--muted);flex:0 0 auto;}` +
  `.insrc-expand{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin:3px 0 3px 8px;padding:0;font:inherit;font-size:12px;line-height:1;color:var(--muted);background:transparent;border:1px solid var(--border-lit);border-radius:50%;cursor:pointer;}` +
  `.insrc-expand:hover{border-color:var(--accent);color:var(--fg);}` +
  `.insrc-toolresult__cmd{color:var(--fg-strong);white-space:pre-wrap;word-break:break-word;}` +
  `.insrc-toolresult__prompt{color:var(--accent);}` +
  `.insrc-toolresult__sep{height:1px;background:var(--border);margin:6px 0;}` +
  `.insrc-toolresult__out{color:var(--fg);white-space:pre-wrap;word-break:break-word;font-family:var(--font);}` +
  // ISSUE-1163888072faa9f2: a tool row with its result attached stacks command / separator / output.
  // Doubled class so it outranks chat-panel's `.insrc-toolrow` rule, which is emitted AFTER this style.
  `.insrc-toolrow.insrc-toolrow--result{flex-direction:column;align-items:stretch;gap:0;}` +
  // ISSUE-516707441b5dc636: a live tool row's running label (elapsed time ticks in the webview),
  // replaced by the final duration when its result pairs, or 'no result' when the turn ends first.
  `.insrc-toolrow__status{flex:0 0 auto;margin-left:auto;color:var(--muted);font-size:11.5px;font-variant-numeric:tabular-nums;white-space:nowrap;}` +
  `.insrc-toolrow__status--running{color:var(--accent);}` +
  `.insrc-toolrow.insrc-toolrow--result .insrc-toolrow__status{margin-left:0;padding:2px 0;}` +
  // S004: the in-chat permission-approval card (k6 i). Icon-only approve/deny buttons
  // (▹ green ✓ / red ✗); the whole card is bordered to read as an action, not prose.
  `.insrc-approval{border:1px solid var(--warn-border);border-radius:10px;background:var(--warn-bg);padding:11px 13px;margin:2px 0;display:flex;flex-direction:column;gap:9px;}` +
  `.insrc-approval__title{font-weight:600;color:var(--warn);display:flex;align-items:center;gap:8px;}` +
  // ISSUE-6a811b8a: the card's place in the approval queue ('1 of 3'), beside the title.
  `.insrc-approval__pos{margin-left:auto;font-weight:400;font-size:12px;color:var(--muted);}` +
  `.insrc-approval__detail{color:var(--fg);font-size:13px;white-space:pre-wrap;word-break:break-word;}` +
  `.insrc-approval__actions{display:flex;gap:8px;flex-wrap:wrap;}` +
  `.insrc-approval__btn{cursor:pointer;border:1px solid var(--border-lit);background:var(--btn2-bg);color:var(--btn2-fg);border-radius:7px;padding:4px 12px;line-height:1.4;font-size:13px;font-family:var(--font);}` +
  `.insrc-approval__btn--approve{color:var(--btn-fg);background:var(--btn-bg);}` +
  `.insrc-approval__btn--deny{color:var(--btn2-fg);background:var(--btn2-bg);}` +
  `.insrc-approval__btn:hover{background:var(--btn2-hover);}.insrc-approval__btn--approve:hover{background:var(--btn-hover);}` +
  // S003 (dev-chat ux polish) ac1: the resolved approval-card states — recolour the (now button-less)
  // card to read as a settled decision, reusing the approve(green)/deny(red) tints.
  `.insrc-approval--approved{border-color:var(--pass);background:var(--code-bg);}` +
  `.insrc-approval--rejected{border-color:var(--fail);background:var(--code-bg);}` +
  // S003 (dev-chat ux polish) t1: the persisted resolved-outcome chip — a tool name + a decided badge
  // (green approved / red rejected via the approval btn tints). Non-actionable (no buttons).
  `.insrc-permoutcome{display:inline-flex;align-items:center;gap:9px;border:1px solid var(--border-lit);border-radius:8px;background:var(--code-bg);padding:5px 11px;max-width:100%;}` +
  `.insrc-permoutcome__tool{color:var(--fg-strong);font-family:var(--font);white-space:pre-wrap;word-break:break-word;}` +
  `.insrc-permoutcome__badge{border:1px solid var(--border-lit);border-radius:7px;padding:2px 9px;font-size:12px;line-height:1.4;}` +
  // The decided badge carries the button class for its state; here it is a label, not a button:
  // the theme's passed or failed colour on no ground.
  `.insrc-permoutcome__badge.insrc-approval__btn--approve{color:var(--pass);border-color:var(--pass);background:transparent;}` +
  `.insrc-permoutcome__badge.insrc-approval__btn--deny{color:var(--fail);border-color:var(--fail);background:transparent;}` +
  // S004 (dev-chat ux polish): the interactive selection widget (radio/checkbox chips + a confirm
  // button). Bordered like the approval card so it reads as an action; each option row is clickable,
  // the ▣/◉ glyph marks the selected state, and the confirm is disabled until ≥1 is chosen.
  `.insrc-select{border:1px solid var(--border-lit);border-radius:10px;background:var(--bg-inset);padding:11px 13px;margin:2px 0;display:flex;flex-direction:column;gap:9px;}` +
  `.insrc-select__prompt{font-weight:600;color:var(--fg-strong);white-space:pre-wrap;word-break:break-word;}` +
  `.insrc-select__options{display:flex;flex-direction:column;gap:5px;}` +
  `.insrc-select__opt{display:flex;align-items:flex-start;gap:8px;cursor:pointer;border:1px solid var(--check-border);border-radius:7px;background:var(--check-bg);padding:5px 10px;}` +
  `.insrc-select__opt:hover{border-color:var(--focus);}` +
  `.insrc-select__opt--on{border-color:var(--focus);outline:1px solid var(--focus);outline-offset:-2px;}` +
  `.insrc-select__ctl{color:var(--check-fg);flex:0 0 auto;line-height:1.5;user-select:none;}` +
  `.insrc-select__label{color:var(--fg);white-space:pre-wrap;word-break:break-word;}` +
  `.insrc-select__confirm{align-self:flex-start;cursor:pointer;border:1px solid var(--border-lit);color:var(--btn-fg);background:var(--btn-bg);border-radius:7px;padding:4px 14px;line-height:1.4;font-size:13px;font-family:var(--font);}` +
  `.insrc-select__confirm:hover{background:var(--btn-hover);}` +
  `.insrc-select__confirm--disabled{opacity:.45;cursor:default;}.insrc-select__confirm--disabled:hover{background:var(--btn-bg);}` +
  `.insrc-select--resolved{border-color:var(--border-lit);background:var(--code-bg);}` +
  // S004: the persisted resolved-selection chip — a ✓ glyph + the chosen label(s). Non-actionable.
  `.insrc-selectoutcome{display:inline-flex;align-items:center;gap:9px;border:1px solid var(--border-lit);border-radius:8px;background:var(--code-bg);padding:5px 11px;max-width:100%;}` +
  `.insrc-selectoutcome__icon{color:var(--pass);flex:0 0 auto;}` +
  `.insrc-selectoutcome__labels{color:var(--fg-strong);font-family:var(--font);white-space:pre-wrap;word-break:break-word;}` +
  // Story e4ce70ad1ae43d31/s1: the who-row's small muted time, at the opposite end of the
  // label on the SAME single line (smaller than .insrc-who's 11px, set in chat-panel).
  `.insrc-when{font-size:10px;opacity:.65;margin:0 6px;align-self:center;}` +
  // Story e4ce70ad1ae43d31/s1: opposite-end placement without inline styles (the fake-DOM
  // tests and CSP both prefer classes): the user row is right-aligned, so its time is the
  // FIRST child; the assistant row is left-aligned, so its time is the LAST child via auto.
  `.insrc-who--user .insrc-when{margin-right:6px;margin-left:0;}` +
  `.insrc-who--assistant .insrc-when{margin-left:auto;margin-right:0;}`;

/**
 * The webview-embeddable factory source. Evaluating it yields
 * `(document, line) => { register, renderRow, collapsible }`:
 *
 * - `line(s, cls?)` is the existing flat writer (chat-panel.ts), pre-registered as
 *   the 'fallback' RowRenderer so every currently-handled kind renders unchanged.
 * - `renderRow(vm)` dispatches to the registered renderer for `vm.kind`, falling
 *   back to 'fallback' for any unmapped kind (incl. the reserved 'approval-request'
 *   before S004 registers it), and — per-row isolated — falling back if a renderer
 *   throws, so one bad renderer never blanks the transcript.
 * - `collapsible(el, {defaultCollapsed})` builds the icon-only chevron (▸/▾) toggle
 *   over a 3-line-clamped body (k6 a/b), via className/textContent only (k1).
 *
 * CSP-safe: no import, no remote origin, no vscode reference, no innerHTML.
 */
export function renderRegistryWebviewSource(options: { qa?: boolean } = {}): string {
  return (
    `function(document,line){` +
    `var qaKey=(${qaHistoryKeySource()});` +
    (options.qa ? `var qaEntries=new Map(),qaNoticeNode=null,qaSource=null,qaSourceNode=null,qaUiOptions={};var qaFactory=(${qaWidgetClientSource()}),qaRecoveryFactory=(${qaRecoveryUiSource()});
function qaAnchor(key){var e=qaEntries.get(key);if(e)return e;var node=line('Question history is not available in this view.','insrc-qa-anchor');e={node:node,client:null,recovery:null,revision:-1};qaEntries.set(key,e);return e;}
function qaReset(){qaEntries.forEach(function(e){if(e.client)e.client.dispose();if(e.recovery)e.recovery.dispose();e.node.remove();});qaEntries.clear();if(qaNoticeNode)qaNoticeNode.remove();qaNoticeNode=null;if(qaSource)qaSource.dispose();qaSource=null;if(qaSourceNode)qaSourceNode.remove();qaSourceNode=null;}
function qaOptions(value){qaUiOptions=value||{};}
function qaRestoreSource(target,post){var saved=typeof qaUiOptions.retained==='function'?qaUiOptions.retained():qaUiOptions.retained;if(saved&&saved.text&&target.repoKey)qaSourceMessage({target:target},post);}
function qaSnapshot(){return Array.from(qaEntries.values()).map(function(e){return e.client&&e.client.snapshot();}).filter(Boolean);}
function qaSourceMessage(message,post){if(message.type==='qa-transfer-operations'&&!message.operations.length&&!qaSource)return;if(!qaSource){qaSourceNode=line('','insrc-qa-source');qaSourceNode.__qaPending=true;qaSource=qaRecoveryFactory(document,qaSourceNode,{target:message.target},post,qaUiOptions);}qaSource.receive(message);}
function qaNotice(text){if(typeof text!=='string'||!text||text.length>512)return;if(!qaNoticeNode)qaNoticeNode=line('','insrc-qa-notice');qaNoticeNode.textContent=text;}
function qaMessage(message,post){var target=message.type==='qa-state'?message.projection.target:message.target,key=qaKey(target),e=key&&qaEntries.get(key);if(!key)return;
if(message.type==='qa-state'){var p=message.projection;if(e&&p.record.revision<e.revision)return;e=e||qaAnchor(key);e.revision=p.record.revision;e.node.__qaPending=p.record.phase==='pending'||p.record.phase==='preparing'||!!(p.record.delivery&&['completed','skipped'].indexOf(p.record.delivery.state)<0);
if(!e.client){e.node.textContent='';e.client=qaFactory(document,e.node,p,post);e.recovery=qaRecoveryFactory(document,e.node,p,post,Object.assign({},qaUiOptions,{openTransfer:function(){qaSourceMessage({target:p.target},post);qaSource.startTransfer();}}));var retained=typeof qaUiOptions.retained==='function'?qaUiOptions.retained():qaUiOptions.retained;if(retained&&retained.text&&!qaSource)qaSourceMessage({target:p.target},post);}else{e.client.receive(message);if(e.recovery)e.recovery.receive(message);}
}else if(e&&e.client){e.client.receive(message);if(e.recovery)e.recovery.receive(message);}}
function qaRecoveryMessage(message,post){if(message.type==='qa-recovery-state'){var e=qaEntries.get(qaKey(message.target));if(e&&e.recovery){if(message.recovery.status!=='available')e.node.__qaPending=true;e.recovery.receive(message);}}else if(message.type==='qa-preserve-text-state'){qaEntries.forEach(function(e){if(e.recovery)e.recovery.receive(message);});if(qaSource)qaSource.receive(message);}else qaSourceMessage(message,post);}
function qaForget(nodes){qaEntries.forEach(function(e,key){if(nodes.indexOf(e.node)>=0){if(e.client)e.client.dispose();if(e.recovery)e.recovery.dispose();qaEntries.delete(key);}});}` : '') +
    `var REG={};` +
    `function register(kind,fn){REG[kind]={render:fn};}` +
    `function collapsible(el,opts){` +
    `var collapsed=!!(opts&&opts.defaultCollapsed);` +
    `var wrap=document.createElement('div');` +
    `wrap.className='insrc-collapse'+(collapsed?' insrc-collapse--collapsed':'');` +
    `var chev=document.createElement('span');` +
    `chev.className='insrc-collapse__chevron';` +
    `chev.setAttribute('role','button');chev.setAttribute('aria-label','toggle');` +
    `chev.textContent=collapsed?'\\u25b8':'\\u25be';` +
    `var body=document.createElement('div');body.className='insrc-collapse__body';` +
    `if(el)body.appendChild(el);` +
    `chev.addEventListener('click',function(){` +
    `collapsed=!collapsed;` +
    `wrap.className='insrc-collapse'+(collapsed?' insrc-collapse--collapsed':'');` +
    `chev.textContent=collapsed?'\\u25b8':'\\u25be';});` +
    `wrap.appendChild(chev);wrap.appendChild(body);return wrap;}` +
    `var host={collapsible:collapsible,tokens:{}};` +
    // S004: the approval-card decision sink. chat-panel (t7) registers a callback via
    // onApprovalDecision(cb); the card buttons call it with (requestId, decision). Kept
    // as a factory-level hook so the renderer stays CSP-safe (no postMessage/vscode ref).
    `var DEC=null;function onApprovalDecision(cb){DEC=cb;}` +
    // ISSUE-6a811b8a: the approval cards by requestId, so the host can update a shown card's
    // queue position in place (approval-position). An unknown id changes nothing.
    `var APOS={};` +
    `function posLabel(rid,p,n){var a=APOS[rid];if(!a)return false;` +
    `if(typeof p!=='number'||typeof n!=='number'||n<=1){if(a.pos){a.pos.textContent='';}return true;}` +
    `if(!a.pos){a.pos=document.createElement('span');a.pos.className='insrc-approval__pos';a.title.appendChild(a.pos);}` +
    `a.pos.textContent=p+' of '+n;return true;}` +
    `function approvalPosition(rid,p,n){return posLabel(String(rid),p,n);}` +
    // S004: the selection-widget decision sink. chat-panel registers a callback via
    // onSelectionDecision(cb); the widget's confirm button calls it with (requestId, selectedIds).
    // Factory-level hook so the renderer stays CSP-safe (no postMessage/vscode ref).
    `var SDEC=null;function onSelectionDecision(cb){SDEC=cb;}` +
    // Story E2026101259da3204:S001: the attachment-open sink. chat-panel registers a callback via
    // onAttachmentOpen(cb); a click on a message's attachment chip calls it with the attachment's
    // id. The chip names the file by id only and loads nothing: glyph, name and size as text (k1).
    `var ADEC=null;function onAttachmentOpen(cb){ADEC=cb;}` +
    // Story E20261211a21e8a34:S001 t9: a saved diff or command is drawn as a preview, with a control that asks the host for
    // the whole row by its place in the transcript.
    `var XDEC=null;function onExpand(cb){XDEC=cb;}` +
    // A diff of a file whose patch is over 16 MB is opened in VS Code's diff view from git, never expanded here.
    `var ODEC=null;function onOpenDiff(cb){ODEC=cb;}` +
    `function bigDiff(meta){return !!meta&&meta.role==='diff'&&typeof meta.fileDiffBytes==='number'&&meta.fileDiffBytes>16777216&&(typeof meta.oldBlob==='string'||typeof meta.newBlob==='string');}` +
    `function expandable(node,meta){var big=bigDiff(meta);var i=meta&&(meta.preview===true||big)&&typeof meta.rowIndex==='number'?meta.rowIndex:-1;if(i<0||!node)return node;` +
    `node.setAttribute('data-row',String(i));var b=document.createElement('button');b.className='insrc-expand';b.setAttribute('type','button');` +
    `var tip=big?'Open this diff in the diff view':'Show the whole row';b.setAttribute('aria-label',tip);b.setAttribute('title',tip);b.textContent=big?'\\u2197':'\\u2922';` +
    `b.addEventListener('click',function(){if(big){if(ODEC)ODEC(i);}else if(XDEC)XDEC(i);});node.appendChild(b);return node;}` +
    // Epic babd84c6e2fb480a Story S001: the link-open sink. chat-panel registers a callback via onLinkOpen(cb); one
    // delegated click handler on the document hands it the message for a clicked link or code reference.
    `var LDEC=null;function onLinkOpen(cb){LDEC=cb;}` +
    // Epic 00d80121c593053c Story S001: a click on a diff line, or on the path in a widget's header, opens that file at
    // that line: it posts the same open-code-ref message through the same sink, and the host does the opening. A
    // line carries its path and its new-side line as data attributes, written when the row is built. A click that
    // ends a text selection opens nothing, so a line can still be copied.
    `function diffRefOf(t){while(t&&t.nodeType===1){var dp=t.getAttribute?t.getAttribute('data-diff-path'):null;` +
    `if(dp)return {path:dp,line:t.getAttribute('data-diff-line')};t=t.parentNode;}return null;}` +
    `function onDiffClick(e){try{var r=diffRefOf(e&&e.target);if(!r||!LDEC)return;` +
    `var sel=document.getSelection?String(document.getSelection()):'';if(sel!=='')return;` +
    `var n=parseInt(r.line||'',10);LDEC(n>0?{type:'open-code-ref',path:r.path,line:n}:{type:'open-code-ref',path:r.path});}catch(x){}}` +
    `if(document.addEventListener)document.addEventListener('click',function(e){onLinkClick(e,function(p){if(LDEC)LDEC(p);});onDiffClick(e);});` +
    `function attSize(n){n=typeof n==='number'&&n>=0?n:0;` +
    `if(n<1024)return n+' B';if(n<1048576)return (n/1024).toFixed(1)+' KB';return (n/1048576).toFixed(1)+' MB';}` +
    `function attChip(a){` +
    `var chip=document.createElement('span');chip.className='insrc-attchip insrc-attchip--'+(a.kind==='image'?'image':'file');` +
    `chip.setAttribute('role','button');chip.setAttribute('tabindex','0');chip.setAttribute('title',String(a.name));` +
    `var g=document.createElement('span');g.className='insrc-attchip__glyph';g.textContent=a.kind==='image'?'\\u25a8':'\\u25a4';` +
    `var nm=document.createElement('span');nm.className='insrc-attchip__name';nm.textContent=String(a.name);` +
    `var sz=document.createElement('span');sz.className='insrc-attchip__size';sz.textContent=attSize(a.size);` +
    `chip.appendChild(g);chip.appendChild(nm);chip.appendChild(sz);` +
    `chip.addEventListener('click',function(){if(ADEC)ADEC(String(a.id));});` +
    `return chip;}` +
    `function attChips(list){var row=document.createElement('div');row.className='insrc-attchips';` +
    `for(var i=0;i<list.length;i++){if(list[i]&&typeof list[i].id==='string')row.appendChild(attChip(list[i]));}` +
    `return row;}` +
    // S003 t2: a message row is role-classed (user vs assistant tone, ac1) and, when long
    // (>3 lines or a long single line), its content is wrapped in the sc1 collapse primitive
    // (default-collapsed 3-line preview, ac2). Short messages render un-wrapped. textContent only (k1).
    `function isLong(s){s=s||'';return s.split('\\n').length>3||s.length>240;}` +
    // S001 (bugfix): the mock's role label — 'you \\u276f' (user) / '\\u25c6 <PROVIDER>/<model>'
    // (assistant), the glyph on the outer edge. Spans only (the fake DOM has no createTextNode); textContent (k1).
    // Story e4ce70ad1ae43d31/s1: `at` (optional ISO) renders as a small muted time at the
    // OPPOSITE end of the same single who-row line — prepended for the right-aligned user row,
    // appended (margin-left:auto) for the left-aligned assistant row. Format:
    // '<3-letter weekday>, dd/MM HH:mm' (e.g. 'Wed, 11/11 04:18'). Missing/invalid/far-future
    // `at` (beyond now+60s) renders no span — the row falls back to the pre-story markup.
    `var WEEKDAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];` +
    `function pad2(n){return (n<10?'0':'')+n;}` +
    `function whenText(at){` +
    `if(typeof at!=='string'||at==='')return '';` +
    `var d=new Date(at);if(isNaN(d.getTime())||d.getTime()>Date.now()+60000)return '';` +
    `return WEEKDAYS[d.getDay()]+', '+pad2(d.getDate())+'/'+pad2(d.getMonth()+1)+' '+pad2(d.getHours())+':'+pad2(d.getMinutes());}` +
    // Story c760757cc9077508/s1: the assistant who-label is the active run identity
    // '<PROVIDER>/<model>' (provider uppercased, model lowercased verbatim — colons/dashes
    // kept, only case lowered), composed at render time from setRunIdentity's state. '' model
    // is the CLI default and renders as the bare provider (no trailing '/'); '' provider
    // (run-config not yet echoed) falls back to the neutral 'assistant' — never the literal
    // 'claude'. Already-rendered rows keep their label; new rows pick up a set-run-config change.
    `var RUN={provider:'',model:''};` +
    `function setRunIdentity(provider,model){RUN.provider=provider||'';RUN.model=model||'';}` +
    `function assistantLabel(){var p=RUN.provider;if(p==='')return 'assistant';var m=RUN.model;return p.toUpperCase()+(m===''?'':'/'+m.toLowerCase());}` +
    `function whoRow(role,glyph,label,at){` +
    `var w=document.createElement('div');w.className='insrc-who insrc-who--'+role;` +
    `var g=document.createElement('span');g.className='insrc-glyph';g.textContent=glyph;` +
    `var l=document.createElement('span');l.className='insrc-wholabel';l.textContent=label;` +
    `var when=whenText(at);` +
    `if(when!==''){var t=document.createElement('span');t.className='insrc-when';t.textContent=when;` +
    `if(role==='user'){w.appendChild(t);w.appendChild(l);w.appendChild(g);}` +
    `else{w.appendChild(g);w.appendChild(l);w.appendChild(t);}}` +
    `else if(role==='user'){w.appendChild(l);w.appendChild(g);}else{w.appendChild(g);w.appendChild(l);}` +
    `return w;}` +
    // S001 (bugfix): a message row is the mock's `.msg` — a `.who` role label above a bordered
    // `.bubble` (user right-aligned blue card / assistant magenta-left-border card, k5). Long text
    // (or an inner widget) collapses to a 3-line preview via the sc1 chevron primitive (ac2). The
    // outer wrap is line('') so it is appended to the transcript + returned for keyed reconcile.
    `function msgRow(vm,host,role,inner){` +
    `var raw=vm&&vm.text!=null?vm.text:'';` +
    `var wrap=line('');wrap.textContent='';wrap.className='insrc-msg insrc-msg--'+role;` +
    // Story e4ce70ad1ae43d31/s1: pass the row's meta.at so whoRow can show its time.
    // Story c760757cc9077508/s1: the assistant label is the composed run identity (assistantLabel()).
    `wrap.appendChild(role==='user'?whoRow('user','\\u276f','you',vm&&vm.meta?vm.meta.at:undefined):whoRow('assistant','\\u25c6',assistantLabel(),vm&&vm.meta?vm.meta.at:undefined));` +
    `var bubble=document.createElement('div');bubble.className='insrc-bubble insrc-bubble--'+role;` +
    // ISSUE-b1c7c1bc: the ASSISTANT row is never default-collapsed, however long it runs (S001 ac3:
    // 'the assistant-text renderer is NOT default-collapsed (rendered in full)'). Collapsing is a
    // TOOL-output affordance — it exists so long command output can't bury the conversation — and
    // burying the model's own answer behind a chevron was never its job. The user row keeps
    // collapsing when long (a deliberate narrowing: long pastes stay previewable). host.collapsible
    // itself is untouched and still serves tool-command, tool-result and caption rows.
    // A long assistant row gets the same chevron, but starts EXPANDED: the user can fold a long
    // answer by hand, and it is never folded for them.
    `var content=inner||null;var longMsg=isLong(raw);var folded=role!=='assistant';` +
    // A user message with files: its text (when it has any) in an element of its own, then the
    // chips under it. A message without files takes the unchanged path below.
    `var atts=role==='user'&&vm&&vm.meta&&vm.meta.attachments&&vm.meta.attachments.length>0?vm.meta.attachments:null;` +
    `if(atts&&!content){` +
    `if(raw!==''){var t=document.createElement('div');t.className='insrc-bubble__text';t.textContent=raw;bubble.appendChild(longMsg?host.collapsible(t,{defaultCollapsed:folded}):t);}` +
    `bubble.appendChild(attChips(atts));wrap.appendChild(bubble);return wrap;}` +
    `if(content){bubble.appendChild(longMsg?host.collapsible(content,{defaultCollapsed:folded}):content);}` +
    `else if(longMsg){var c=document.createElement('div');c.textContent=raw;bubble.appendChild(host.collapsible(c,{defaultCollapsed:folded}));}` +
    `else{bubble.textContent=raw;}` +
    `wrap.appendChild(bubble);return wrap;}` +
    // S001 (bugfix): assistant content is rendered by the bundled `marked` library (GFM: tables,
    // ordered/nested lists, code, blockquotes — replacing the incomplete hand-rolled parser). BT is
    // the backtick char (built at runtime so the source carries no literal backtick).
    `var BT=String.fromCharCode(96);` +
    // guardMd: marked escapes text, and the strict CSP (default-src 'none'; scripts nonce-only)
    // neutralizes injected scripts/handlers/resource loads — but belt-and-suspenders, scrub every
    // rendered node: no link keeps an href (an http(s) address moves to data-url), image sources are
    // stripped, and code references are linked. Single-sourced with the review pane (link-markup.ts).
    LINK_MARKUP_SOURCE +
    // renderAssistantMd: marked.parse(raw) -> HTML assigned via innerHTML (k1 relaxed to a library
    // render, kept safe by marked's escaping + the CSP + guardMd). A top-level JSON value is
    // pretty-printed into a ```json code block so it renders as highlighted-ish code, not flat text.
    `function renderAssistantMd(raw){` +
    `var src=raw||'';var t=src.trim();` +
    `if(t&&(t.charAt(0)==='{'||t.charAt(0)==='[')){try{var p=JSON.parse(t);src=BT+BT+BT+'json\\n'+JSON.stringify(p,null,2)+'\\n'+BT+BT+BT;}catch(e){}}` +
    `var div=document.createElement('div');div.className='insrc-md';` +
    `try{div.innerHTML=(typeof marked!=='undefined'&&marked&&marked.parse)?marked.parse(src,{gfm:true,breaks:false,headerIds:false,mangle:false}):src;guardMd(div);}catch(e){div.textContent=src;}` +
    `return div;}` +
    `function renderRow(vm){` +
    (options.qa ? `if(vm&&vm.meta&&typeof vm.meta.qaKey==='string'){var key=vm.meta.qaKey;if(qaEntries.has(key))return null;return qaAnchor(key).node;}` : '') +
    `var r=(vm&&REG[vm.kind])||REG.fallback;` +
    `try{return r.render(vm,host);}` +
    `catch(e){try{return REG.fallback.render(vm,host);}catch(_){return null;}}}` +
    // toViewModel: single-sourced mirror of the host toViewModel (render-registry.ts); a parity
    // test pins the two together. Pure: derives the row from a transcript entry or a live event.
    `function toViewModel(entry){` +
    `if(!entry)return {kind:'fallback',text:'',collapsible:false};` +
    `if('role' in entry){` +
    // Story e4ce70ad1ae43d31/s1: user/assistant rows carry their `at` on meta (parity with the host).
    // Story e4ce70ad1ae43d31/s1: meta is present only when it carries something (parity with host).
    `if(entry.role==='user'){var m={};if(entry.attachments!==undefined&&entry.attachments.length>0)m.attachments=entry.attachments;if(entry.at!==undefined)m.at=entry.at;return Object.keys(m).length>0?{kind:'user',role:'user',text:entry.text,collapsible:true,meta:m}:{kind:'user',role:'user',text:entry.text,collapsible:true};}` +
    `if(entry.role==='qa'){var qk=qaKey(entry.identity),qv={kind:'fallback',text:'Question history is not available in this view.',collapsible:false};if(qk)qv.meta={qaKey:qk};return qv;}if(entry.role==='assistant')return entry.at!==undefined?{kind:'assistant-text',role:'assistant',text:entry.text,collapsible:true,meta:{at:entry.at}}:{kind:'assistant-text',role:'assistant',text:entry.text,collapsible:true};` +
    // Story E20261013b2e8109f:S001: a diff row -> the diff widget; the row itself rides on meta.
    `if(entry.role==='diff')return {kind:'diff',text:entry.path,collapsible:false,meta:entry};` +
    // S001 (dev-chat ux polish): a replayed tool-result row -> the structured tool-result view-model.
    `if(entry.role==='tool-result')return {kind:'tool-result',text:entry.command!=null?entry.command:'',collapsible:isLong(entry.output),meta:entry.preview===true?{command:entry.command,output:entry.output,preview:true}:{command:entry.command,output:entry.output}};` +
    // S003 (dev-chat ux polish): a replayed permission-outcome row -> the resolved-chip view-model.
    `if(entry.role==='permission-outcome')return {kind:'permission-outcome',text:entry.toolName,collapsible:false,meta:{toolName:entry.toolName,decision:entry.decision}};` +
    // S004 (dev-chat ux polish): a replayed selection-outcome row -> the resolved-chip view-model.
    `if(entry.role==='selection-outcome')return {kind:'selection-outcome',text:(entry.chosen||[]).join(', '),collapsible:false,meta:{chosen:entry.chosen}};` +
    // ISSUE-1163888072faa9f2: a persisted tool-call marker replays as the tool row (parity with host).
    `if(entry.role==='marker'&&entry.cssClass===${JSON.stringify(MARKER_CLASS.tool)})return {kind:'tool-command',text:entry.text,collapsible:false};` +
    `return entry.cssClass!==undefined?{kind:'fallback',text:entry.text,cssClass:entry.cssClass,collapsible:false}:{kind:'fallback',text:entry.text,collapsible:false};}` +
    // Story e4ce70ad1ae43d31/s1: a live delta has no `at` — stamp it at render time (parity with the host).
    `if(entry.kind==='assistant-delta')return {kind:'assistant-text',role:'assistant',text:entry.text,collapsible:true,meta:{at:new Date().toISOString()}};` +
    `if(entry.kind==='tool-call'){var label=entry.command!=null?entry.command:(entry.mcp?(entry.mcp.server+' \\u00b7 '+entry.mcp.name):entry.tool);return entry.callId!==undefined?{kind:'tool-command',text:label,collapsible:false,meta:{callId:entry.callId}}:{kind:'tool-command',text:label,collapsible:false};}` +
    // S001 (dev-chat ux polish): a live tool-result event -> the SAME structured view-model (parity).
    `if(entry.kind==='tool-result')return {kind:'tool-result',text:entry.command!=null?entry.command:'',collapsible:isLong(entry.output),meta:entry.callId!==undefined?{command:entry.command,output:entry.output,callId:entry.callId}:{command:entry.command,output:entry.output}};` +
    // S003 (dev-chat ux polish): a live permission-outcome event -> the SAME resolved-chip view-model (parity).
    `if(entry.kind==='permission-outcome')return {kind:'permission-outcome',text:entry.toolName,collapsible:false,meta:{toolName:entry.toolName,decision:entry.decision}};` +
    // S004 (dev-chat ux polish): a live selection-request event -> the card view-model (parity with host).
    `if(entry.kind==='selection-request')return {kind:'selection-request',text:entry.prompt,collapsible:false,meta:{prompt:entry.prompt,options:entry.options,requestId:entry.requestId,multi:entry.multi===true}};` +
    // S004 (dev-chat ux polish): a live selection-outcome event -> the SAME resolved-chip view-model (parity).
    `if(entry.kind==='selection-outcome')return {kind:'selection-outcome',text:(entry.chosen||[]).join(', '),collapsible:false,meta:{chosen:entry.chosen}};` +
    `return {kind:'fallback',text:'',collapsible:false};}` +
    // 'fallback' is the existing flat writer: byte-identical to the pre-sc1 render (k2).
    // ISSUE-1163888072faa9f2: a turn's done/error marker (live or replayed) settles its tool rows, so a
    // call that never got a result can't absorb a later turn's result.
    `register('fallback',function(vm){var cc=vm&&vm.cssClass;` +
    `if(cc===${JSON.stringify(MARKER_CLASS.done)}||cc===${JSON.stringify(MARKER_CLASS.error)}){if(!(vm&&vm.info)){PEND=[];endAllRuns();}}` +
    `return line(vm&&vm.text!=null?vm.text:'',cc);});` +
    // t4 renderers. user/assistant-text render the plain text through line() (the S003 story
    // adds role differentiation + collapse-by-default via the collapsible primitive). The
    // tool-command renderer shows the real command INLINE with the sc1 tool tone and is NEVER
    // collapsed (k6 d).
    // S003 t2: role-differentiated + collapse-when-long (ac1/ac2). t3 extends assistant-text with
    // content-type widgets by passing an inner node to msgRow.
    // ISSUE-1163888072faa9f2: a user row opens a new turn — settle any tool rows left pending (a
    // cancelled turn persists no done/error marker), so a replay never attaches across turns.
    `register('user',function(vm,host){PEND=[];endAllRuns();return msgRow(vm,host,'user');});` +
    `register('assistant-text',function(vm,host){return msgRow(vm,host,'assistant',renderAssistantMd(vm&&vm.text));});` +
    // S001 (bugfix): tool-call surfaces the REAL command in the mock's bordered `.toolrow` under a
    // '\\u25b8 tool' role label, with a green `$` prompt (k5 ac3). textContent (k1).
    // ISSUE-1163888072faa9f2: a long command (isLong) collapses to a 3-line preview via the sc1
    // chevron; the row node itself is never a collapse wrapper. Each row is queued in PEND so its
    // tool-result attaches to it instead of drawing a second row that repeats the command.
    `var PEND=[];` +
    // ISSUE-516707441b5dc636: running live tool rows. One shared 1-second interval repaints every
    // running row's elapsed time and stops when none runs. Only a row drawn from a live turn-event
    // (vm.meta.live) runs; a restored or paged row never does.
    `var LIVE_RUNS=[],LIVE_TICK=null;` +
    `function fmtDur(ms){var s=Math.max(0,Math.floor(ms/1000));var m=Math.floor(s/60);s=s%60;return m+':'+(s<10?'0':'')+s;}` +
    `function paintRun(r){r.chip.textContent=(r.bg?'\\u25cc background \\u00b7 running \\u00b7 ':'\\u25cf running \\u00b7 ')+fmtDur(Date.now()-r.t0)+(r.desc?' \\u00b7 '+r.desc:'');}` +
    `function stopTick(){if(LIVE_TICK!==null){clearInterval(LIVE_TICK);LIVE_TICK=null;}}` +
    `function tickRuns(){if(LIVE_RUNS.length===0){stopTick();return;}for(var i=0;i<LIVE_RUNS.length;i++)paintRun(LIVE_RUNS[i]);}` +
    `function endText(r,how){var t=fmtDur(Date.now()-r.t0);` +
    `if(how==='done')return r.bg?'\\u2713 background done \\u00b7 '+t:'\\u2713 took '+t;` +
    `if(how==='failed')return (r.bg?'\\u2715 background failed \\u00b7 ':'\\u2715 failed \\u00b7 ')+t;` +
    `if(how==='stopped')return (r.bg?'\\u25cb background stopped \\u00b7 ':'\\u25cb stopped \\u00b7 ')+t;` +
    `return r.bg?'\\u25cc background \\u00b7 still running when the turn ended \\u00b7 '+t:'\\u25cb no result \\u00b7 '+t;}` +
    `function endRun(r,how){var i=LIVE_RUNS.indexOf(r);if(i<0)return;LIVE_RUNS.splice(i,1);` +
    `r.chip.className='insrc-toolrow__status insrc-toolrow__status--'+how;r.chip.textContent=endText(r,how);if(LIVE_RUNS.length===0)stopTick();}` +
    `function endAllRuns(){var all=LIVE_RUNS.slice();for(var i=0;i<all.length;i++)endRun(all[i],'ended');}` +
    `function runChip(box,r){var chip=document.createElement('span');chip.className='insrc-toolrow__status insrc-toolrow__status--running';box.appendChild(chip);r.chip=chip;` +
    `LIVE_RUNS.push(r);if(LIVE_RUNS.length>32)endRun(LIVE_RUNS[0],'ended');paintRun(r);if(LIVE_TICK===null)LIVE_TICK=setInterval(tickRuns,1000);return r;}` +
    // ISSUE-516707441b5dc636: recent live rows by call id (bounded), kept after pairing so a
    // background task's later progress, even in a later turn, still reaches its row.
    `var CALLS={},CALL_IDS=[];` +
    `function startRun(wrap,box,cid){var r=runChip(box,{wrap:wrap,box:box,t0:Date.now(),desc:''});` +
    `if(cid!==''){if(!CALLS[cid])CALL_IDS.push(cid);CALLS[cid]=r;if(CALL_IDS.length>64)delete CALLS[CALL_IDS.shift()];}return r;}` +
    `function toolProgress(ev){if(!ev||typeof ev.callId!=='string')return;var r=CALLS[ev.callId];if(!r)return;` +
    `var end=ev.state==='completed'?'done':ev.state;` +
    `if(ev.background===true||r.bgRun){var b=r.bgRun;` +
    `if(ev.state==='running'){if(!b||LIVE_RUNS.indexOf(b)<0){b=runChip(r.box,{wrap:r.wrap,box:r.box,t0:Date.now(),desc:'',bg:true});r.bgRun=b;}` +
    `if(ev.description)b.desc=ev.description;if(typeof ev.elapsedMs==='number'&&ev.elapsedMs>=0)b.t0=Date.now()-ev.elapsedMs;paintRun(b);}` +
    `else if(b){if(LIVE_RUNS.indexOf(b)<0)LIVE_RUNS.push(b);endRun(b,end);}return;}` +
    // A row already paired or ended is never reopened by a foreground progress event.
    `if(LIVE_RUNS.indexOf(r)<0)return;` +
    `if(ev.state==='running'){if(ev.description)r.desc=ev.description;if(typeof ev.elapsedMs==='number'&&ev.elapsedMs>=0)r.t0=Date.now()-ev.elapsedMs;paintRun(r);}` +
    `else endRun(r,end);}` +
    `function toolCmd(raw,host){` +
    `var cmd=document.createElement('span');cmd.className='insrc-toolrow__cmd';` +
    `var p=document.createElement('span');p.className='insrc-toolrow__prompt';p.textContent='$';cmd.appendChild(p);` +
    `var txt=document.createElement('span');txt.textContent=' '+raw;cmd.appendChild(txt);` +
    `return isLong(raw)?host.collapsible(cmd,{defaultCollapsed:true}):cmd;}` +
    `function toolRow(vm,host){` +
    `var raw=vm&&vm.text!=null?vm.text:'';` +
    `var wrap=line('');wrap.textContent='';wrap.className='insrc-msg insrc-msg--tool';` +
    `wrap.appendChild(whoRow('tool','\\u25b8','tool'));` +
    `var box=document.createElement('div');box.className='insrc-toolrow';` +
    `var head=toolCmd(raw,host);box.appendChild(head);wrap.appendChild(box);` +
    `var cid=vm&&vm.meta&&vm.meta.callId!=null?String(vm.meta.callId):'';` +
    `var run=vm&&vm.meta&&vm.meta.live===true?startRun(wrap,box,cid):null;` +
    `PEND.push({wrap:wrap,box:box,head:head,cmd:raw,id:cid,run:run});if(PEND.length>32)PEND.shift();return wrap;}` +
    `register('tool-command',function(vm,host){return toolRow(vm,host);});` +
    // S003 t4: tool results + inline diffs collapse to their caption header via the SAME sc1
    // chevron primitive (k6 c). A caption line stays visible; the body is default-collapsed.
    `function captionRow(vm,host,caption){` +
    `var d=line('');d.className='insrc-msg';` +
    `var cap=document.createElement('div');cap.className='insrc-caption';cap.textContent=caption;` +
    `var body=document.createElement('div');body.textContent=vm&&vm.text!=null?vm.text:'';` +
    `d.textContent='';d.appendChild(cap);d.appendChild(host.collapsible(body,{defaultCollapsed:true}));` +
    `return d;}` +
    `register('inline-diff',function(vm,host){return captionRow(vm,host,(vm&&vm.meta&&vm.meta.caption)||'diff');});` +
    // S001 (dev-chat ux polish): a tool-result row shows the command line (always visible), a visual
    // separator, then the output collapsed to a ~3-line preview (ONLY the output is wrapped in the
    // sc1 collapse primitive; the command stays outside it). className/textContent only (k1, CSP-safe).
    // ISSUE-1163888072faa9f2: pair the result with its pending tool row and attach the separator +
    // collapsed output INSIDE it. A result carrying a call id pairs ONLY with the row of that id (an
    // Edit/Write result has no tool row, so it stays standalone). An id-less result (replay, or a
    // provider without ids) pairs among id-less rows: same command first, else the oldest (a replayed
    // row is labelled by tool name). An unpaired result draws the standalone command + output row below.
    `function takePending(cmd,id){var k;` +
    `if(id!==''){for(k=0;k<PEND.length;k++){if(PEND[k].id===id)return PEND.splice(k,1)[0];}return null;}` +
    `var first=-1;for(k=0;k<PEND.length;k++){if(PEND[k].id!=='')continue;if(first<0)first=k;if(cmd!==''&&PEND[k].cmd===cmd)return PEND.splice(k,1)[0];}` +
    `return first<0?null:PEND.splice(first,1)[0];}` +
    `function toolResultRow(vm,host){` +
    `var meta=(vm&&vm.meta)||{};` +
    `var cmd=meta.command!=null?String(meta.command):'';` +
    `var output=meta.output!=null?String(meta.output):'';` +
    `var pend=takePending(cmd,meta.callId!=null?String(meta.callId):'');` +
    `if(pend){if(pend.run)endRun(pend.run,'done');pend.box.className='insrc-toolrow insrc-toolrow--result';` +
    // A replayed row is labelled by tool name; show the real command once the result carries it.
    `if(cmd!==''&&cmd!==pend.cmd){pend.box.removeChild(pend.head);pend.box.appendChild(toolCmd(cmd,host));}` +
    `var ps=document.createElement('div');ps.className='insrc-toolresult__sep';pend.box.appendChild(ps);` +
    `var po=document.createElement('div');po.className='insrc-toolresult__out';po.textContent=output;` +
    `pend.box.appendChild(isLong(output)?host.collapsible(po,{defaultCollapsed:!meta.open}):po);return expandable(pend.wrap,meta);}` +
    `var wrap=line('');wrap.textContent='';wrap.className='insrc-msg insrc-msg--toolresult';` +
    `if(cmd!==''){var c=document.createElement('div');c.className='insrc-toolresult__cmd';` +
    `var p=document.createElement('span');p.className='insrc-toolresult__prompt';p.textContent='$';c.appendChild(p);` +
    `var ct=document.createElement('span');ct.textContent=' '+cmd;c.appendChild(ct);wrap.appendChild(c);}` +
    `var sep=document.createElement('div');sep.className='insrc-toolresult__sep';wrap.appendChild(sep);` +
    `var out=document.createElement('div');out.className='insrc-toolresult__out';out.textContent=output;` +
    `wrap.appendChild(isLong(output)?host.collapsible(out,{defaultCollapsed:!meta.open}):out);return expandable(wrap,meta);}` +
    `register('tool-result',function(vm,host){return toolResultRow(vm,host);});` +
    // Story E20261013b2e8109f:S001: the diff widget, one per section of a file's diff (the mock is
    // docs/mocks/chat-diff-widget.html). Built through line() like every saved kind, so the live
    // path, the restore handler and the pager's older-page path all append it. The first
    // DIFF_LIMIT lines show; the header and the 'show N more lines' button open the rest. A widget
    // is remembered under its row's sid so a later version of the section (a row with `replaces`)
    // rebuilds it in place. className/textContent only (k1, CSP-safe); open/closed and hidden are
    // classes, never inline styles.
    // Epic 00d80121c593053c Story S001: the language map and the highlighter-markup scanner (diff-highlight.ts), then
    // diffTokens, which colours a section: the old side (context and removed lines) and the new side (context and
    // added lines) are tokenised as two texts, so a comment or string that spans lines stays right and a removed
    // line is never read as part of the added text. Context lines take the new side's runs. It answers undefined
    // (the widget then writes plain text, as before) for an unknown language, a missing highlighter, a throw, a
    // scanner refusal or a line count that does not match.
    DIFF_HIGHLIGHT_SOURCE +
    `function diffTokens(path,lines){try{` +
    `if(typeof hljs==='undefined'||!hljs||typeof hljs.highlight!=='function')return undefined;` +
    `var lang=diffLang(path);if(lang===undefined)return undefined;` +
    `var oT=[],oI=[],nT=[],nI=[];` +
    `for(var i=0;i<lines.length;i++){var l=String(lines[i]);var c=l.charAt(0);if(c==='\\\\')continue;var t=l.slice(1);` +
    `if(c==='-'){oT.push(t);oI.push(i);}else if(c==='+'){nT.push(t);nI.push(i);}else{oT.push(t);oI.push(i);nT.push(t);nI.push(i);}}` +
    `var out=new Array(lines.length);` +
    `function side(texts,idx,keep){if(!texts.length)return true;` +
    `var runs=hljsRuns(hljs.highlight(texts.join('\\n'),{language:lang,ignoreIllegals:true}).value);` +
    `if(runs===undefined||runs.length!==texts.length)return false;` +
    `for(var j=0;j<idx.length;j++){if(keep(String(lines[idx[j]]).charAt(0)))out[idx[j]]=runs[j];}return true;}` +
    `if(!side(oT,oI,function(c){return c==='-';}))return undefined;` +
    `if(!side(nT,nI,function(c){return c!=='-';}))return undefined;` +
    `return out;}catch(e){return undefined;}}` +
    `function fillText(span,runs){for(var k=0;k<runs.length;k++){var u=runs[k];` +
    `span.appendChild(u.cls?dEl('span',u.cls,u.text):document.createTextNode(u.text));}}` +
    `var DIFFS={};var DROW={};var DIFF_LIMIT=${COLLAPSED_LINES};var DIFF_CLS='insrc-term-diff insrc-diffw';` +
    `function dEl(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}` +
    `function fillDiff(box,row,open){` +
    `var kids=box.children;while(kids&&kids.length)box.removeChild(kids[0]);box.textContent='';` +
    `var head=dEl('div','insrc-diffw__head');var chev=dEl('span','insrc-diffw__chev','');head.appendChild(chev);` +
    `head.appendChild(dEl('span','insrc-diffw__glyph','\\u270e'));` +
    `var p=String(row.path!=null?row.path:'');var path=dEl('span','insrc-diffw__path');path.appendChild(dEl('bdi','',p));path.setAttribute('title',p);if(p){path.setAttribute('data-diff-path',p);if((row.newStart||0)>0)path.setAttribute('data-diff-line',String(row.newStart));}head.appendChild(path);` +
    `var kind=row.binary?'binary file':row.fileState==='new'?'new file':row.fileState==='deleted'?'deleted':'';` +
    `if(kind)head.appendChild(dEl('span','insrc-diffw__kind',kind));` +
    `var stat=dEl('span','insrc-diffw__stat');stat.appendChild(dEl('span','insrc-diffw__a','+'+(row.added||0)));stat.appendChild(dEl('span','insrc-diffw__d','\\u2212'+(row.removed||0)));head.appendChild(stat);` +
    `box.appendChild(head);var body=dEl('div','insrc-diffw__body');box.appendChild(body);` +
    `var lines=row.lines||[];` +
    `if(row.binary||lines.length===0){box.className=DIFF_CLS+' insrc-diffw--empty';body.textContent=row.binary?'binary file changed':'no lines';return box;}` +
    // A diff of a file whose patch is over 16 MB is opened in the diff view, never expanded here: the widget keeps its first lines.
    `var big=bigDiff(row);var cut=big?Math.min(lines.length,DIFF_LIMIT):lines.length;var toks=diffTokens(p,lines);` +
    `var oldNo=row.oldStart||0,newNo=row.newStart||0;` +
    `for(var i=0;i<cut;i++){var l=String(lines[i]);var c=l.charAt(0);var note=c==='\\\\';` +
    `var r=dEl('div','insrc-diffw__line insrc-diffw__line--'+(c==='+'?'add':c==='-'?'del':note?'note':'ctx')+(i>=DIFF_LIMIT?' insrc-diffw__line--more':''));` +
    `if(!note&&p){r.setAttribute('data-diff-path',p);if(newNo>0)r.setAttribute('data-diff-line',String(newNo));}` +
    `r.appendChild(dEl('span','insrc-diffw__num',note?'':String(c==='-'?oldNo:newNo)));` +
    `r.appendChild(dEl('span','insrc-diffw__sign',c==='+'?'+':c==='-'?'\\u2212':''));` +
    `var tx=dEl('span','insrc-diffw__text');var runs=toks&&toks[i];` +
    `if(runs)fillText(tx,runs);else tx.textContent=note?l:l.slice(1);r.appendChild(tx);` +
    `if(c==='-')oldNo++;else if(c==='+')newNo++;else if(!note){oldNo++;newNo++;}` +
    `body.appendChild(r);}` +
    `var omitted=row.omitted>0?row.omitted:0;` +
    `if(omitted)body.appendChild(dEl('div','insrc-diffw__omitted',omitted+' more line'+(omitted===1?'':'s')+' not saved'));` +
    `if(big&&lines.length>cut)body.appendChild(dEl('div','insrc-diffw__omitted',(lines.length-cut)+' more line'+(lines.length-cut===1?'':'s')+' not shown here, open the diff to see them'));` +
    `var hidden=big?0:lines.length-DIFF_LIMIT;var isOpen=!!open&&hidden>0;` +
    `if(hidden<=0){box.className=DIFF_CLS;return box;}` +
    `var more=dEl('button','insrc-diffw__more');more.setAttribute('type','button');` +
    `function paint(){box.className=DIFF_CLS+(isOpen?' insrc-diffw--open':'');chev.textContent=isOpen?'\\u25be':'\\u25b8';` +
    `more.textContent=isOpen?'show less':'show '+hidden+' more line'+(hidden===1?'':'s');}` +
    `function toggle(){isOpen=!isOpen;paint();}` +
    `head.setAttribute('role','button');head.setAttribute('tabindex','0');` +
    `head.addEventListener('click',function(e){var t=e&&e.target;while(t){if(t===path)return;t=t.parentNode;}toggle();});more.addEventListener('click',toggle);` +
    `head.addEventListener('keydown',function(e){if(e&&(e.key==='Enter'||e.key===' ')){if(e.preventDefault)e.preventDefault();toggle();}});` +
    `box.appendChild(more);paint();return box;}` +
    // A row with `replaces` is a later version of a section and a withdrawn one is gone: neither
    // draws at its own place.
    `register('diff',function(vm){var row=(vm&&vm.meta)||{};if(row.replaces!=null||row.withdrawn)return null;` +
    `var box=line('');fillDiff(box,row,false);if(row.sid!=null){DIFFS[String(row.sid)]=box;if(typeof row.rowIndex==='number')DROW[String(row.sid)]=row.rowIndex;}return expandable(box,row);});` +
    // redrawDiff(row): rebuild the widget remembered under row.replaces, keep it open if it was
    // open, hide it when the section was withdrawn; nothing when no such widget is held.
    `function redrawDiff(row){if(!row||row.replaces==null)return false;var box=DIFFS[String(row.replaces)];if(!box)return false;` +
    `if(row.withdrawn){var ks=box.children;while(ks&&ks.length)box.removeChild(ks[0]);box.textContent='';box.className=DIFF_CLS+' insrc-diffw--gone';return true;}` +
    `fillDiff(box,row,(' '+box.className+' ').indexOf(' insrc-diffw--open ')>=0);` +
    // the control is drawn again for the section's latest version, at the place of its first row
    `var ri=DROW[String(row.replaces)];if(typeof ri==='number'){row.rowIndex=ri;expandable(box,row);}return true;}` +
    // S004: the approval card (k6 i). requestId/title/detail ride vm.meta (chat-panel's live
    // handler builds the vm from an ApprovalRequestEvent). Icon-only approve(\\u2713)/deny(\\u2717)
    // buttons call the decision sink with (requestId, decision). textContent/className only (k1).
    `register('approval',function(vm){` +
    `var meta=(vm&&vm.meta)||{};` +
    `var rid=meta.requestId!=null?String(meta.requestId):'';` +
    `var card=document.createElement('div');card.className='insrc-approval';card.setAttribute('data-request-id',rid);` +
    `var title=document.createElement('div');title.className='insrc-approval__title';` +
    `title.textContent=meta.title!=null?String(meta.title):((vm&&vm.text)||'Permission request');card.appendChild(title);` +
    // ISSUE-6a811b8a: a card with more requests queued behind it shows its place ('1 of 3');
    // without position/total (or a total of 1) the card is exactly as before.
    `APOS[rid]={title:title,pos:null};posLabel(rid,meta.position,meta.total);` +
    `if(meta.detail!=null&&String(meta.detail)!==''){var det=document.createElement('div');det.className='insrc-approval__detail';det.textContent=String(meta.detail);card.appendChild(det);}` +
    `var actions=document.createElement('div');actions.className='insrc-approval__actions';` +
    `var approve=document.createElement('button');approve.className='insrc-approval__btn insrc-approval__btn--approve';` +
    `approve.setAttribute('aria-label','approve');approve.setAttribute('title','Approve');approve.textContent='\\u2713';` +
    `var deny=document.createElement('button');deny.className='insrc-approval__btn insrc-approval__btn--deny';` +
    `deny.setAttribute('aria-label','deny');deny.setAttribute('title','Deny');deny.textContent='\\u2717';` +
    // S003 (dev-chat ux polish) ac1: once decided, stamp the card with a resolved class (green
    // approved / red rejected) and REMOVE the actions element so the buttons disappear and the
    // card reads as a settled outcome (the pending card is live-only, never persisted).
    `function resolve(dec){try{card.className='insrc-approval insrc-approval--'+(dec==='approve'?'approved':'rejected');if(actions)card.removeChild(actions);}catch(e){}}` +
    `approve.addEventListener('click',function(){resolve('approve');if(DEC)DEC(rid,'approve',meta.target);});` +
    `deny.addEventListener('click',function(){resolve('deny');if(DEC)DEC(rid,'deny',meta.target);});` +
    `actions.appendChild(approve);actions.appendChild(deny);card.appendChild(actions);` +
    `return card;});` +
    // S003 (dev-chat ux polish) t1: the resolved permission-outcome chip — a persisted, non-actionable
    // row (tool name + a decided badge, green approved / red rejected via the approval btn tints). Built
    // via line() so it self-appends (like tool-result), so the live turn-event + replay paths agree.
    `register('permission-outcome',function(vm){` +
    `var meta=(vm&&vm.meta)||{};` +
    `var tool=meta.toolName!=null?String(meta.toolName):'';` +
    `var approved=meta.decision==='approved';` +
    `var wrap=line('');wrap.textContent='';wrap.className='insrc-msg insrc-msg--permoutcome';` +
    `var chip=document.createElement('div');chip.className='insrc-permoutcome insrc-permoutcome--'+(approved?'approved':'rejected');` +
    `var name=document.createElement('span');name.className='insrc-permoutcome__tool';name.textContent=tool;chip.appendChild(name);` +
    `var badge=document.createElement('span');badge.className='insrc-permoutcome__badge insrc-approval__btn--'+(approved?'approve':'deny');` +
    `badge.textContent=approved?'\\u2713 approved':'\\u2717 rejected';chip.appendChild(badge);` +
    `wrap.appendChild(chip);return wrap;});` +
    // S004 (dev-chat ux polish): the interactive selection widget. prompt/options/multi/requestId ride
    // vm.meta. Controls are keyed by ARRAY INDEX (so duplicate option ids still render distinctly);
    // multi:false -> single-select (choosing one clears the others), multi:true -> multi-select. A
    // confirm button (disabled until >=1 chosen) calls the SDEC sink with (requestId, selectedIds).
    // Built via line() so it self-appends (like tool-result). textContent/className only (k1).
    `register('selection-request',function(vm){` +
    `var meta=(vm&&vm.meta)||{};` +
    `var rid=meta.requestId!=null?String(meta.requestId):'';` +
    `var options=Array.isArray(meta.options)?meta.options:[];` +
    `var multi=meta.multi===true;` +
    `var wrap=line('');wrap.textContent='';wrap.className='insrc-msg insrc-msg--selection';` +
    `var card=document.createElement('div');card.className='insrc-select';card.setAttribute('data-request-id',rid);` +
    `var promptEl=document.createElement('div');promptEl.className='insrc-select__prompt';promptEl.textContent=meta.prompt!=null?String(meta.prompt):'';card.appendChild(promptEl);` +
    `var list=document.createElement('div');list.className='insrc-select__options';` +
    `var state=[];var setters=[];` +
    `var confirm=document.createElement('button');` +
    `function anyOn(){for(var a=0;a<state.length;a++){if(state[a])return true;}return false;}` +
    `function refresh(){var none=!anyOn();confirm.disabled=none;confirm.className='insrc-select__confirm'+(none?' insrc-select__confirm--disabled':'');confirm.setAttribute('aria-disabled',none?'true':'false');}` +
    `options.forEach(function(o,i){` +
    `state[i]=false;` +
    `var row=document.createElement('div');row.className='insrc-select__opt';` +
    `var ctl=document.createElement('span');ctl.className='insrc-select__ctl';ctl.setAttribute('role',multi?'checkbox':'radio');` +
    `var lbl=document.createElement('span');lbl.className='insrc-select__label';lbl.textContent=o&&o.label!=null?String(o.label):'';` +
    `function paint(){ctl.textContent=state[i]?(multi?'\\u2611':'\\u25c9'):(multi?'\\u2610':'\\u25cb');ctl.setAttribute('aria-checked',state[i]?'true':'false');row.className='insrc-select__opt'+(state[i]?' insrc-select__opt--on':'');}` +
    `setters[i]=function(on){state[i]=on;paint();};paint();` +
    `row.addEventListener('click',function(){if(multi){setters[i](!state[i]);}else{for(var j=0;j<setters.length;j++){setters[j](false);}setters[i](true);}refresh();});` +
    `row.appendChild(ctl);row.appendChild(lbl);list.appendChild(row);});` +
    `card.appendChild(list);` +
    `confirm.textContent='confirm';confirm.setAttribute('aria-label','confirm selection');` +
    `confirm.addEventListener('click',function(){` +
    `if(confirm.disabled)return;` +
    `var chosen=[];for(var i=0;i<state.length;i++){if(state[i]){var o=options[i]||{};chosen.push(o.id!=null?String(o.id):String(i));}}` +
    `if(chosen.length===0)return;` +
    `if(SDEC)SDEC(rid,chosen,meta.target);` +
    `try{card.className='insrc-select insrc-select--resolved';if(list.parentNode===card)card.removeChild(list);if(confirm.parentNode===card)card.removeChild(confirm);}catch(e){}});` +
    `refresh();card.appendChild(confirm);` +
    `wrap.appendChild(card);return wrap;});` +
    // S004 (dev-chat ux polish): the persisted resolved-selection chip — a ✓ glyph + the chosen
    // label(s), non-actionable (no controls). Built via line() so it self-appends (like tool-result).
    `register('selection-outcome',function(vm){` +
    `var meta=(vm&&vm.meta)||{};` +
    `var chosen=Array.isArray(meta.chosen)?meta.chosen:[];` +
    `var wrap=line('');wrap.textContent='';wrap.className='insrc-msg insrc-msg--selectoutcome';` +
    `var chip=document.createElement('div');chip.className='insrc-selectoutcome';` +
    `var icon=document.createElement('span');icon.className='insrc-selectoutcome__icon';icon.textContent='\\u2713';chip.appendChild(icon);` +
    `var txt=document.createElement('span');txt.className='insrc-selectoutcome__labels';txt.textContent=chosen.map(function(c){return String(c);}).join(', ');chip.appendChild(txt);` +
    `wrap.appendChild(chip);return wrap;});` +
    // S001 t5 (lc1): keyed append. A row rendered with a key is remembered; re-appending the
    // SAME key (a live echo and its session-restored twin) reconciles to the one existing node
    // instead of double-rendering. resetKeys() is called when the transcript is cleared on
    // session-restored, so the fresh replay re-keys from an empty map.
    `var KEYS={};` +
    `function appendKeyed(vm,key){if(vm&&vm.meta&&(vm.meta.preview===true||vm.meta.role==='diff')&&typeof key==='string'&&/^r\\d+$/.test(key))vm.meta.rowIndex=Number(key.slice(1));if(key==null)return renderRow(vm);if(KEYS[key])return KEYS[key];var n=renderRow(vm);if(n)KEYS[key]=n;return n;}` +
    `function resetKeys(){KEYS={};PEND=[];APOS={};DIFFS={};LIVE_RUNS=[];CALLS={};CALL_IDS=[];stopTick();}` +
    // Story E20261012ddc4ede1:S001: the registry's part in paging the transcript. A row trimmed
    // from the view must render again when its page is reloaded, so its key is forgotten; an older
    // page renders with its own (empty) pending-tool list, so it never captures or loses a live
    // tool row; and a pending tool row whose node was trimmed is dropped, so a later result
    // renders as its own row instead of inside a node that is no longer shown.
    `function forgetKeysBefore(idx){for(var k in KEYS){if(/^r\\d+$/.test(k)&&Number(k.slice(1))<idx)delete KEYS[k];}}` +
    // A saved row drawn in full as the chat draws it, for the expansion: a diff with every line shown, a command result unfolded.
    `function expanded(row){if(!row)return null;if(row.role==='diff'){var db=line('');fillDiff(db,row,true);return db;}` +
    `var vm=toViewModel(row);if(vm&&vm.meta){vm.meta.open=true;vm.meta.preview=false;}return withIsolatedPending(function(){return renderRow(vm);});}` +
    `function withIsolatedPending(fn){var live=PEND,runs=LIVE_RUNS;PEND=[];LIVE_RUNS=[];try{return fn();}finally{PEND=live;LIVE_RUNS=runs;if(LIVE_RUNS.length>0&&LIVE_TICK===null)LIVE_TICK=setInterval(tickRuns,1000);}}` +
    `function forgetPendingIn(nodes){` + (options.qa ? `qaForget(nodes);` : '') + `PEND=PEND.filter(function(p){return nodes.indexOf(p.wrap)<0;});LIVE_RUNS=LIVE_RUNS.filter(function(r){return nodes.indexOf(r.wrap)<0;});for(var c in CALLS){if(nodes.indexOf(CALLS[c].wrap)>=0)delete CALLS[c];}for(var k in DIFFS){if(nodes.indexOf(DIFFS[k])>=0)delete DIFFS[k];}}` +
    `return {register:register,expanded:expanded,onExpand:onExpand,onOpenDiff:onOpenDiff,renderRow:renderRow,collapsible:collapsible,toViewModel:toViewModel,appendKeyed:appendKeyed,resetKeys:resetKeys,onApprovalDecision:onApprovalDecision,approvalPosition:approvalPosition,forgetKeysBefore:forgetKeysBefore,withIsolatedPending:withIsolatedPending,forgetPendingIn:forgetPendingIn,toolProgress:toolProgress,redrawDiff:redrawDiff,onSelectionDecision:onSelectionDecision,onAttachmentOpen:onAttachmentOpen,onLinkOpen:onLinkOpen,setRunIdentity:setRunIdentity,attachmentSize:attSize` + (options.qa ? ',qaMessage:qaMessage,qaReset:qaReset,qaNotice:qaNotice,qaOptions:qaOptions,qaRestoreSource:qaRestoreSource,qaSnapshot:qaSnapshot,qaRecoveryMessage:qaRecoveryMessage' : '') + `};}`
  );
}
