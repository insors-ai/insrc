/** Fixture-only public API candidate. Never imported by a release entrypoint. */
import type { Crepe } from '@milkdown/crepe';
import { EditorViewReady, editorViewCtx } from '@milkdown/kit/core';
import type { MilkdownPlugin } from '@milkdown/kit/ctx';
import type { EditorView, NodeView, NodeViewConstructor } from '@milkdown/kit/prose/view';

type Audit = { enabled: boolean; installed: number; created: number; destroyed: number; calls: Record<string, number>; forwarded: number; blocked: number; scoped: number; denied: number; disposed: number };
const global = globalThis as typeof globalThis & { __scratchCodeFocusMode?: boolean; __scratchCodeFocusAudit?: Audit };
export const focusAudit: Audit = global.__scratchCodeFocusAudit = { enabled: global.__scratchCodeFocusMode === true, installed: 0, created: 0, destroyed: 0, calls: {}, forwarded: 0, blocked: 0, scoped: 0, denied: 0, disposed: 0 };
const controllers = new WeakMap<EditorView, { explicit(allowed: boolean, effect: () => void): void; dispose(): void }>();
export function installFocusCandidate(view: EditorView, enabled: boolean) {
  focusAudit.enabled = enabled;
  if (controllers.has(view)) throw new Error('Focus candidate installed twice');
  const factories = view.props.nodeViews;
  const original: NodeViewConstructor | undefined = factories?.['code_block'];
  if (!original || !view.state.schema.nodes['code_block']) throw new Error('Configured public code-block factory is unavailable');
  let live = true, intentional = false;
  const ownsFocus = (dom: HTMLElement) => {
    if (!live || !view.dom.isConnected || !dom.isConnected || !view.dom.ownerDocument.hasFocus()) return false;
    let active = view.root.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return !!active && view.dom.contains(active);
  };
  const count = (name: string) => { focusAudit.calls[name] = (focusAudit.calls[name] ?? 0) + 1; };
  const wrapped: NodeViewConstructor = (...args) => {
    const node = original(...args); let destroyed = false; focusAudit.created++;
    const facade: NodeView = { get dom() { return node.dom; } };
    if ('contentDOM' in node) Object.defineProperty(facade, 'contentDOM', { get: () => node.contentDOM });
    if ('multiType' in node) Object.defineProperty(facade, 'multiType', { get: () => node.multiType });
    const current = () => { if (destroyed) throw new Error('Callback after NodeView destruction'); };
    if (node.update) facade.update = (...values) => { current(); count('update'); return node.update!.apply(node, values); };
    if (node.selectNode) facade.selectNode = () => { current(); count('selectNode'); node.selectNode!.call(node); };
    if (node.deselectNode) facade.deselectNode = () => { current(); count('deselectNode'); node.deselectNode!.call(node); };
    if (node.stopEvent) facade.stopEvent = event => { current(); count('stopEvent'); return node.stopEvent!.call(node, event); };
    if (node.ignoreMutation) facade.ignoreMutation = mutation => { current(); count('ignoreMutation'); return node.ignoreMutation!.call(node, mutation); };
    if (node.setSelection) facade.setSelection = (...values) => {
      current(); count('setSelection');
      if (enabled && !intentional && !ownsFocus(node.dom)) { focusAudit.blocked++; return; }
      focusAudit.forwarded++; node.setSelection!.apply(node, values);
    };
    facade.destroy = () => { current(); destroyed = true; focusAudit.destroyed++; node.destroy?.call(node); };
    return facade;
  };
  const control = {
    explicit(allowed: boolean, effect: () => void) {
      if (!enabled) { effect(); return; }
      if (!live || !allowed || !view.dom.isConnected || intentional) { focusAudit.denied++; return; }
      intentional = true; focusAudit.scoped++;
      try { effect(); } finally { intentional = false; }
    },
    dispose() { if (!live) throw new Error('Focus controller disposed twice'); live = false; intentional = false; controllers.delete(view); focusAudit.disposed++; },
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
  control.explicit(allowed, effect);
}
