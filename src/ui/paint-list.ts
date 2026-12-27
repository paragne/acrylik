import { mix } from '../mixing/mixer';
import type { Paint } from '../mixing/paints';
import { el } from './dom';
import { isStrong } from './recipe-text';

const WHITE = 1;

/** Decorative: the paint's name carries the meaning. */
function swatch(kind: 'tube' | 'tint', color: string): HTMLElement {
  const element = el('span', { className: `swatch paint-${kind}` });
  element.dataset.swatch = kind;
  element.style.backgroundColor = color;
  element.setAttribute('aria-hidden', 'true');
  return element;
}

function createRow(paint: Paint): HTMLLIElement {
  const label = el('span', { className: 'paint-label' }, el('span', { text: paint.name }));
  if (isStrong(paint.id)) {
    label.append(el('span', { className: 'note', text: 'Strong: add a little at a time' }));
  }
  const row = el(
    'li',
    { className: 'paint-row' },
    el('span', { className: 'paint-number', text: String(paint.id) }),
    label,
    swatch('tube', paint.swatch),
  );
  if (paint.id !== WHITE) {
    const tint = mix([{ paint: WHITE, parts: 10 }, { paint: paint.id, parts: 1 }]);
    row.append(swatch('tint', tint.toString()));
  }
  return row;
}

export function createPaintList(paints: readonly Paint[]): HTMLElement {
  const header = el(
    'div',
    { className: 'paint-row paint-header' },
    el('span', { className: 'paint-tube', text: 'Tube' }),
    el('span', { className: 'paint-tint', text: 'With white' }),
  );
  header.setAttribute('aria-hidden', 'true');
  return el(
    'div',
    {},
    el('p', {
      text: 'Dark paints look alike in the tube. The second color is 1 part paint in 10 parts white.',
    }),
    header,
    el('ol', { className: 'paint-list' }, ...paints.map(createRow)),
  );
}
