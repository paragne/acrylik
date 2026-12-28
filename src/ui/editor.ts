import { oklabToHex } from '../shapes/color';
import { fillCrop, type Rotation } from '../shapes/image';
import { PRESETS, type Depth, type Edit, type Mix, type Pixels, type Point, type Preset, type Project } from '../shapes/types';
import { button, createAdvanced, field, group } from './advanced';
import { el } from './dom';
import { canvasError, createState, fromMm, rescaleEdits, toMm, type Tool, type Units } from './editor-state';
import { createPreview, objectAt, svgEl } from './preview';
import { formatRecipe, strongNote } from './recipe-text';
import type { ShapesClient, ShapesHandlers, ShapesResult } from './shapes-client';

export interface EditorDependencies {
  connect(handlers: ShapesHandlers): ShapesClient;
  loadPhoto(file: File): Promise<Pixels>;
  /** An image address for the pixels. */
  toUrl(pixels: Pixels): Promise<string>;
}

const PRESET_NAMES: [Preset, string][] = [['simple', 'Simple'], ['medium', 'Medium'], ['detailed', 'Detailed']];
const DEPTH_NAMES: [Depth, string][] = [['background', 'Background'], ['middle', 'Middle'], ['foreground', 'Foreground']];

function mixRow(mix: Mix): HTMLLIElement {
  // An SVG swatch needs no style attribute.
  const swatch = svgEl('svg', { class: 'mix-swatch swatch', viewBox: '0 0 1 1', 'aria-hidden': 'true' });
  swatch.append(svgEl('rect', { width: 1, height: 1, fill: oklabToHex(mix.predicted) }));
  const text = el(
    'div',
    {},
    el('span', { className: 'recipe-parts', text: formatRecipe(mix.parts) }),
    el('span', { className: 'note', text: `About ${Math.ceil(mix.millilitres)} ml` }),
  );
  if (mix.outOfRange) text.append(el('span', { className: 'note', text: "These paints can't reach this color. This is the nearest mix." }));
  else if (mix.distance > 0.06) {
    text.append(el('span', { className: 'note', text: 'Some areas sharing this mix will look different. Allow more paint mixes in Advanced.' }));
  }
  const strong = strongNote(mix.parts);
  if (strong) text.append(el('span', { className: 'note', text: strong }));
  const row = el('li', {}, el('span', { className: 'mix-number', text: String(mix.id) }), text);
  row.insertBefore(swatch, text);
  return row;
}

export function createEditor({ connect, loadPhoto, toUrl }: EditorDependencies): HTMLElement {
  const state = createState();
  let photo: Pixels | undefined;
  let photoNumber = 0;
  let project: Project | undefined;
  let underlay = '';
  let edits: Edit[] = [];
  let editCanvas = state.canvas;
  let selected: number | undefined;
  let draft: Point[] = [];
  let times: { preview?: number; full?: number } = {};
  let shown = 0;
  let chosenPhoto = 0;
  let resetArmed = false;

  const status = el('p', { className: 'status' });
  status.setAttribute('role', 'status');
  const problem = el('p', { className: 'error' });
  problem.setAttribute('role', 'alert');

  const client = connect({
    progress: phase => (status.textContent = phase),
    error(message) {
      status.textContent = '';
      problem.textContent = message;
    },
    result: result => void receive(result),
  });

  async function receive(result: ShapesResult) {
    const turn = ++shown;
    const url = await toUrl(result.underlay);
    // A newer result may have arrived while the image was being made.
    if (turn !== shown) return URL.revokeObjectURL(url);
    URL.revokeObjectURL(underlay);
    underlay = url;
    project = result.project;
    // Only processing the photo counts as its time, not later edits.
    if (result.generated) times = result.stage === 'preview' ? { preview: result.ms } : { ...times, full: result.ms };
    if (result.stage === 'full') {
      edits = result.project.edits;
      editCanvas = result.project.canvas;
      status.textContent = '';
    }
    if (result.skipped.length) {
      problem.textContent =
        result.skipped.length === 1 ? result.skipped[0]! : `${result.skipped.length} edits no longer fit and were left out.`;
    }
    if (!project.objects.some(o => o.id === selected)) selected = undefined;
    undo.disabled = !result.canUndo;
    reset.disabled = !result.canUndo;
    disarmReset();
    redo.disabled = !result.canRedo;
    render();
  }

  function reprocess() {
    advanced.sync();
    if (!photo) return;
    const error = canvasError(state.canvas);
    if (error) return;
    problem.textContent = '';
    status.textContent = 'Finding shapes…';
    edits = rescaleEdits(edits, editCanvas, state.canvas);
    editCanvas = state.canvas;
    draft = [];
    client.generate({
      photo,
      image: {
        blobKey: `photo-${photoNumber}`,
        crop: fillCrop(photo.width, photo.height, state.rotation, state.canvas, state.cropOffset),
        rotation: state.rotation,
      },
      canvas: state.canvas,
      adjust: state.adjust,
      smoothness: state.smoothness,
      settings: state.settings,
      edits,
    });
  }

  function working() {
    problem.textContent = '';
    status.textContent = 'Updating shapes…';
    disarmReset();
  }

  function disarmReset() {
    resetArmed = false;
    reset.textContent = 'Reset';
  }

  function send(edit: Edit) {
    working();
    client.edit(edit);
  }

  function setTool(tool: Tool) {
    state.tool = state.tool === tool ? 'select' : tool;
    draft = [];
    render();
  }

  function moveCrop(dx: number, dy: number) {
    const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 100) / 100));
    state.cropOffset = [clamp(state.cropOffset[0] + dx), clamp(state.cropOffset[1] + dy)];
    reprocess();
  }

  const preview = createPreview({
    tap(point) {
      if (!project) return;
      if (state.tool === 'split') draft = [...draft, point];
      else if (state.tool === 'merge') {
        const first = draft[0];
        if (first) send({ op: 'mergeObjects', a: first, b: point });
        draft = first ? [] : [point];
      } else selected = objectAt(project, point);
      render();
    },
    stroke(path) {
      if (state.tool === 'split') send({ op: 'splitObject', line: path });
      else send({ op: 'detail', path, radiusMm: state.brushMm, amount: state.tool === 'raise' ? 1 : -1 });
    },
    drag(dx, dy) {
      // Dragging the picture moves the crop the other way.
      if (!project) return;
      const [, , w, h] = project.image.crop;
      const share = (moved: number, side: number, crop: number) => (crop < 1 ? (-moved / side) * (crop / (1 - crop)) : 0);
      moveCrop(share(dx, project.canvas.widthMm, w), share(dy, project.canvas.heightMm, h));
    },
  });

  const advanced = createAdvanced(() => state, {
    reprocess,
    redraw: () => render(),
    setTool,
    cut() {
      if (draft.length > 1) send({ op: 'splitObject', line: draft });
      draft = [];
      render();
    },
    moveCrop,
    rotate() {
      state.rotation = ((state.rotation + 90) % 360) as Rotation;
      reprocess();
    },
    defaults() {
      const { units, canvas } = state;
      Object.assign(state, createState(), { units, canvas });
      brush.value = String(state.brushMm);
      reprocess();
      render();
    },
  });

  const file = el('input');
  file.type = 'file';
  file.accept = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    problem.textContent = '';
    status.textContent = 'Reading the photo…';
    const turn = ++chosenPhoto;
    let loaded: Pixels;
    try {
      loaded = await loadPhoto(chosen);
    } catch (error) {
      if (turn !== chosenPhoto) return;
      status.textContent = '';
      problem.textContent = (error as Error).message;
      return;
    }
    // A photo chosen later may have been read first.
    if (turn !== chosenPhoto) return;
    photo = loaded;
    photoNumber++;
    edits = [];
    selected = undefined;
    Object.assign(state, { rotation: 0, cropOffset: [0.5, 0.5] });
    reprocess();
  });

  const presets = PRESET_NAMES.map(([preset, text]) => {
    const element = button(text, () => usePreset(preset));
    return [preset, element] as const;
  });
  function usePreset(preset: Preset) {
    state.preset = preset;
    state.settings = { ...PRESETS[preset] };
    reprocess();
    render();
  }

  const number = (id: 'widthMm' | 'heightMm') => {
    const input = el('input');
    input.type = 'number';
    input.step = 'any';
    input.inputMode = 'decimal';
    input.addEventListener('change', () => {
      const canvas = { ...state.canvas, [id]: toMm(input.valueAsNumber, state.units) };
      const error = canvasError(canvas);
      problem.textContent = error ?? '';
      if (error) return;
      state.canvas = canvas;
      reprocess();
    });
    return input;
  };
  const width = number('widthMm');
  const height = number('heightMm');
  const units = el('select');
  for (const [value, text] of [['in', 'inches'], ['cm', 'cm']]) {
    const option = el('option', { text: text! });
    option.value = value!;
    units.append(option);
  }
  units.addEventListener('change', () => {
    state.units = units.value as Units;
    render();
  });

  const many = el(
    'div',
    { className: 'many' },
    el('p', { text: 'Many shapes. Try Simple.' }),
    button('Use Simple', () => usePreset('simple')),
  );

  const objects = el('select');
  objects.addEventListener('change', () => {
    selected = objects.value ? Number(objects.value) : undefined;
    render();
  });
  const depths = DEPTH_NAMES.map(([depth, text]) => {
    const element = button(text, () => {
      const base = project?.shapes.find(s => s.kind === 'base' && s.object === selected);
      if (!base) return;
      // A point known to be inside: the label, or where its leader points.
      send({ op: 'setDepth', at: base.label.leader ?? [base.label.x, base.label.y], depth });
    });
    return [depth, element] as const;
  });

  const lower = button('Less detail', () => setTool('lower'));
  const raise = button('More detail', () => setTool('raise'));
  const brush = el('input');
  brush.type = 'range';
  [brush.min, brush.max, brush.step, brush.value] = ['3', '30', '1', String(state.brushMm)];
  brush.addEventListener('input', () => (state.brushMm = brush.valueAsNumber));

  const undo = button('Undo', () => {
    working();
    client.undo();
  });
  const redo = button('Redo', () => {
    working();
    client.redo();
  });
  // Reset cannot be undone, so it takes a second tap.
  const reset = button('Reset', () => {
    if (!resetArmed) {
      resetArmed = true;
      reset.textContent = 'Tap again to reset';
      return;
    }
    working();
    client.reset();
  });
  undo.disabled = redo.disabled = reset.disabled = true;

  const key = el('ol', { className: 'mix-key' });
  const hint = el('p', { className: 'note' });
  const work = el(
    'div',
    {},
    preview.element as unknown as HTMLElement,
    hint,
    many,
    field('Selected', objects, 'object'),
    group('Depth', el('div', { className: 'buttons' }, ...depths.map(([, b]) => b))),
    group('Detail', el('div', { className: 'buttons' }, lower, raise), field('Brush size', brush, 'brush')),
    el('div', { className: 'buttons' }, undo, redo, reset),
    el('h2', { text: 'Mixes' }),
    el('p', { className: 'note', text: 'Mix, test on scrap, let dry, adjust. Acrylics usually dry darker.' }),
    key,
  );
  work.hidden = true;

  const HINTS: Record<Tool, string> = {
    select: 'Tap an object to select it.',
    raise: 'Paint over the area that needs more detail.',
    lower: 'Paint over the area to simplify.',
    merge: 'Tap one object, then a touching one.',
    split: 'Draw across an object, or tap points and press Cut.',
    crop: 'Drag the picture to move the crop.',
  };

  function render() {
    advanced.sync();
    advanced.showTimes(times.preview, times.full);
    units.value = state.units;
    width.value = String(fromMm(state.canvas.widthMm, state.units));
    height.value = String(fromMm(state.canvas.heightMm, state.units));
    for (const [preset, element] of presets) element.setAttribute('aria-pressed', String(state.preset === preset));
    lower.setAttribute('aria-pressed', String(state.tool === 'lower'));
    raise.setAttribute('aria-pressed', String(state.tool === 'raise'));
    hint.textContent = HINTS[state.tool];
    if (!project) return;
    work.hidden = false;
    preview.show(project, underlay, state, selected, draft);
    many.hidden = project.shapes.length <= project.settings.maxShapes;

    const none = el('option', { text: 'Nothing' });
    none.value = '';
    objects.replaceChildren(
      none,
      ...project.objects.map(o => {
        const option = el('option', { text: o.name });
        option.value = String(o.id);
        return option;
      }),
    );
    objects.value = selected === undefined ? '' : String(selected);
    const current = project.objects.find(o => o.id === selected);
    for (const [depth, element] of depths) {
      element.disabled = !current;
      element.setAttribute('aria-pressed', String(current?.depth === depth));
    }
    key.replaceChildren(...project.mixes.map(mixRow));
  }

  render();
  return el(
    'div',
    { className: 'editor' },
    el('h2', { text: 'Your photo' }),
    el('p', { className: 'note', text: 'The photo stays on this device.' }),
    field('Choose photo', file, 'photo'),
    group('Detail level', el('div', { className: 'buttons' }, ...presets.map(([, b]) => b))),
    group(
      'Canvas',
      el('div', { className: 'canvas-size' }, field('Width', width, 'canvas-width'), field('Height', height, 'canvas-height'), field('Units', units, 'units')),
    ),
    status,
    problem,
    work,
    advanced.element,
  );
}
