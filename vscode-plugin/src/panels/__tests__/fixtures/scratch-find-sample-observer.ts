/** Self-contained function copied into test-owned assets, never a release entry. */
export function createFindSampleObserver(pane: HTMLElement, performanceState: any) {
  let paint: any, post: any, owner: any;
  const pending = (): any => performanceState.pending;
  const focus = (): any => ({ visibility: document.visibilityState, focus: document.hasFocus() });
  const transition = (): void => {
    const row = pending(); if (!row?.started) return;
    const value = focus(), previous = row.transitions.at(-1);
    if (previous?.visibility === value.visibility && previous.focus === value.focus) return;
    if (row.transitions.length >= 32) { row.observationError = 'Focus transition overflow'; return; }
    row.transitions.push({ at: performance.now(), ...value });
  };
  for (const name of ['focus', 'blur', 'visibilitychange']) window.addEventListener(name, transition, true);
  const signature = (event: any): string => JSON.stringify([event.session, event.revision, event.workerEpoch, event.docGeneration, event.queryGeneration, event.requestId]);
  const rangeAt = (element: Element, from: number, to: number): Range | undefined => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), range = document.createRange();
    let position = 0, begin = false, node: Node | null;
    while ((node = walker.nextNode())) {
      const end = position + (node.textContent?.length ?? 0);
      if (!begin && from >= position && from < end) { range.setStart(node, from - position); begin = true; }
      if (begin && to <= end) { range.setEnd(node, to - position); return range; }
      position = end;
    }
    return undefined;
  };
  return {
    observe(event: any): void {
      const row = pending(); if (!row?.started) return;
      if (owner !== row) { owner = row; paint = post = undefined; }
      transition();
      const key = event.phase + signature(event), existing = row.phases.find((entry: any) => entry.key === key);
      if (existing) { existing.count++; existing.last = event.at; }
      else if (row.phases.length >= 64) row.observationError = 'Phase record overflow';
      else row.phases.push({ key, count: 1, first: event.at, last: event.at, ...event });
      if (event.phase === 'worker-post') post = event;
      if (event.phase === 'paint') paint = event;
    },
    frame(at: number): void {
      const row = pending(); if (!row?.started) return;
      transition();
      const cadence = row.frames;
      if (cadence.last !== undefined) { const gap = at - cadence.last; cadence.min = Math.min(cadence.min ?? gap, gap); cadence.max = Math.max(cadence.max ?? gap, gap); }
      cadence.last = at; cadence.count++;
    },
    exact(): boolean {
      const row = pending(); if (!row || row.observationError || !post || !paint || owner !== row ||
        signature(post) !== signature(paint) || paint.index !== (row.total ? row.index - 1 : -1) ||
        !row.transitions.length || row.transitions.some((entry: any) => entry.visibility !== 'visible' || !entry.focus)) return false;
      const chain = row.phases;
      if (!['worker-reply', 'presentation'].every(phase => chain.some((event: any) => event.phase === phase && signature(event) === signature(post)))) return false;
      if (row.kind === 'query' && !['scheduled', 'debounce-fired', 'projection-start', 'projection-end'].every(phase => chain.some((event: any) =>
        event.phase === phase && event.session === post.session && event.revision === post.revision &&
        event.docGeneration === post.docGeneration && event.queryGeneration === post.queryGeneration &&
        (phase === 'scheduled' || phase === 'debounce-fired' || event.workerEpoch === post.workerEpoch)))) return false;
      const expected = row.expected;
      if (!expected) {
        if (row.total !== 0 || paint.current || pane.querySelector('.scratch-find-current')) return false;
        row.paintIdentity = { session: paint.session, revision: paint.revision, workerEpoch: paint.workerEpoch,
          docGeneration: paint.docGeneration, queryGeneration: paint.queryGeneration, requestId: paint.requestId, index: paint.index, current: null };
        return true;
      }
      if (!paint.current || paint.target?.kind !== expected.kind) return false;
      let element: Element | undefined, from = expected.offset;
      if (expected.kind === 'text') element = pane.querySelectorAll(expected.selector)[expected.owner];
      else if (expected.kind === 'caption') element = pane.querySelectorAll('.scratch-owned-image figcaption, .scratch-owned-image > span')[expected.owner];
      else {
        element = pane.querySelectorAll('.cm-content .cm-line')[expected.line]; from = expected.column;
      }
      if (!element || expected.kind !== 'text' && paint.target.from !== expected.offset) return false;
      const range = rangeAt(element, from, from + expected.length);
      if (!range || range.toString() !== expected.match) return false;
      const portNode=pane.querySelector<HTMLElement>('.scratch-content'),box=portNode?.getBoundingClientRect();
      const sx=portNode&&box?box.width/(portNode.offsetWidth||1):1,sy=portNode&&box?box.height/(portNode.offsetHeight||1):1;
      const port=portNode&&box?new DOMRect(box.left+portNode.clientLeft*sx,box.top+portNode.clientTop*sy,portNode.clientWidth*sx,portNode.clientHeight*sy):undefined;
      const controls = [...pane.querySelectorAll<HTMLElement>(':scope>nav,:scope>.scratch-find-bar')].filter(control => !control.hidden);
      const top = port?.top ?? Math.max(0, ...controls.map(control => control.getBoundingClientRect().bottom));
      const bottom = port?.bottom ?? innerHeight;
      const rawRects = [...range.getClientRects()];
      if (!rawRects.some(rect => rect.width>0&&rect.height>0&&rect.top>=top&&rect.bottom<=bottom&&rect.right>(port?.left??0)&&rect.left<(port?.right??innerWidth))) return false;
      // Long occurrences can span beyond the inner port. Compare their exact
      // visible intersections with paint; the footer must not count as paint.
      const rects = rawRects.map(rect => {
        const left=Math.max(rect.left,port?.left??0),right=Math.min(rect.right,port?.right??innerWidth);
        const y=Math.max(rect.top,top),end=Math.min(rect.bottom,bottom);
        return new DOMRect(left,y,Math.max(0,right-left),Math.max(0,end-y));
      }).filter(rect=>rect.width>0&&rect.height>0);
      const markers = [...pane.querySelectorAll(expected.kind === 'code' ? '.cm-content .scratch-find-current' : expected.kind === 'caption' ? '.scratch-find-caption.scratch-find-current' : '.scratch-find-prose.scratch-find-current')];
      const actual = markers.flatMap(marker => [...marker.getClientRects()]).filter(rect => rect.width > 0 && rect.height > 0);
      // PM may expose both an inline wrapper box and its text box for the
      // same occurrence (one pixel of line metrics differs). Require mutual
      // geometry coverage; duplicate boxes cannot make a different match pass.
      const same = (rect: DOMRect, marker: DOMRect): boolean => ['left', 'top', 'right', 'bottom']
        .every(key => Math.abs((rect[key as keyof DOMRect] as number) - (marker[key as keyof DOMRect] as number)) <= 1);
      if (!rects.every(rect => actual.some(marker => same(rect, marker))) || !actual.every(marker => rects.some(rect => same(rect, marker)))) return false;
      row.paintIdentity = { session: paint.session, revision: paint.revision, workerEpoch: paint.workerEpoch,
        docGeneration: paint.docGeneration, queryGeneration: paint.queryGeneration, requestId: paint.requestId,
        index: paint.index, current: paint.current, target: paint.target };
      return true;
    },
    dispose(): void { for (const name of ['focus', 'blur', 'visibilitychange']) window.removeEventListener(name, transition, true); },
  };
}
