import { contains } from '../shapes/geometry';
import { oklabToHex } from '../shapes/color';
import type { Path, Point, Project } from '../shapes/types';
import type { EditorState } from './editor-state';

const NS = 'http://www.w3.org/2000/svg';
const NUMBER_MM = 4.5;

export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

const pathData = (path: Path) =>
  path.rings
    .map(ring => {
      let d = '';
      for (let i = 0; i < ring.length; i += 2) d += `${i ? 'L' : 'M'}${+ring[i]!.toFixed(2)} ${+ring[i + 1]!.toFixed(2)}`;
      return `${d}Z`;
    })
    .join('');

/** The object under a point, judged by what is visible there. */
export function objectAt(project: Project, [x, y]: Point): number | undefined {
  return project.shapes.find(s => s.kind === 'base' && contains(s.visible, x, y))?.object;
}

export interface PreviewHandlers {
  tap(point: Point): void;
  stroke(points: Point[]): void;
  drag(dxMm: number, dyMm: number): void;
}

export function createPreview(handlers: PreviewHandlers) {
  const svg = svgEl('svg', { class: 'preview-svg', role: 'img', 'aria-label': 'Preview of the painting' });
  let size = { widthMm: 1, heightMm: 1 };
  let tool: EditorState['tool'] = 'select';
  let points: Point[] | undefined;

  const toMm = (event: PointerEvent): Point => {
    const box = svg.getBoundingClientRect();
    // The drawing keeps its shape inside the element, centered, so there may be a blank margin.
    const scale = Math.min(box.width / size.widthMm, box.height / size.heightMm);
    const at = (pixel: number, start: number, side: number, mm: number) =>
      Math.round(Math.min(mm, Math.max(0, (pixel - start - (side - mm * scale) / 2) / scale)) * 100) / 100;
    return [
      at(event.clientX, box.left, box.width, size.widthMm),
      at(event.clientY, box.top, box.height, size.heightMm),
    ];
  };
  svg.addEventListener('pointerdown', event => {
    points = [toMm(event)];
    // Only drawing tools take the gesture; otherwise the page must still scroll.
    if (tool !== 'select') svg.setPointerCapture?.(event.pointerId);
  });
  svg.addEventListener('pointermove', event => {
    if (!points) return;
    const next = toMm(event);
    const last = points.at(-1)!;
    if (Math.hypot(next[0] - last[0], next[1] - last[1]) >= 1) points.push(next);
  });
  svg.addEventListener('pointercancel', () => (points = undefined));
  svg.addEventListener('pointerup', () => {
    if (!points) return;
    const path = points;
    points = undefined;
    const first = path[0]!, last = path.at(-1)!;
    if (tool === 'raise' || tool === 'lower') handlers.stroke(path);
    else if (tool === 'crop') handlers.drag(last[0] - first[0], last[1] - first[1]);
    else if (tool === 'split' && path.length > 2) handlers.stroke(path);
    else handlers.tap(first);
  });

  function show(project: Project, underlay: string, state: EditorState, selected: number | undefined, draft: Point[]) {
    size = project.canvas;
    tool = state.tool;
    const { widthMm, heightMm } = size;
    svg.setAttribute('viewBox', `0 0 ${widthMm} ${heightMm}`);
    svg.classList.toggle('drawing', tool !== 'select' && tool !== 'merge');

    const mixes = new Map(project.mixes.map(m => [m.id, m]));
    const outline = state.view === 'outline';
    const original = state.view === 'original';
    const shapes = project.shapes.map(shape =>
      svgEl('path', {
        d: pathData(shape.visible),
        'data-shape': shape.id,
        'fill-rule': 'evenodd',
        fill: outline ? '#ffffff' : oklabToHex(mixes.get(shape.mix)!.predicted),
        'fill-opacity': original ? 0 : 1,
        stroke: state.lineColor,
        'stroke-width': state.lineWidthMm,
        'stroke-linejoin': 'round',
        'stroke-opacity': original ? 0 : 1,
      }),
    );
    const image = svgEl('image', {
      href: underlay, x: 0, y: 0, width: widthMm, height: heightMm,
      preserveAspectRatio: 'none', opacity: original ? 1 : state.overlay, 'pointer-events': 'none',
    });

    const marks: SVGElement[] = [];
    // White under black, so the selection shows on any color.
    for (const shape of project.shapes.filter(s => s.kind === 'base' && s.object === selected)) {
      const d = pathData(shape.visible);
      marks.push(
        svgEl('path', { d, fill: 'none', stroke: '#ffffff', 'stroke-width': 2.4, 'pointer-events': 'none' }),
        svgEl('path', { d, fill: 'none', stroke: '#000000', 'stroke-width': 1.2, 'stroke-dasharray': '4 2', 'pointer-events': 'none' }),
      );
    }
    if (state.numbers && !original) {
      for (const { label, mix } of project.shapes) {
        if (label.leader) {
          marks.push(svgEl('line', { x1: label.x, y1: label.y, x2: label.leader[0], y2: label.leader[1], stroke: '#000000', 'stroke-width': 0.3 }));
        }
        const text = svgEl('text', {
          x: label.x, y: label.y, 'font-size': NUMBER_MM, 'text-anchor': 'middle', 'dominant-baseline': 'central',
          fill: '#000000', stroke: '#ffffff', 'stroke-width': 0.8, 'paint-order': 'stroke', 'pointer-events': 'none',
        });
        text.textContent = String(mix);
        marks.push(text);
      }
    }
    for (const [x, y] of draft) {
      marks.push(svgEl('circle', { cx: x, cy: y, r: 3, fill: '#000000', stroke: '#ffffff', 'stroke-width': 1 }));
    }
    svg.replaceChildren(...shapes, image, ...marks);
  }

  return { element: svg, show };
}
