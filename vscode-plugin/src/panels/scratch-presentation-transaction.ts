/** Verify the operation, never a caller-supplied presentation metadata flag. */
import { Mark } from '@milkdown/kit/prose/model';
import type { Transaction } from '@milkdown/kit/prose/state';
import { ReplaceAroundStep } from '@milkdown/kit/prose/transform';
export function scratchHeadingIdsOnly(transaction: Transaction): boolean {
  if (!transaction.steps.length) return false;
  return transaction.steps.every((step, index) => {
    if (!(step instanceof ReplaceAroundStep) || step.from + 1 !== step.gapFrom || step.to - 1 !== step.gapTo || step.insert !== 1 ||
        step.slice.openStart || step.slice.openEnd || step.slice.content.childCount !== 1) return false;
    const next = step.slice.content.firstChild!, previous = transaction.docs[index]!.nodeAt(step.from);
    if (!previous || previous.type.name !== 'heading' || next.type !== previous.type || next.content.size ||
        step.to !== step.from + previous.nodeSize || !Mark.sameSet(previous.marks, next.marks)) return false;
    const keys = new Set([...Object.keys(previous.attrs), ...Object.keys(next.attrs)]);
    for (const key of keys) if (key !== 'id' && previous.attrs[key] !== next.attrs[key]) return false;
    return true;
  });
}
