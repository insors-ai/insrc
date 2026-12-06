/** Scratchpad-owned UI glyphs only; user images and code colors are untouched. */
const paths = {
  search: 'M10.5 10.5 14 14M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0',
  lock: 'M5 7.5V5a3 3 0 0 1 6 0v2.5M4.5 7.5h7a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1Z',
  unlock: 'M5 7.5V5a3 3 0 0 1 5.7-1.3M4.5 7.5h7a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1Z',
  plus: 'M8 2.5v11M2.5 8h11', previous: 'm10 3-5 5 5 5', next: 'm6 3 5 5-5 5',
  expanded: 'm3 5 5 5 5-5', collapsed: 'm6 3 5 5-5 5',
  clear: 'm4 4 8 8M12 4l-8 8', retry: 'M12.5 5A5 5 0 1 0 13 10M13 2v4H9',
  link: 'm6 10 4-4M6.5 4.5l1-1a3 3 0 0 1 4 4l-1 1M9.5 11.5l-1 1a3 3 0 0 1-4-4l1-1',
  image: 'M2 2.5h12v11H2ZM2 11l4-4 4 4 2-2 2 2M10 5h.01',
  send: 'm2 2 12 6-12 6 2-6-2-6ZM4 8h10',
  textEditor: 'M3 1.5h7l3 3v10H3ZM10 1.5v3h3M5 7h6M5 10h6M5 12h4',
  recoverMarkdown: 'M2 3h12v10H2ZM4 10V6l2 2 2-2v4M11 6v4m-1-1 1 1 1-1',
  recoverText: 'M3 2h10v12H3ZM5 6h6M8 6v5M6.5 11h3',
} as const;
export type ScratchIcon = keyof typeof paths;

export function scratchIcon(name: ScratchIcon): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 16 16', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', 'data-icon': name })) svg.setAttribute(key, value);
  const path = document.createElementNS(svg.namespaceURI, 'path'); path.setAttribute('d', paths[name]); svg.append(path);
  return svg;
}
export function setScratchIcon(button: HTMLButtonElement, name: ScratchIcon): void {
  button.classList.add('scratch-icon-button'); button.replaceChildren(scratchIcon(name));
}
