import type { Settings } from '../shapes/types';
import { el } from './dom';
import type { EditorState, Tool, View } from './editor-state';

export interface AdvancedActions {
  /** Settings that change the shapes. */
  reprocess(): void;
  /** Settings that only change how they look. */
  redraw(): void;
  setTool(tool: Tool): void;
  cut(): void;
  moveCrop(dx: number, dy: number): void;
  rotate(): void;
  defaults(): void;
}

export function button(text: string, onClick: () => void): HTMLButtonElement {
  const element = el('button', { text });
  element.type = 'button';
  element.addEventListener('click', onClick);
  return element;
}

export function field(label: string, control: HTMLElement, id: string): HTMLElement {
  control.id = id;
  const labelElement = el('label', { text: label });
  labelElement.htmlFor = id;
  return el('div', { className: 'field' }, labelElement, control);
}

export function group(title: string, ...children: Node[]): HTMLElement {
  return el('fieldset', {}, el('legend', { text: title }), ...children);
}

export function createAdvanced(state: () => EditorState, actions: AdvancedActions) {
  const syncers: ((s: EditorState) => void)[] = [];

  function input(
    type: 'range' | 'number' | 'color',
    id: string,
    label: string,
    limits: [number, number, number] | null,
    read: (s: EditorState) => number | string,
    write: (s: EditorState, value: string) => void,
    done: () => void,
    event = 'change',
  ) {
    const element = el('input');
    element.type = type;
    if (limits) [element.min, element.max, element.step] = limits.map(String) as [string, string, string];
    element.addEventListener(event, () => {
      if (type === 'number' && !(element.valueAsNumber >= limits![0] && element.valueAsNumber <= limits![1])) return;
      write(state(), element.value);
      done();
    });
    syncers.push(s => (element.value = String(read(s))));
    return field(label, element, id);
  }

  const adjust = (key: 'brightness' | 'contrast' | 'saturation', label: string) =>
    input('range', key, label, [-100, 100, 5], s => s.adjust[key], (s, v) => (s.adjust = { ...s.adjust, [key]: Number(v) }), actions.reprocess);
  const setting = (key: keyof Settings, id: string, label: string, limits: [number, number, number]) =>
    input('number', id, label, limits, s => s.settings[key], (s, v) => (s.settings = { ...s.settings, [key]: Number(v) }), actions.reprocess);

  const toolButtons: [Tool, HTMLButtonElement][] = (
    [['merge', 'Merge two'], ['split', 'Split'], ['crop', 'Drag photo']] as const
  ).map(([tool, text]) => [tool, button(text, () => actions.setTool(tool))]);
  const toolButton = (tool: Tool) => toolButtons.find(([t]) => t === tool)![1];
  const cut = button('Cut', actions.cut);

  const view = el('select');
  for (const [value, text] of [['flat', 'Flat colors'], ['outline', 'Outlines'], ['original', 'Original photo']]) {
    const option = el('option', { text: text! });
    option.value = value!;
    view.append(option);
  }
  view.addEventListener('change', () => {
    state().view = view.value as View;
    actions.redraw();
  });
  const numbers = el('input');
  numbers.type = 'checkbox';
  numbers.addEventListener('change', () => {
    state().numbers = numbers.checked;
    actions.redraw();
  });
  syncers.push(s => {
    view.value = s.view;
    numbers.checked = s.numbers;
    for (const [tool, element] of toolButtons) element.setAttribute('aria-pressed', String(s.tool === tool));
    cut.hidden = s.tool !== 'split';
  });

  const times = el('p', { className: 'note' });
  const element = el(
    'details',
    {},
    el('summary', { text: 'Advanced' }),
    group(
      'Photo',
      el(
        'div',
        { className: 'buttons' },
        button('Left', () => actions.moveCrop(-0.1, 0)),
        button('Right', () => actions.moveCrop(0.1, 0)),
        button('Up', () => actions.moveCrop(0, -0.1)),
        button('Down', () => actions.moveCrop(0, 0.1)),
        toolButton('crop'),
        button('Rotate', actions.rotate),
      ),
      adjust('brightness', 'Brightness'),
      adjust('contrast', 'Contrast'),
      adjust('saturation', 'Saturation'),
    ),
    group(
      'Shapes',
      setting('minAreaMm2', 'min-area', 'Smallest shape (mm²)', [10, 1000, 5]),
      setting('minWidthMm', 'min-width', 'Narrowest part (mm)', [1, 20, 0.5]),
      setting('maxObjects', 'max-objects', 'Objects', [1, 40, 1]),
      setting('maxMixes', 'max-mixes', 'Paint mixes', [1, 30, 1]),
    ),
    group(
      'Lines',
      input('range', 'line-width', 'Thickness', [0.2, 2, 0.1], s => s.lineWidthMm, (s, v) => (s.lineWidthMm = Number(v)), actions.redraw, 'input'),
      input('color', 'line-color', 'Color', null, s => s.lineColor, (s, v) => (s.lineColor = v), actions.redraw, 'input'),
      input('range', 'smoothness', 'Smoothness', [0.5, 1.5, 0.1], s => s.smoothness, (s, v) => (s.smoothness = Number(v)), actions.reprocess),
    ),
    group('Edit', el('div', { className: 'buttons' }, toolButton('merge'), toolButton('split'), cut)),
    group(
      'View',
      field('Show', view, 'view'),
      input('range', 'overlay', 'Photo on top', [0, 100, 5], s => s.overlay * 100, (s, v) => (s.overlay = Number(v) / 100), actions.redraw, 'input'),
      field('Numbers', numbers, 'numbers'),
    ),
    button('Default settings', actions.defaults),
    times,
  );

  return {
    element,
    sync: () => syncers.forEach(sync => sync(state())),
    showTimes(preview?: number, full?: number) {
      const seconds = (ms?: number) => (ms === undefined ? '…' : `${(ms / 1000).toFixed(1)} s`);
      times.textContent = preview === undefined && full === undefined ? '' : `Preview ${seconds(preview)}, full ${seconds(full)}`;
    },
  };
}
