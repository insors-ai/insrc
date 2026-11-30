import { scratchFindQueryError, type ScratchFindState } from './scratch-find.js';

/** Local form controls keep browser textbox history; only explicit Find
 * actions leave this component. No document/host/editor authority. */
export class ScratchFindBar {
  readonly element = document.createElement('div');
  readonly query = document.createElement('input');
  readonly status = document.createElement('span');
  private readonly previous: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly retry: HTMLButtonElement;
  composing = false;
  private ready = false;
  private pointerNavigationAllowed: boolean | undefined;
  private navigationAllowed(): boolean { return this.ready && !this.composing; }
  private updateNavigation(): void { this.previous.disabled = this.next.disabled = !this.navigationAllowed(); }
  constructor(actions: { query(value: string): void; move(delta: -1 | 1): void; close(): void; retry(): void }) {
    this.element.className = 'scratch-find-bar'; this.element.hidden = true;
    this.element.setAttribute('role', 'search'); this.element.setAttribute('aria-label', 'Find in note');
    this.query.type = 'text'; this.query.setAttribute('aria-label', 'Find in note'); this.query.autocomplete = 'off'; this.query.spellcheck = false;
    this.query.addEventListener('input', () => { if (!this.composing) actions.query(this.query.value); });
    this.query.addEventListener('compositionstart', () => { this.composing = true; this.updateNavigation(); });
    this.query.addEventListener('compositionend', () => { this.composing = false; actions.query(this.query.value); this.updateNavigation(); });
    this.status.className = 'scratch-find-status'; this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite'); this.status.setAttribute('aria-atomic', 'true');
    const button = (label: string, text: string, action: (event: MouseEvent) => void): HTMLButtonElement => {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = text; button.title = label; button.setAttribute('aria-label', label);
      button.addEventListener('mousedown', event => event.preventDefault()); // pointer actions retain query focus; Tab still reaches every control
      button.addEventListener('click', action); return button;
    };
    const move = (delta: -1 | 1, event: MouseEvent): void => {
      const eligible = event.detail === 0 || this.pointerNavigationAllowed !== false;
      this.pointerNavigationAllowed = undefined;
      if (eligible && this.navigationAllowed()) actions.move(delta);
    };
    this.previous = button('Previous match (Shift+Enter)', '↑', event => move(-1, event));
    this.next = button('Next match (Enter)', '↓', event => move(1, event));
    this.element.addEventListener('pointerdown', event => {
      const target = event.target instanceof Element ? event.target.closest('button') : undefined;
      if (target !== this.previous && target !== this.next) return;
      // Disabled controls may suppress mousedown and commit IME on blur.
      // Capture eligibility before that default action can re-enable a click.
      this.pointerNavigationAllowed = this.navigationAllowed(); event.preventDefault();
    }, true);
    this.retry = button('Retry Find', 'Retry', actions.retry);
    const close = button('Close Find (Escape)', '×', actions.close);
    const help = document.createElement('small'); help.className = 'scratch-find-help';
    help.textContent = 'Literal · Case-insensitive. Note text, code and image captions; Markdown formatting, URLs and hidden metadata are excluded.';
    this.element.append(this.query, this.status, this.previous, this.next, this.retry, close, help);
  }
  update(state: ScratchFindState): void {
    if (state.phase === 'closed') this.composing = false;
    this.element.hidden = state.phase === 'closed';
    this.element.dataset['phase'] = state.phase;
    if (!this.composing && this.query.value !== state.query) this.query.value = state.query;
    this.ready = state.phase === 'ready'; this.updateNavigation();
    this.retry.hidden = state.phase !== 'unavailable';
    this.query.setAttribute('aria-invalid', String(state.phase === 'unavailable' && scratchFindQueryError(state.query) !== undefined));
    this.element.setAttribute('aria-busy', String(state.phase === 'searching'));
    this.status.textContent = state.phase === 'ready' ? `${state.index + 1} of ${state.total}` : state.phase === 'no-match' ? 'No matches' :
      state.phase === 'searching' ? (state.previous ? `Searching… (previous: ${state.previous.index + 1} of ${state.previous.total})` : 'Searching…') : state.phase === 'unavailable' ? state.message : 'Type to find in note';
  }
}
