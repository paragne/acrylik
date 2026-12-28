// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, PRESETS, type Path, type Pixels, type Project, type Shape } from '../shapes/types';
import { createEditor } from './editor';
import type { ShapesClient, ShapesHandlers, ShapesResult } from './shapes-client';

const square = (x: number): Path => ({ rings: [Float32Array.from([x, 0, x + 100, 0, x + 100, 300, x, 300])] });
const shape = (id: number, object: number, x: number): Shape => ({
  id, object, kind: 'base', visible: square(x), painted: square(x), target: [0.5, 0, 0], mix: 1, label: { x: x + 50, y: 150 },
});
const project = (extra: Partial<Project> = {}): Project => ({
  schemaVersion: 1,
  canvas: { widthMm: 279.4, heightMm: 355.6 },
  image: { blobKey: 'photo-1', crop: [0, 0, 1, 1], rotation: 0 },
  settings: DEFAULT_SETTINGS,
  objects: [
    { id: 1, name: 'Background 1', depth: 'background', order: 0, baseShape: 11, toneShapes: [] },
    { id: 2, name: 'Foreground 1', depth: 'foreground', order: 1, baseShape: 12, toneShapes: [] },
  ],
  shapes: [shape(11, 1, 0), shape(12, 2, 100)],
  mixes: [{ id: 1, parts: [{ paint: 1, parts: 4 }, { paint: 10, parts: 1 }], predicted: [0.7, 0, -0.1], distance: 0.01, outOfRange: false, millilitres: 3.2 }],
  steps: [],
  edits: [],
  ...extra,
});
const result = (extra: Partial<ShapesResult> = {}): ShapesResult => ({
  type: 'result', id: 1, stage: 'full', ms: 3200, canUndo: false, canRedo: false, skipped: [], project: project(),
  underlay: { width: 1, height: 1, data: new Uint8ClampedArray(4) }, generated: true, ...extra,
});

let handlers: ShapesHandlers;
const mockClient = () => ({
  generate: vi.fn<ShapesClient['generate']>(),
  edit: vi.fn<ShapesClient['edit']>(),
  undo: vi.fn<ShapesClient['undo']>(),
  redo: vi.fn<ShapesClient['redo']>(),
  reset: vi.fn<ShapesClient['reset']>(),
});
let client: ReturnType<typeof mockClient>;
let root: HTMLElement;
let load: (file: File) => Promise<Pixels>;
const tick = () => new Promise(resolve => setTimeout(resolve));

const button = (name: string) => [...root.querySelectorAll('button')].find(b => b.textContent === name)!;
const svg = () => root.querySelector<SVGSVGElement>('svg.preview-svg')!;
const paths = () => root.querySelectorAll('path[data-shape]');
function pointer(type: string, x: number, y: number) {
  svg().dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true }));
}
const tap = (x: number, y: number) => {
  pointer('pointerdown', x, y);
  pointer('pointerup', x, y);
};
function change(selector: string, value: string, event = 'change') {
  const input = root.querySelector<HTMLInputElement>(selector)!;
  input.value = value;
  input.dispatchEvent(new Event(event, { bubbles: true }));
}
async function choose() {
  const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.jpg')], configurable: true });
  input.dispatchEvent(new Event('change'));
  await tick();
}
async function show(extra: Partial<ShapesResult> = {}) {
  handlers.result(result(extra));
  await tick();
  // One screen pixel per millimetre.
  svg().getBoundingClientRect = () => ({ left: 0, top: 0, width: 279.4, height: 355.6 }) as DOMRect;
}

beforeEach(async () => {
  client = mockClient();
  load = async () => ({ width: 400, height: 200, data: new Uint8ClampedArray(400 * 200 * 4) });
  root = createEditor({
    connect: h => ((handlers = h), client),
    loadPhoto: file => load(file),
    toUrl: async () => 'blob:underlay',
  });
  document.body.replaceChildren(root);
  await choose();
});

describe('editor', () => {
  it('processes a chosen photo with the default settings', () => {
    const [input] = client.generate.mock.calls[0]!;
    expect(input.settings).toEqual(DEFAULT_SETTINGS);
    expect(input.canvas).toEqual({ widthMm: 279.4, heightMm: 355.6 });
    expect(input.image.crop[3]).toBe(1);
  });
  it('draws the shapes and lists the mixes', async () => {
    await show();
    expect(paths()).toHaveLength(2);
    const rows = root.querySelectorAll('.mix-key li');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.textContent).toContain('4 Titanium white : 1 Ultramarine blue');
    expect(rows[0]!.textContent).toContain('4 ml');
    expect(root.querySelector('[style]')).toBeNull();
  });
  it('selects the tapped object and changes its depth', async () => {
    await show();
    tap(150, 40);
    expect(root.querySelector<HTMLSelectElement>('#object')!.value).toBe('2');
    button('Middle').click();
    expect(client.edit).toHaveBeenCalledWith({ op: 'setDepth', at: [150, 150], depth: 'middle' });
  });
  it('maps taps correctly when the preview is letterboxed', async () => {
    await show();
    // 100 pixels of blank margin on each side.
    svg().getBoundingClientRect = () => ({ left: 0, top: 0, width: 479.4, height: 355.6 }) as DOMRect;
    // 80 mm into the drawing, which stretching to the whole element would read as 105 mm.
    tap(180, 40);
    expect(root.querySelector<HTMLSelectElement>('#object')!.value).toBe('1');
  });
  it('paints a detail stroke', async () => {
    await show();
    button('More detail').click();
    pointer('pointerdown', 10, 10);
    pointer('pointermove', 40, 10);
    pointer('pointerup', 40, 10);
    expect(client.edit).toHaveBeenCalledWith({ op: 'detail', path: [[10, 10], [40, 10]], radiusMm: 10, amount: 1 });
  });
  it('offers undo and redo only when possible', async () => {
    await show();
    expect(button('Undo').disabled).toBe(true);
    await show({ canUndo: true });
    button('Undo').click();
    expect(client.undo).toHaveBeenCalled();
    expect(button('Redo').disabled).toBe(true);
  });
  it('suggests a simpler preset for many shapes', async () => {
    await show({ project: project({ shapes: Array.from({ length: 91 }, (_, i) => shape(20 + i, 1, 0)) }) });
    expect(root.textContent).toContain('Many shapes. Try Simple.');
    button('Use Simple').click();
    expect(client.generate.mock.lastCall![0].settings).toEqual(PRESETS.simple);
  });
  it('keeps the last preview when something fails', async () => {
    await show();
    handlers.error('Broken.');
    expect(root.textContent).toContain('Broken.');
    expect(paths()).toHaveLength(2);
  });
  it('keeps edits when the canvas size changes, moved to match', async () => {
    await show({ project: project({ edits: [{ op: 'setDepth', at: [10, 10], depth: 'middle' }] }) });
    change('#canvas-width', '22');
    const [input] = client.generate.mock.calls.at(-1)!;
    expect(input.canvas.widthMm).toBeCloseTo(558.8);
    expect(input.edits[0]).toMatchObject({ at: [20, 10] });
  });
  it('refuses a canvas it cannot work with', async () => {
    change('#canvas-width', '1');
    expect(root.textContent).toContain('Each side must be between');
    expect(client.generate).toHaveBeenCalledTimes(1);
  });
});

describe('advanced controls', () => {
  it('reprocesses when the photo or shape settings change', () => {
    change('#brightness', '20');
    expect(client.generate.mock.lastCall![0].adjust.brightness).toBe(20);
    change('#max-objects', '6');
    expect(client.generate.mock.lastCall![0].settings.maxObjects).toBe(6);
    change('#smoothness', '1.3');
    expect(client.generate.mock.lastCall![0].smoothness).toBe(1.3);
    button('Rotate').click();
    expect(client.generate.mock.lastCall![0].image.rotation).toBe(90);
    button('Left').click();
    expect(client.generate).toHaveBeenCalledTimes(6);
  });
  it('restyles the preview without reprocessing', async () => {
    await show();
    change('#view', 'outline');
    expect(paths()[0]!.getAttribute('fill')).toBe('#ffffff');
    change('#line-color', '#ff0000', 'input');
    expect(paths()[0]!.getAttribute('stroke')).toBe('#ff0000');
    change('#overlay', '50', 'input');
    expect(root.querySelector('image')!.getAttribute('opacity')).toBe('0.5');
    root.querySelector<HTMLInputElement>('#numbers')!.click();
    expect(root.querySelectorAll('svg text')).toHaveLength(0);
    expect(client.generate).toHaveBeenCalledTimes(1);
  });
  it('merges the two objects tapped', async () => {
    await show();
    button('Merge two').click();
    tap(50, 50);
    tap(150, 50);
    expect(client.edit).toHaveBeenCalledWith({ op: 'mergeObjects', a: [50, 50], b: [150, 50] });
  });
  it('splits along tapped points', async () => {
    await show();
    button('Split').click();
    tap(0, 100);
    tap(200, 100);
    button('Cut').click();
    expect(client.edit).toHaveBeenCalledWith({ op: 'splitObject', line: [[0, 100], [200, 100]] });
  });
  it('shows how long processing took', async () => {
    await show({ stage: 'preview', ms: 800 });
    await show({ ms: 3200 });
    expect(root.textContent).toContain('Preview 0.8 s, full 3.2 s');
  });
});

describe('found in review', () => {
  it('does not let a slower, older photo replace a newer one', async () => {
    const finish: ((p: Pixels) => void)[] = [];
    load = () => new Promise(resolve => finish.push(resolve));
    await choose();
    await choose();
    const sized = (width: number) => ({ width, height: width, data: new Uint8ClampedArray(4) });
    finish[1]!(sized(20));
    await tick();
    finish[0]!(sized(10));
    await tick();
    expect(client.generate.mock.lastCall![0].photo.width).toBe(20);
  });
  it('warns when a shared mix is far off for some area', async () => {
    const [mix] = project().mixes;
    await show({ project: project({ mixes: [{ ...mix!, distance: 0.09 }] }) });
    expect(root.querySelector('.mix-key')!.textContent).toContain('Some areas sharing this mix will look different.');
    expect(root.querySelector('.mix-key')!.textContent).not.toContain("can't reach");
  });
  it('says it is working while an edit is processed', async () => {
    await show({ canUndo: true });
    button('Undo').click();
    expect(root.querySelector('.status')!.textContent).toBe('Updating shapes…');
    await show({ generated: false });
    expect(root.querySelector('.status')!.textContent).toBe('');
  });
  it('asks for a second tap before reset', async () => {
    await show();
    expect(button('Reset').disabled).toBe(true);
    await show({ canUndo: true });
    button('Reset').click();
    expect(client.reset).not.toHaveBeenCalled();
    button('Tap again to reset').click();
    expect(client.reset).toHaveBeenCalledTimes(1);
  });
  it('keeps the generation time when an edit reply arrives', async () => {
    await show({ stage: 'preview', ms: 800 });
    await show({ ms: 3200 });
    await show({ ms: 100, generated: false });
    expect(root.textContent).toContain('Preview 0.8 s, full 3.2 s');
  });
});
