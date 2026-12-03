/** Bounded configured-runtime probe. Never imported by a release entrypoint. */
import { CrepeFeature } from '@milkdown/crepe';
import { createScratchCrepe } from '../../scratch-editor-webview.js';
import { editorViewCtx } from '@milkdown/kit/core';
import { NodeSelection, TextSelection, Plugin } from '@milkdown/kit/prose/state';
import { undoDepth, redoDepth } from '@milkdown/kit/prose/history';
import { $prose } from '@milkdown/kit/utils';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { scratchMilkdownCodec } from '../../scratch-markdown-milkdown.js';
import { EditorView as CodeView, ViewPlugin } from '@codemirror/view';
import { installFocusCandidate, explicitFocusCandidate, focusAudit } from './scratch-code-focus-candidate.js';

const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
async function until(predicate: () => boolean, ms = 8000): Promise<boolean> {
  const deadline = performance.now() + ms;
  while (!predicate() && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
  return predicate();
}
async function run() {
  const observations: { name: string; ok: boolean; details: unknown }[] = [];
  const check = (name: string, ok: unknown, details: unknown = null) => observations.push({ name, ok: Boolean(ok), details });
  const enabled = (globalThis as typeof globalThis & { __scratchCodeFocusMode?: boolean }).__scratchCodeFocusMode === true;
  const root = document.createElement('main'), field = document.createElement('input'), spacer = document.createElement('div');
  root.className = 'scratch-pane'; field.className = 'focus-sibling';
  field.style.cssText = 'position:fixed;top:0;right:0;z-index:1000;width:120px';
  spacer.style.height = '6000px';
  document.body.append(field, root, spacer);
  const fence = String.fromCharCode(96).repeat(3);
  const source = '# Focus\n\nBefore paragraph.\n\n' + fence + 'javascript\nfunction demo() { return 1; }\n' + fence + '\n\nAfter paragraph.\n';
  let cmCreated = 0, cmDestroyed = 0;
  // Diagnostic only: observe public transaction/update contracts. Never wrap
  // dispatch, filter transactions, focus, edit or schedule another callback.
  const selectionTrace: unknown[] = [];
  let tracePhase = 'setup', traceOverflow = 0;
  const record = (entry: Record<string, unknown>) => {
    if (selectionTrace.length >= 10000) { traceOverflow++; return; }
    const selection = document.getSelection();
    selectionTrace.push({ phase: tracePhase, at: performance.now(), ...entry,
      active: document.activeElement?.className,
      dom: selection ? { anchorOffset: selection.anchorOffset, focusOffset: selection.focusOffset,
        anchorParent: selection.anchorNode?.parentElement?.className,
        focusParent: selection.focusNode?.parentElement?.className } : null,
      stack: new Error('public-selection-observation').stack });
  };
  const innerTrace = CodeView.updateListener.of(update => {
    if (update.selectionSet || update.focusChanged || update.docChanged) record({
      layer: 'codemirror', selection: update.state.selection.toJSON(),
      selectionSet: update.selectionSet, focusChanged: update.focusChanged,
      docChanged: update.docChanged, hasFocus: update.view.hasFocus,
    });
  });
  const lifecycle = ViewPlugin.define(() => { cmCreated++; return { destroy: () => { cmDestroyed++; } }; });
  const crepe = createScratchCrepe({ root, defaultValue: source, featureConfigs: { [CrepeFeature.CodeMirror]: { extensions: [lifecycle, innerTrace] } } });
  crepe.editor.use($prose(() => new Plugin({ state: { init: () => 0,
    apply(transaction, previous, oldState, newState) {
      if (transaction.selectionSet || transaction.docChanged) record({
        layer: 'prosemirror', before: oldState.selection.toJSON(), after: newState.selection.toJSON(),
        selectionSet: transaction.selectionSet, docChanged: transaction.docChanged,
        pointer: transaction.getMeta('pointer'), uiEvent: transaction.getMeta('uiEvent'),
      });
      return previous;
    },
  } })));
  let control: ReturnType<typeof installFocusCandidate> | undefined;
  let sourceUnchanged = false, baselineReproduced = false;
  const snapshots: unknown[] = [];
  try {
    crepe.setReadonly(true); await crepe.create();
    const view = crepe.editor.action(ctx => ctx.get(editorViewCtx)), codec = crepe.editor.action(scratchMilkdownCodec);
    view.dom.tabIndex = 0;
    const original = codec.serialize(view.state.doc), originalDoc = view.state.doc;
    control = installFocusCandidate(view, enabled);
    let codePosition = -1, paragraphPosition = -1;
    view.state.doc.forEach((node, pos) => {
      if (node.type.name === 'code_block') codePosition = pos;
      if (node.type.name === 'paragraph' && paragraphPosition < 0) paragraphPosition = pos;
    });
    if (codePosition < 0 || paragraphPosition < 0) throw Error('Configured source nodes unavailable');
    const cm = () => {
      const element = root.querySelector<HTMLElement>('.cm-editor');
      return element ? CodeView.findFromDOM(element) : undefined;
    };
    const selected = () => !!root.querySelector('.milkdown-code-block.selected');
    const snapshot = (phase: string) => ({
      phase, model: view.state.selection.toJSON(), inner: cm()?.state.selection.toJSON(),
      active: document.activeElement?.className, selected: selected(), audit: structuredClone(focusAudit),
    });
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const setText = (anchor: number, head = anchor) => {
      const selection = TextSelection.create(view.state.doc, anchor, head);
      view.dispatch(view.state.tr.setSelection(selection)); return selection;
    };
    const focusCommand = () => explicitFocusCandidate(view, true, () => view.focus());

    document.body.dataset['focusProbeReady'] = 'true';
    if (!await until(() => !!cm(), 5000)) throw Error('Trusted pointer did not initialize lazy CodeMirror');
    check('actual-exported-class', focusAudit.classVerified > 0);
    const text = setText(codePosition + 2);
    field.focus(); view.updateState(view.state);
    check('background-state-keeps-sibling', document.activeElement === field);
    check('background-state-keeps-model', view.state.selection === text);
    if (enabled) {
      control.explicit(false, () => view.focus());
      check('denied-scope-keeps-sibling', document.activeElement === field);
      const sentinel = Error('scope-cleanup-probe');
      let caught = false, afterThrow = false;
      try { control.explicit(true, () => { throw sentinel; }); } catch (error) { caught = error === sentinel; }
      control.explicit(true, () => { afterThrow = true; });
      check('scope-cleared-after-throw', caught && afterThrow);
    }
    tracePhase = 'explicit-text-return';
    try { focusCommand(); } catch (error) { check('explicit-text-command-error', false, String(error)); }
    await frames();
    snapshots.push(snapshot('explicit-text-return'));
    check('explicit-return-focus', root.contains(document.activeElement));
    check('explicit-return-model', view.state.selection === text);
    const innerCurrent = cm()?.state.selection.main;
    check('explicit-inner-current-candidate', !enabled || innerCurrent?.anchor === 1 && innerCurrent.head === 1, snapshot('inner-current'));

    tracePhase = 'foreground-node';
    const foregroundNode = NodeSelection.create(view.state.doc, codePosition);
    control.explicit(true, () => view.dispatch(view.state.tr.setSelection(foregroundNode)));
    await Promise.resolve();
    check('node-style-while-current', !(view.state.selection instanceof NodeSelection) || selected(), snapshot('node-microtask'));
    await frames();
    snapshots.push(snapshot('foreground-node-after-frames'));
    check('style-matches-actual-model', selected() === (view.state.selection instanceof NodeSelection));
    check('foreground-node-model-candidate', !enabled || view.state.selection === foregroundNode, snapshot('foreground-node'));
    setText(paragraphPosition + 2); await frames();
    check('deselected-style', !selected());
    check('original-deselection-ran', (focusAudit.calls['deselectNode'] ?? 0) > 0);

    field.focus();
    const backgroundNode = NodeSelection.create(view.state.doc, codePosition);
    view.dispatch(view.state.tr.setSelection(backgroundNode)); await frames();
    snapshots.push(snapshot('background-node'));
    baselineReproduced = !enabled && document.activeElement !== field && view.state.selection !== backgroundNode;
    check('background-node-causal-control', enabled
      ? document.activeElement === field && view.state.selection === backgroundNode && selected()
      : baselineReproduced, snapshot('background-node-control'));

    if (enabled) {
      // Independent positive cases continue even after a recorded assertion
      // failure. Structural exceptions still fail the complete run.
      const beforeCommand = view.state.selection;
      try { focusCommand(); } catch (error) { check('node-command-error', false, String(error)); }
      await frames();
      check('node-command-keeps-whole-node', view.state.selection === beforeCommand && selected(), snapshot('node-command'));
      check('node-command-uses-outer-target', document.activeElement === view.dom);

      tracePhase = 'reverse-return';
      field.focus();
      const reverse = setText(codePosition + 5, codePosition + 2);
      try { focusCommand(); } catch (error) { check('reverse-command-error', false, String(error)); }
      await frames();
      const reverseInner = cm()?.state.selection.main;
      check('reverse-selection-current', view.state.selection === reverse && reverseInner?.anchor === 4 && reverseInner.head === 1, snapshot('reverse-return'));

      field.focus(); setText(paragraphPosition + 2);
      const beforeDoc = view.state.doc, beforeSelection = view.state.selection;
      const code = view.state.doc.nodeAt(codePosition)!;
      const beforeUpdates = focusAudit.calls['update'] ?? 0;
      view.setProps({ decorations: state => DecorationSet.create(state.doc,
        [Decoration.node(codePosition, codePosition + code.nodeSize, { class: 'focus-contract-probe' })]) });
      await frames();
      check('real-update-receiver-and-return', (focusAudit.calls['update'] ?? 0) > beforeUpdates);
      check('presentation-update-keeps-source-model-focus', view.state.doc === beforeDoc && view.state.selection === beforeSelection && document.activeElement === field);
      view.setProps({ decorations: () => DecorationSet.empty }); await frames();

      // Genuine pointer and Tab input are delivered by the owned CDP driver.
      // No model-to-inner synchronization is attached to a generic focus event.
      field.focus(); document.body.dataset['handoffStage'] = 'pointer';
      check('trusted-pointer-completed', await until(() => document.body.dataset['pointerDone'] === 'true'));
      await frames();
      const pointerInner = cm()?.state.selection.toJSON(), pointerModel = view.state.selection.toJSON();
      const handoffsAfterPointer = focusAudit.currentHandoffs;
      check('pointer-focus-inside-code', !!cm()?.dom.contains(document.activeElement));
      snapshots.push(snapshot('trusted-pointer'));
      field.focus(); document.body.dataset['handoffStage'] = 'tab';
      check('trusted-tab-completed', await until(() => document.body.dataset['tabDone'] === 'true'));
      await frames();
      check('tab-preserves-user-selection', same(pointerInner, cm()?.state.selection.toJSON()) && same(pointerModel, view.state.selection.toJSON()), snapshot('trusted-tab'));
      check('pointer-tab-no-model-handoff', focusAudit.currentHandoffs === handoffsAfterPointer);

      tracePhase = 'trusted-reverse-keyboard';
      document.body.dataset['handoffStage'] = 'reverse-keyboard';
      check('trusted-reverse-keyboard-completed', await until(() => document.body.dataset['reverseKeyboardDone'] === 'true'));
      await frames();
      const reversedByUser = cm()?.state.selection.main;
      check('trusted-reverse-keyboard-is-directional', reversedByUser?.anchor === 5 && reversedByUser.head === 2, snapshot('trusted-reverse-keyboard'));
      check('trusted-reverse-keyboard-outer-direction', !!reversedByUser &&
        view.state.selection instanceof TextSelection &&
        view.state.selection.anchor === codePosition + 1 + reversedByUser.anchor &&
        view.state.selection.head === codePosition + 1 + reversedByUser.head, snapshot('trusted-reverse-keyboard'));
      check('trusted-reverse-keyboard-no-model-handoff', focusAudit.currentHandoffs === handoffsAfterPointer);

      // Public API contract cases, distinct from trusted keyboard/pointer input.
      // Reverse direction at identical bounds: the old bridge compares sorted bounds and misses this.
      const directionDoc = view.state.doc, historyBefore = { undo: undoDepth(view.state), redo: redoDepth(view.state) };
      for (const [anchor, head] of [[2, 5], [5, 2], [2, 5]] as const) {
        tracePhase = `public-equal-bounds-${anchor}-${head}`;
        const current = cm(); if (!current || !current.hasFocus) throw new Error('Equal-bounds contract requires actual current CM focus');
        current.dispatch({ selection: { anchor, head } }); await frames();
        check(`public-equal-bounds-${anchor}-${head}`, view.state.selection instanceof TextSelection &&
          view.state.selection.anchor === codePosition + 1 + anchor && view.state.selection.head === codePosition + 1 + head &&
          current.state.selection.main.anchor === anchor && current.state.selection.main.head === head, snapshot(tracePhase));
      }
      check('selection-only-source-history-invariant', view.state.doc === directionDoc && codec.serialize(view.state.doc) === original &&
        undoDepth(view.state) === historyBefore.undo && redoDepth(view.state) === historyBefore.redo);
      tracePhase = 'trusted-reverse-pointer';
      document.body.dataset['handoffStage'] = 'reverse-pointer';
      check('trusted-reverse-pointer-completed', await until(() => document.body.dataset['reversePointerDone'] === 'true'));
      await frames();
      const dragged = cm()?.state.selection.main;
      check('trusted-reverse-pointer-is-directional', dragged?.anchor === 5 && dragged.head === 2, snapshot(tracePhase));
      check('trusted-reverse-pointer-outer-direction', view.state.selection instanceof TextSelection &&
        view.state.selection.anchor === codePosition + 6 && view.state.selection.head === codePosition + 3, snapshot(tracePhase));
      check('trusted-reverse-pointer-no-model-handoff', focusAudit.currentHandoffs === handoffsAfterPointer);

      // Selected-state lifetime: keep the existing CM alive while selected,
      // then perform a new visibility exit after deselection to permit the
      // vendor's ordinary offscreen teardown timer.
      field.focus();
      const lazyNode = NodeSelection.create(view.state.doc, codePosition);
      view.dispatch(view.state.tr.setSelection(lazyNode)); await frames();
      window.scrollTo(0, 5000); await new Promise(resolve => setTimeout(resolve, 5300));
      check('selected-offscreen-cm-retained', !!cm() && selected() && view.state.selection === lazyNode && document.activeElement === field);
      setText(paragraphPosition + 2);
      window.scrollTo(0, 0); await frames();
      window.scrollTo(0, 5000);
      check('deselected-offscreen-cm-teardown', await until(() => !cm()));
      field.focus();
      const unmountedNode = NodeSelection.create(view.state.doc, codePosition);
      view.dispatch(view.state.tr.setSelection(unmountedNode)); await frames();
      check('unmounted-node-display-is-focus-neutral', !cm() && selected() && document.activeElement === field && view.state.selection === unmountedNode);
      // Visibility return is a real layout transition, without private
      // initialization calls or forcing selection/CM focus.
      window.scrollTo(0, 0);
      check('selected-placeholder-remount', await until(() => !!cm()));
      check('remount-keeps-field-model', document.activeElement === field && view.state.selection === unmountedNode && selected());
      try { focusCommand(); } catch (error) { check('remounted-node-command-error', false, String(error)); }
      await frames();
      check('remounted-node-command-current', document.activeElement === view.dom && view.state.selection === unmountedNode && selected());
      snapshots.push(snapshot('remounted-node-command'));
      check('original-focus-taking-select-never-called', focusAudit.originalSelects === 0 && focusAudit.stateSelections > 0);
      check('owned-inner-selection-policy-exercised', focusAudit.innerMutations > 0);
      check('foreground-whole-node-retarget-exercised', focusAudit.foregroundRetargets > 0);
    }
    sourceUnchanged = view.state.doc === originalDoc && codec.serialize(view.state.doc) === original;
    check('exact-source-and-document-identity', sourceUnchanged);
    check('public-selection-trace-complete', traceOverflow === 0, { traceOverflow });
  } catch (error) { check('structural-exception', false, String(error)); }
  finally {
    try { await crepe.destroy(); } catch (error) { check('crepe-destroy', false, String(error)); }
    if (control) {
      try { control.dispose(); } catch (error) { check('controller-dispose', false, String(error)); }
      if (enabled) {
        let entered = false; control.explicit(true, () => { entered = true; });
        check('disposed-controller-refuses-scope', !entered);
      }
    }
    check('nodeviews-destroyed-once', focusAudit.created === focusAudit.destroyed);
    check('public-cm-lifecycle-balanced', cmCreated === cmDestroyed, { cmCreated, cmDestroyed });
  }
  return {
    passed: observations.every(x => x.ok), mode: enabled ? 'candidate' : 'baseline', baselineReproduced,
    observations, snapshots, selectionTrace, traceOverflow, sourceUnchanged, sourceBytes: new TextEncoder().encode(source).length,
    audit: structuredClone(focusAudit), cmCreated, cmDestroyed,
    scope: 'Bounded configured-browser public API probe; native Find/Escape, source updates, controls and both-host final qualification remain separate required evidence.',
  };
}
void run().then(result => {
  const output = document.createElement('pre'); output.id = 'scratch-result';
  output.textContent = JSON.stringify(result); document.body.append(output);
}).catch(error => {
  const output = document.createElement('pre'); output.id = 'scratch-error'; output.textContent = String(error); document.body.append(output);
});
