// What to do when the slower of two graphics chips draws the picture.
import { saveSettings, settings } from '../store';
import { ICON, button, h, svg } from './dom';
import { dialog } from './dialog';

export const switchSteps = () => h('div', { class: 'switch' },
  h('p', null, 'Many Windows laptops have two graphics chips, and Windows gives apps the slower one. To use the fast one:'),
  h('ol', { class: 'num' }, [
    'Open Windows Settings, then System, Display, Graphics.',
    'Find the app you open this page in, such as Chrome, Edge or Claude. If it is missing, choose Add an app. Claude may be listed under Microsoft Store apps.',
    'Click it, then Options if you see that button, and pick High performance.',
    'Close the app completely, open it again and come back here.',
  ].map((t) => h('li', null, t))),
  h('p', { class: 'note' }, 'You can check it worked in these settings, next to "Drawn by". It should name your fast card.'));
/** A short note over the picture, shown until it is closed once. */
export function slowCard(gpu: string) {
  const gone = () => { settings.told = true; saveSettings(); note.remove(); };
  const note = h('div', { class: 'slowcard', role: 'status' }, h('span', null, `Your slower graphics chip${/intel/i.test(gpu) ? ' (Intel)' : ''} is drawing this.`), button('Use the fast one', () => dialog('A sharper, smoother picture', h('section', { class: 'pad' }, switchSteps()))), button(svg(ICON.close), gone, { class: 'icon plain', 'aria-label': 'Close this note' }));
  return note;
}
