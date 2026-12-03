/** Per-pane mode propagation through public PM/CM plugins; no source or selection authority. */
import { CrepeFeature } from '@milkdown/crepe';
import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state';
import { ViewPlugin, type EditorView as CodeView } from '@codemirror/view';
import { Plugin } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';

export function createScratchCodeMode() {
  let outer: EditorView | undefined, lastEditable: boolean | undefined, stopped = false, scheduled = false, generation = 0;
  const mounted = new Set<CodeView>(), mode = new Compartment();
  // Evaluated for each new CM state, including lazy mounts after an earlier mode change.
  const initial = Prec.highest(EditorState.readOnly.compute([], () => stopped || !outer?.editable));
  const extension: Extension = [mode.of(initial), ViewPlugin.define(view => {
    mounted.add(view);
    return { destroy() { mounted.delete(view); } };
  })];
  const sync = (view: EditorView) => {
    outer = view;
    if (stopped || lastEditable === view.editable) return;
    lastEditable = view.editable;
    if (scheduled) return;
    scheduled = true;
    const token = generation;
    // A host refusal can change mode inside a CM->PM update. Public CM dispatch cannot reenter
    // that update. Coalesce until its microtask boundary, before the next browser input task.
    queueMicrotask(() => {
      if (token !== generation) return;
      scheduled = false;
      if (stopped || !outer) return;
      // No per-keystroke scan: only actual mode transitions visit mounted code views.
      for (const code of mounted) if (code.state.facet(EditorState.readOnly) !== !outer.editable) {
        code.dispatch({ effects: mode.reconfigure(Prec.highest(EditorState.readOnly.of(!outer.editable))) });
      }
    });
  };
  const plugin = $prose(() => new Plugin({ view(view) {
    stopped = false; lastEditable = undefined; sync(view);
    return { update: sync, destroy() { stopped = true; generation++; scheduled = false; outer = undefined; mounted.clear(); } };
  } }));
  return { extension, plugin };
}

/** Preserve every caller-supplied feature option and extension, including Find and theme rebuilds. */
export function configureScratchCodeMode(config: import('@milkdown/crepe').CrepeConfig) {
  const mode = createScratchCodeMode(), code = config.featureConfigs?.[CrepeFeature.CodeMirror];
  return { plugin: mode.plugin, config: { ...config, featureConfigs: { ...config.featureConfigs,
    [CrepeFeature.CodeMirror]: { ...code, extensions: [...(code?.extensions ?? []), mode.extension] } } } };
}
