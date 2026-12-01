/** Explicit, note-local creation only. No general transaction grant exists. */
import { Fragment } from '@milkdown/kit/prose/model';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { TextSelection, type EditorState, type Transaction } from '@milkdown/kit/prose/state';
import { scratchSourceCodec } from './scratch-markdown.js';
import type { ScratchDatedShape, ScratchDatedStamp } from './scratch-dated-model.js';
interface Heading { readonly type: string; readonly depth?: number; readonly value?: string; readonly children?: readonly Heading[]; readonly position?: { readonly start: { readonly offset?: number }; readonly end: { readonly offset?: number } } }
interface Creation { readonly before: ProseNode; readonly document: ProseNode; readonly steps: readonly unknown[]; readonly draft: string }
export class ScratchDatedCreation {
  private readonly candidates = new WeakMap<Transaction, Creation>();
  matches(tr: Transaction): boolean {
    const value = this.candidates.get(tr);
    return !!value && value.before === tr.before && value.document === tr.doc && value.steps.length === tr.steps.length && value.steps.every((step, i) => step === tr.steps[i]);
  }
  take(tr: Transaction): string | undefined {
    const value = this.matches(tr) ? this.candidates.get(tr) : undefined;
    this.candidates.delete(tr); return value?.draft;
  }
  forget(tr: Transaction): void { this.candidates.delete(tr); }
  /** Source positions are anchored by complete root-heading occurrence order,
   * never by searching timestamp text (which may recur inside code/Undated). */
  create(source: string, state: EditorState, shape: ScratchDatedShape, capture: () => ScratchDatedStamp): { transaction: Transaction; draft: string; body: number; day: string } {
    if (shape.document !== state.doc || shape.kind === 'invalid') throw new Error('Wait for the current dated sections before creating an entry.');
    const tree = scratchSourceCodec.parse(source) as Heading;
    const raw = tree.children?.filter(node => node.type === 'heading') ?? [];
    const anchors = new Map<number, { start: number; end: number }>();
    const text = (node: Heading): string => node.value ?? node.children?.map(text).join('') ?? '';
    let ordinal = 0, position = 0;
    state.doc.forEach(node => {
      if (node.type.name === 'heading') {
        const heading = raw[ordinal++], start = heading?.position?.start.offset, end = heading?.position?.end.offset;
        if (!heading || heading.depth !== node.attrs['level'] || text(heading) !== node.textContent || start === undefined || end === undefined) throw new Error('Source heading anchors changed; retry after synchronization.');
        const bom = source.startsWith('\uFEFF') ? 1 : 0;
        anchors.set(position, { start: start + bom, end: end + bom });
      }
      position += node.nodeSize;
    });
    if (ordinal !== raw.length) throw new Error('Source heading anchors are ambiguous; use the text editor.');
    const heading = state.schema.nodes['heading'], paragraph = state.schema.nodes['paragraph'];
    if (!heading || !paragraph) throw new Error('Configured Markdown schema is unavailable.');
    const stamp = capture();
    const dayNode = () => heading.create({ level: 2 }, state.schema.text(stamp.day));
    const entryNode = heading.create({ level: 3 }, state.schema.text(stamp.text));
    const nodes: ProseNode[] = [], lines: string[] = [];
    let at: number, end: number, offset: number;
    if (shape.kind === 'legacy') {
      at = shape.titleTo; end = shape.undated.count ? at : state.doc.content.size;
      offset = at ? anchors.get(0)!.end : source.startsWith('\uFEFF') ? 1 : 0;
      nodes.push(dayNode(), entryNode, paragraph.create());
      lines.push(`## ${stamp.day}`, `### ${stamp.text}`, '<br />');
      if (shape.undated.count) { nodes.push(heading.create({ level: 2 }, state.schema.text('Undated'))); lines.push('## Undated'); }
    } else {
      const day = shape.days.find(day => day.day === stamp.day);
      if (day) at = day.entries.find(entry => entry.stamp.epochMs <= stamp.epochMs)?.from ?? day.to;
      else { at = shape.days.find(day => day.day < stamp.day)?.from ?? shape.undated?.from ?? state.doc.content.size; nodes.push(dayNode()); lines.push(`## ${stamp.day}`); }
      end = at;
      offset = at === state.doc.content.size ? source.length : anchors.get(at)?.start ?? -1;
      if (offset < 0) throw new Error('Cannot locate the exact source boundary for this entry.');
      nodes.push(entryNode, paragraph.create()); lines.push(`### ${stamp.text}`, '<br />');
    }
    const eol = source.includes('\r\n') ? '\r\n' : '\n';
    const prefix = source.slice(0, offset), suffix = source.slice(offset);
    const before = prefix.replace(/^\uFEFF/, '');
    const separator = (value: string): string => value.endsWith(eol + eol) ? '' : value.endsWith(eol) ? eol : eol + eol;
    const leading = before ? separator(before) : '';
    const trailing = !suffix ? eol : suffix.startsWith(eol + eol) ? '' : suffix.startsWith(eol) ? eol : eol + eol;
    const draft = prefix + leading + lines.join(eol + eol) + trailing + suffix;
    const body = at + (nodes[0] === entryNode ? 0 : nodes[0]!.nodeSize) + entryNode.nodeSize + 1;
    const transaction = state.tr.replaceWith(at, end, Fragment.fromArray(nodes));
    transaction.setSelection(TextSelection.create(transaction.doc, body));
    this.candidates.set(transaction, { before: state.doc, document: transaction.doc, steps: [...transaction.steps], draft });
    return { transaction, draft, body, day: stamp.day };
  }
}
