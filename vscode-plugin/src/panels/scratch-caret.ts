/** Correct the existing virtual cursor's coordinates under CSS zoom. Crepe's
 * cursor subtracts screen rectangles but writes them as unscaled CSS lengths.
 * This adapter has presentation authority only: no model/selection mutations. */
import { $prose } from '@milkdown/kit/utils';
import { Plugin, TextSelection } from '@milkdown/kit/prose/state';

export const scratchCaret = $prose(() => new Plugin({
  view(view) {
    let frame: number | undefined, stopped = false;
    const paint = (): void => {
      frame = undefined;
      if (stopped || !view.hasFocus() || !(view.state.selection instanceof TextSelection) || !view.state.selection.empty) return;
      const selection = view.dom.ownerDocument.getSelection();
      if (!selection?.rangeCount || !selection.anchorNode || !view.dom.contains(selection.anchorNode)) return;
      const cursor = view.dom.querySelector<HTMLElement>('.prosemirror-virtual-cursor');
      if (!cursor) return;
      const range = selection.getRangeAt(0).cloneRange(); range.collapse(true);
      const caret = [...range.getClientRects()].at(-1) ?? view.coordsAtPos(view.state.selection.head);
      const editor = view.dom.getBoundingClientRect();
      const sx = view.dom.offsetWidth ? editor.width / view.dom.offsetWidth : 1;
      const sy = view.dom.offsetHeight ? editor.height / view.dom.offsetHeight : 1;
      if (!caret || sx <= 0 || sy <= 0) return;
      cursor.style.left = `${(caret.left - editor.left) / sx}px`;
      cursor.style.top = `${(caret.top - editor.top) / sy}px`;
      cursor.style.height = `${(caret.bottom - caret.top) / sy}px`;
    };
    const schedule = (): void => { if (!stopped && frame === undefined) frame = requestAnimationFrame(paint); };
    const resize = new ResizeObserver(schedule); resize.observe(view.dom);
    view.dom.ownerDocument.addEventListener('selectionchange', schedule);
    schedule();
    return { update: schedule, destroy() {
      stopped = true; if (frame !== undefined) cancelAnimationFrame(frame);
      resize.disconnect(); view.dom.ownerDocument.removeEventListener('selectionchange', schedule);
    } };
  },
}));
