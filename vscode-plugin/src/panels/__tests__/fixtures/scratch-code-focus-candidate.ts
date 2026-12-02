/** Fixture-only public API candidate. Never imported by a release entrypoint. */
import type { Crepe } from '@milkdown/crepe';
import { CodeMirrorBlock } from '@milkdown/kit/component/code-block';
import { EditorViewReady, editorViewCtx } from '@milkdown/kit/core';
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state';
import { EditorView as CodeView } from '@codemirror/view';
import type { MilkdownPlugin } from '@milkdown/kit/ctx';
import type { EditorView, NodeView, NodeViewConstructor } from '@milkdown/kit/prose/view';

type Audit = { enabled: boolean; installed: number; classVerified: number; stateSelections: number; originalSelects: number; currentHandoffs: number; innerMutations: number; defaultMutations: number; delegatedMutations: number; foregroundRetargets: number; created: number; destroyed: number; calls: Record<string, number>; forwarded: number; blocked: number; scoped: number; denied: number; disposed: number };
const global = globalThis as typeof globalThis & { __scratchCodeFocusMode?: boolean; __scratchCodeFocusAudit?: Audit };
export const focusAudit: Audit = global.__scratchCodeFocusAudit = { enabled: global.__scratchCodeFocusMode === true, installed: 0, classVerified: 0, stateSelections: 0, originalSelects: 0, currentHandoffs: 0, innerMutations: 0, defaultMutations: 0, delegatedMutations: 0, foregroundRetargets: 0, created: 0, destroyed: 0, calls: {}, forwarded: 0, blocked: 0, scoped: 0, denied: 0, disposed: 0 };
const controllers = new WeakMap<EditorView, { explicit(allowed: boolean, effect: () => void): void; focus(allowed: boolean, effect: () => void): void; dispose(): void }>();
export function installFocusCandidate(view: EditorView, enabled: boolean) {
  focusAudit.enabled = enabled;
  if (controllers.has(view)) throw new Error('Focus candidate installed twice');
  const factories = view.props.nodeViews;
  const original: NodeViewConstructor | undefined = factories?.['code_block'];
  if (!original || !view.state.schema.nodes['code_block']) throw new Error('Configured public code-block factory is unavailable');
  let live = true, intentional = false, retargeting = false;
  const entries = new Set<{ node: NodeView; getPos: () => number | undefined; select: NonNullable<NodeView['setSelection']> }>();
  const ownsFocus = (dom: globalThis.Node) => {
    if (!live || !view.dom.isConnected || !dom.isConnected || !view.dom.ownerDocument.hasFocus()) return false;
    let active = view.root.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    if (active === view.dom) return true;
    if (!(dom instanceof HTMLElement)) return false;
    const elements = dom.querySelectorAll<HTMLElement>('.cm-editor');
    if (elements.length !== 1) return false;
    const element = elements.item(0);
    const cm = element ? CodeView.findFromDOM(element) : undefined;
    return !!cm && cm.root === view.root && !!active &&
      (active === cm.contentDOM || cm.contentDOM.contains(active));
  };
  const count = (name: string) => { focusAudit.calls[name] = (focusAudit.calls[name] ?? 0) + 1; };
  const wrapped: NodeViewConstructor = (...args) => {
    const node = original(...args);
    const block = node instanceof CodeMirrorBlock ? node : undefined;
    if (enabled && (!block || !block.selected || typeof block.selected.value !== 'boolean')) {
      node.destroy?.call(node);
      throw new Error('Configured exported CodeMirrorBlock selected-state contract is unavailable');
    }
    if (block) focusAudit.classVerified++;
    let destroyed = false; focusAudit.created++;
    const codeOwner = () => {
      if (!live || destroyed || !(node.dom instanceof HTMLElement) || !view.dom.isConnected || !node.dom.isConnected || !view.dom.contains(node.dom)) return undefined;
      let position: number | undefined;
      try { position = args[2](); } catch { return undefined; }
      if (position === undefined || position < 0 || view.nodeDOM(position) !== node.dom) return undefined;
      const currentNode = view.state.doc.nodeAt(position);
      const elements = node.dom.querySelectorAll<HTMLElement>('.cm-editor');
      if (elements.length !== 1) return undefined;
      const element = elements.item(0);
      const cm = element ? CodeView.findFromDOM(element) : undefined;
      if (!currentNode || currentNode.type !== view.state.schema.nodes['code_block'] || !cm ||
        !cm.dom.isConnected || !cm.contentDOM.isConnected || !node.dom.contains(cm.dom) ||
        !cm.dom.contains(cm.contentDOM) || cm.root !== view.root ||
        cm.state.doc.toString() !== currentNode.textContent) return undefined;
      return { position, cm };
    };
    const ownsCodeTextFocus = (cm: CodeView) => {
      if (!view.dom.ownerDocument.hasFocus() || view.composing || cm.composing) return false;
      let active = view.root.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return !!active && (active === cm.contentDOM || cm.contentDOM.contains(active));
    };
    const facade: NodeView = { get dom() { return node.dom; } };
    if ('contentDOM' in node) Object.defineProperty(facade, 'contentDOM', { get: () => node.contentDOM });
    if ('multiType' in node) Object.defineProperty(facade, 'multiType', { get: () => node.multiType });
    const current = () => { if (destroyed) throw new Error('Callback after NodeView destruction'); };
    if (node.update) facade.update = (...values) => { current(); count('update'); return node.update!.apply(node, values); };
    if (node.selectNode) facade.selectNode = () => {
      current(); count('selectNode');
      if (enabled) {
        // HLD11/LLD5 retains the original exported selection-state owner.
        block!.selected.value = true;
        focusAudit.stateSelections++;
        const owner = codeOwner(), selection = view.state.selection;
        if (!retargeting && owner && selection instanceof NodeSelection &&
          selection.from === owner.position && ownsCodeTextFocus(owner.cm)) {
          const doc = view.state.doc;
          retargeting = true;
          try {
            view.dom.focus({ preventScroll: true });
            if (view.state.doc !== doc || view.state.selection !== selection) throw new Error('Whole-node retarget changed model');
            focusAudit.foregroundRetargets++;
          } finally { retargeting = false; }
        }
      } else { focusAudit.originalSelects++; node.selectNode!.call(node); }
    };
    if (node.deselectNode) facade.deselectNode = () => { current(); count('deselectNode'); node.deselectNode!.call(node); };
    if (node.stopEvent) facade.stopEvent = event => { current(); count('stopEvent'); return node.stopEvent!.call(node, event); };
    if (enabled || node.ignoreMutation) facade.ignoreMutation = mutation => {
      current(); count('ignoreMutation');
      if (enabled && mutation.type === 'selection') {
        const owner = codeOwner(), model = view.state.selection;
        // Document selection cannot prove ownership across a foreign shadow
        // root; unknown endpoints simply retain original/default behavior.
        const selection = node.dom.ownerDocument.getSelection();
        if (owner && ownsCodeTextFocus(owner.cm) && model instanceof TextSelection &&
          model.$anchor.sameParent(model.$head) && model.$anchor.parent.type.spec.code &&
          model.$anchor.before() === owner.position && selection?.anchorNode && selection.focusNode &&
          owner.cm.contentDOM.contains(selection.anchorNode) && owner.cm.contentDOM.contains(selection.focusNode)) {
          focusAudit.innerMutations++;
          return true;
        }
      }
      if (node.ignoreMutation) { focusAudit.delegatedMutations++; return node.ignoreMutation.call(node, mutation); }
      focusAudit.defaultMutations++;
      return !node.contentDOM && mutation.type !== 'selection';
    };
    if (node.setSelection) facade.setSelection = (...values) => {
      current(); count('setSelection');
      if (enabled && !intentional && !ownsFocus(node.dom)) { focusAudit.blocked++; return; }
      focusAudit.forwarded++; node.setSelection!.apply(node, values);
    };
    const entry = facade.setSelection ? { node, getPos: args[2], select: facade.setSelection } : undefined;
    if (entry) entries.add(entry);
    facade.destroy = () => { current(); destroyed = true; if (entry) entries.delete(entry); focusAudit.destroyed++; node.destroy?.call(node); };
    return facade;
  };
  const control = {
    explicit(allowed: boolean, effect: () => void) {
      if (!enabled) { effect(); return; }
      if (!live || !allowed || !view.dom.isConnected || intentional) { focusAudit.denied++; return; }
      intentional = true; focusAudit.scoped++;
      try { effect(); } finally { intentional = false; }
    },
    focus(allowed: boolean, effect: () => void) {
      control.explicit(allowed, () => {
        // Explicit readonly return needs a real DOM focus target before the
        // public selection synchronization. This stays inside the checked scope.
        const beforeDoc = view.state.doc, beforeSelection = view.state.selection;
        view.dom.focus();
        effect();
        if (!enabled) return;
        if (view.state.doc !== beforeDoc || view.state.selection !== beforeSelection) throw new Error('Current model changed during explicit focus transfer');
        const selection = view.state.selection;
        // Native command return is model-authoritative. Pointer/Tab/Find
        // focus events never call this path and retain their own selection.
        if (!(selection instanceof TextSelection) || !selection.$anchor.sameParent(selection.$head) || !selection.$anchor.parent.type.spec.code) return;
        const position = selection.$anchor.before();
        const owners = [...entries].filter(entry => entry.getPos() === position);
        if (owners.length !== 1) throw new Error('Current code selection owner is unavailable or ambiguous');
        const owner = owners[0]!;
        if (!owner.node.dom.isConnected || view.nodeDOM(position) !== owner.node.dom) throw new Error('Current code view identity changed');
        const base = position + 1, anchor = selection.anchor - base, head = selection.head - base;
        const size = selection.$anchor.parent.content.size;
        if (anchor < 0 || head < 0 || anchor > size || head > size) throw new Error('Current code selection is out of bounds');
        owner.select(anchor, head, view.root);
        if (view.state.doc !== beforeDoc || view.state.selection !== beforeSelection) throw new Error('Public current-selection handoff changed the outer model');
        focusAudit.currentHandoffs++;
      });
    },
    dispose() { if (!live) throw new Error('Focus controller disposed twice'); live = false; intentional = false; retargeting = false; entries.clear(); controllers.delete(view); focusAudit.disposed++; },
  };
  controllers.set(view, control);
  view.setProps({ nodeViews: { ...factories, code_block: wrapped } });
  focusAudit.installed++;
  return control;
}
export function attachFocusCandidate(crepe: Crepe): void {
  const plugin: MilkdownPlugin = ctx => async () => {
    await ctx.wait(EditorViewReady);
    const control = installFocusCandidate(ctx.get(editorViewCtx), focusAudit.enabled);
    return () => control.dispose();
  };
  crepe.editor.use(plugin);
}
export function explicitFocusCandidate(view: EditorView, allowed: boolean, effect: () => void): void {
  const control = controllers.get(view);
  if (!control) throw new Error('Public focus candidate is not ready');
  control.focus(allowed, effect);
}
