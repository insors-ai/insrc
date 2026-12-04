/** Map selectable display widgets without treating their text as source offsets. */
import type { EditorView } from '@milkdown/kit/prose/view';
import { currentScratchDateLabels, scratchDateLabelAt, type ScratchDateLabel, type ScratchDateLabelProjection } from './scratch-date-labels.js';

export interface ScratchVisibleSelection {
  readonly text: string;
  readonly from: number;
  readonly to: number;
  readonly dateLabels?: ScratchDateLabelProjection;
}

const elementAt = (node: Node): Element | null => node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
export function scratchSelectionInDate(node: Node | null): boolean { return !!node && !!elementAt(node)?.closest('.scratch-date-label'); }

/** Failure-path check for an unowned/stale rendered label, only on explicit
 * clipboard/edit actions with a range. Never on ordinary collapsed typing. */
export function scratchRangeTouchesDate(root: HTMLElement, range: Range): boolean {
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return false;
  return [...root.querySelectorAll('.scratch-date-label')].some(span => range.intersectsNode(span));
}

/** Refuses stale/hidden/foreign DOM. The caller retains existing code-view handling. */
export function extractScratchVisibleSelection(view: EditorView, range: Range, labels: ScratchDateLabelProjection | undefined,
  hidden: readonly { from: number; to: number }[]): ScratchVisibleSelection | undefined {
  const document = view.state.doc;
  if (!view.dom.isConnected || !range.startContainer.isConnected || !range.endContainer.isConnected ||
    !view.dom.contains(range.startContainer) || !view.dom.contains(range.endContainer) || labels && !currentScratchDateLabels(document, labels)) return;
  const endpoint = (node: Node, offset: number, end: boolean): { position: number; label?: ScratchDateLabel; offset?: number } | undefined => {
    const element = elementAt(node);
    if (element?.closest('button,.scratch-day-hidden,.scratch-date-source,.cm-editor')) return;
    const span = element?.closest('.scratch-date-label');
    if (!span) return { position: view.posAtDOM(node, offset) };
    if (!labels) return;
    const label = scratchDateLabelAt(labels, Number(span.getAttribute('data-scratch-date-label')));
    const owner = label && view.nodeDOM(label.nodePosition);
    if (!label || !owner?.contains(span) || span.textContent !== label.text || span.childNodes.length !== 1 || !span.firstChild ||
      span.firstChild.nodeType !== Node.TEXT_NODE) return;
    const at = node === span ? offset === 0 ? 0 : offset === 1 ? label.text.length : -1 : node === span.firstChild ? offset : -1;
    if (!Number.isInteger(at) || at < 0 || at > label.text.length) return;
    return { position: end ? label.sourceTo : label.sourceFrom, label, offset: at };
  };
  try {
    const start = endpoint(range.startContainer, range.startOffset, false), end = endpoint(range.endContainer, range.endOffset, true);
    if (!start || !end || start.position > end.position || hidden.some(r => start.position < r.to && end.position > r.from)) return;
    let text = '', first = true, used = false;
    // Match ProseMirror's textBetween separators/leaf behavior, substituting
    // only proved heading owners. Walk the selected interval, never serialize.
    document.nodesBetween(start.position, end.position, (node, position) => {
      const label = labels && node.type.name === 'heading' ? scratchDateLabelAt(labels, position) : undefined;
      const owned = label?.nodePosition === position ? label : undefined;
      const leaf = node.isLeaf ? node.type.name === 'hardbreak' ? '\n' : typeof node.attrs['alt'] === 'string' ? node.attrs['alt'] : '' : '';
      if (node.isBlock && (node.isTextblock || leaf)) {
        if (first) first = false; else text += '\n\n';
      }
      if (owned) {
        used = true;
        text += owned.text.slice(start.label === owned ? start.offset : 0, end.label === owned ? end.offset : owned.text.length);
        return false;
      }
      if (node.isText) text += node.text!.slice(Math.max(start.position, position) - position, end.position - position);
      else if (node.isLeaf) text += leaf;
      return undefined;
    });
    return { text, from: start.position, to: end.position, ...(used && labels ? { dateLabels: labels } : {}) };
  } catch { return; }
}
