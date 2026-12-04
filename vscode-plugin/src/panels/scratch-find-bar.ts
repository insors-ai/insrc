import { scratchFindQueryError, type ScratchFindState } from './scratch-find.js';
import { scratchIcon, setScratchIcon, type ScratchIcon } from './scratch-icons.js';

/** Local form controls keep browser textbox history; only explicit Find
 * actions leave this component. No document/host/editor authority. */
export class ScratchFindBar {
  readonly element = document.createElement('div');
  readonly query = document.createElement('input');
  readonly status = document.createElement('span');
  private readonly previous: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly retry: HTMLButtonElement;
  private readonly clear: HTMLButtonElement;
  private readonly details = document.createElement('div');
  private enabled = true;
  composing = false;
  private ready = false;
  private pointerNavigationAllowed: boolean | undefined;
  private navigationAllowed(): boolean { return this.enabled && this.ready && !this.composing; }
  private updateNavigation(): void { this.previous.disabled = this.next.disabled = !this.navigationAllowed(); this.clear.disabled = !this.enabled || this.composing; this.retry.disabled = !this.enabled; }
  constructor(actions: { query(value: string): void; move(delta: -1 | 1): void; close(): void; retry(): void }) {
    this.element.className = 'scratch-find-bar';
    this.element.setAttribute('role', 'search'); this.element.setAttribute('aria-label', 'Find in note');
    this.query.type = 'text'; this.query.setAttribute('aria-label', 'Find in note'); this.query.autocomplete = 'off'; this.query.spellcheck = false;
    this.query.placeholder = 'Search scratchpad…';
    this.query.setAttribute('aria-description', 'Literal, case-insensitive search of note text, code and image captions. Markdown formatting, URLs and hidden metadata are excluded.');
    this.query.addEventListener('input', () => { if (!this.composing) actions.query(this.query.value); });
    this.query.addEventListener('compositionstart', () => { this.composing = true; this.updateNavigation(); });
    this.query.addEventListener('compositionend', () => { this.composing = false; actions.query(this.query.value); this.updateNavigation(); });
    this.status.className = 'scratch-find-status'; this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite'); this.status.setAttribute('aria-atomic', 'true');
    const button = (label: string, icon: ScratchIcon, action: (event: MouseEvent) => void): HTMLButtonElement => {
      const button = document.createElement('button'); button.type = 'button'; setScratchIcon(button, icon); button.title = label; button.setAttribute('aria-label', label);
      button.addEventListener('mousedown', event => event.preventDefault()); // pointer actions retain query focus; Tab still reaches every control
      button.addEventListener('click', action); return button;
    };
    const move = (delta: -1 | 1, event: MouseEvent): void => {
      const eligible = event.detail === 0 || this.pointerNavigationAllowed !== false;
      this.pointerNavigationAllowed = undefined;
      if (eligible && this.navigationAllowed()) actions.move(delta);
    };
    this.previous = button('Previous match (Shift+Enter)', 'previous', event => move(-1, event));
    this.next = button('Next match (Enter)', 'next', event => move(1, event));
    this.element.addEventListener('pointerdown', event => {
      const target = event.target instanceof Element ? event.target.closest('button') : undefined;
      if (target !== this.previous && target !== this.next) return;
      // Disabled controls may suppress mousedown and commit IME on blur.
      // Capture eligibility before that default action can re-enable a click.
      this.pointerNavigationAllowed = this.navigationAllowed(); event.preventDefault();
    }, true);
    this.retry = button('Retry Find', 'retry', actions.retry);
    this.clear = button('Clear search', 'clear', () => {
      if (!this.enabled || this.composing) return;
      this.query.value = ''; actions.query(''); this.clear.hidden = true; this.query.focus();
    });
    const field = document.createElement('div'); field.className = 'scratch-find-input';
    const icon = scratchIcon('search'); icon.classList.add('scratch-search-icon');
    field.append(icon, this.query, this.clear);
    this.details.className = 'scratch-find-details'; this.details.append(this.status, this.previous, this.next, this.retry);
    this.element.append(field, this.details);
    this.update({ phase: 'closed', query: '' });
  }
  setEnabled(enabled: boolean): void { this.enabled = enabled; this.query.disabled = !enabled; this.updateNavigation(); }
  update(state: ScratchFindState): void {
    if (state.phase === 'closed') this.composing = false;
    this.details.hidden = state.phase === 'closed' || state.phase === 'empty';
    this.element.dataset['phase'] = state.phase;
    if (!this.composing && this.query.value !== state.query) this.query.value = state.query;
    this.clear.hidden = !this.query.value;
    this.ready = state.phase === 'ready'; this.updateNavigation();
    this.retry.hidden = state.phase !== 'unavailable';
    this.query.setAttribute('aria-invalid', String(state.phase === 'unavailable' && scratchFindQueryError(state.query) !== undefined));
    this.element.setAttribute('aria-busy', String(state.phase === 'searching'));
    this.status.textContent = state.phase === 'ready' ? `${state.index + 1} of ${state.total}` : state.phase === 'no-match' ? 'No matches' :
      state.phase === 'searching' ? (state.previous ? `Searching… (previous: ${state.previous.index + 1} of ${state.previous.total})` : 'Searching…') : state.phase === 'unavailable' ? state.message : 'Type to find in note';
  }
}
