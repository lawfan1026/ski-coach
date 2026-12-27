// Small helpers for building the page.
type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown> & { on?: Record<string, (e: any) => void>; style?: string; class?: string };
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') for (const [n, f] of Object.entries(v as Record<string, EventListener>)) e.addEventListener(n, f);
    else if (k === 'class') e.className = String(v); else if (k in e && k !== 'list' && k !== 'form' && k !== 'style') (e as any)[k] = v; else e.setAttribute(k, v === true ? '' : String(v));
  }
  add(e, kids); return e;
}
function add(e: Element, kids: Child[]) { for (const k of kids) { if (k === null || k === undefined || k === false) continue; if (Array.isArray(k)) add(e, k); else e.append(typeof k === 'number' ? String(k) : k); } }
export const fill = (e: Element, ...kids: Child[]) => { e.replaceChildren(); add(e, kids); };

const NS = 'http://www.w3.org/2000/svg';
export function svg(paths: string, size = 20, box = 24) { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', `0 0 ${box} ${box}`); s.setAttribute('width', String(size)); s.setAttribute('height', String(size)); s.setAttribute('aria-hidden', 'true'); s.innerHTML = paths; return s; }
const line = (d: string) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
export const ICON = {
  play: '<path d="M7 4.5v15l13-7.5z" fill="currentColor"/>', pause: '<path d="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z" fill="currentColor"/>', gear: line('M4 7h9M17 7h3M4 17h3M11 17h9') + '<circle cx="15" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="17" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  big: line('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'), back: line('M14 6l-6 6 6 6'), next: line('M10 6l6 6-6 6'), close: line('M6 6l12 12M18 6L6 18'), search: '<circle cx="11" cy="11" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/>' + line('M15.5 15.5L20 20'), help: line('M9.2 9.2a2.9 2.9 0 1 1 4.2 2.6c-1 .5-1.4 1-1.4 2.2M12 17.6v.01'), more: line('M12 5v14M5 12h14'), wide: line('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
};
/** Trail signs, as on any run map. */
export function sign(level: string) {
  const dark = 'var(--sign)', d = 'M12 2.5L21.5 12 12 21.5 2.5 12z';
  const shapes: Record<string, string> = { green: '<circle cx="12" cy="12" r="9" fill="#1f9d4d"/>', blue: '<rect x="3.5" y="3.5" width="17" height="17" fill="#1c6fd0"/>', black: `<path d="${d}" fill="${dark}"/>`, double: `<g transform="translate(-4.2 3.2) scale(.73)"><path d="${d}" fill="${dark}"/></g><g transform="translate(10.8 3.2) scale(.73)"><path d="${d}" fill="${dark}"/></g>`, park: '<rect x="1.5" y="6" width="21" height="12" rx="6" fill="#ee7a1a"/>', own: '<path d="M2 19L9 7l4 6 3-4 6 10z" fill="currentColor"/>' };
  const s = svg(shapes[level] ?? shapes.own, 18); s.classList.add('sign'); return s;
}
export const button = (label: Child, click: () => void, props: Props = {}) => h('button', { type: 'button', ...props, on: { click, ...(props.on ?? {}) } }, label);
export function slider(o: { id: string; name: string; min: number; max: number; step: number; value: number; show: (v: number) => string; input?: (v: number) => void; change?: (v: number) => void; hint?: string }) {
  const out = h('output', { htmlFor: o.id }, o.show(o.value)), track = () => r.style.setProperty('--at', `${((+r.value - o.min) / (o.max - o.min)) * 100}%`);
  const r = h('input', { type: 'range', id: o.id, min: String(o.min), max: String(o.max), step: String(o.step), value: String(o.value), on: { input: () => { out.textContent = o.show(+r.value); track(); o.input?.(+r.value); }, change: () => o.change?.(+r.value) } });
  track(); const row = h('div', { class: 'slide' }, h('label', { htmlFor: o.id }, o.name), out, r, o.hint ? h('small', null, o.hint) : null);
  return Object.assign(row, { set: (v: number) => { r.value = String(v); out.textContent = o.show(v); track(); } });
}
export function choice<K extends string>(name: string, items: [K, string][], value: K, change: (v: K) => void, cls = '') {
  const b = items.map(([k, label]) => button(label, () => { pick(k); change(k); }, { 'aria-pressed': String(k === value), 'data-k': k })), pick = (k: K) => b.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.k === k)));
  return Object.assign(h('div', { class: `choice ${cls}`, role: 'group', 'aria-label': name }, b), { set: pick });
}
export function select(id: string, label: string, items: [string, string][] | [string, [string, string][]][], value: string, change: (v: string) => void) {
  const opt = ([v, t]: [string, string]) => h('option', { value: v, selected: v === value }, t), s = h('select', { id, on: { change: () => change(s.value) } }, items.map((i) => (Array.isArray(i[1]) ? h('optgroup', { label: i[0] }, (i[1] as [string, string][]).map(opt)) : opt(i as [string, string]))));
  return h('div', { class: 'pick' }, h('label', { htmlFor: id }, label), s);
}
