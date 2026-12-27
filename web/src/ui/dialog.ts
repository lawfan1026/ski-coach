import { ICON, button, h, svg } from './dom';
/** A window over the page. Closes with Escape, its cross, or a click outside. */
export function dialog(title: string, ...kids: Node[]) {
  const d = h('dialog', { 'aria-label': title }, h('header', null, h('h2', null, title), button(svg(ICON.close), () => d.close(), { class: 'icon plain', 'aria-label': 'Close' })), h('div', null, kids));
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d;
}
