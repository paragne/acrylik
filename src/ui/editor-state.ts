import type { Rotation } from '../shapes/image';
import {
  DEFAULT_CANVAS, DEFAULT_SETTINGS, type Adjust, type Canvas, type Edit, type Point, type Preset, type Settings,
} from '../shapes/types';

export type Units = 'in' | 'cm';
export type View = 'flat' | 'outline' | 'original';
/** What a tap or drag on the preview does. */
export type Tool = 'select' | 'raise' | 'lower' | 'merge' | 'split' | 'crop';

export interface EditorState {
  canvas: Canvas;
  units: Units;
  preset: Preset;
  settings: Settings;
  rotation: Rotation;
  cropOffset: [number, number];
  adjust: Adjust;
  smoothness: number;
  lineColor: string;
  lineWidthMm: number;
  view: View;
  /** Opacity of the photo over the preview, 0 to 1. */
  overlay: number;
  numbers: boolean;
  tool: Tool;
  brushMm: number;
}

export function createState(): EditorState {
  return {
    canvas: DEFAULT_CANVAS,
    units: 'in',
    preset: 'medium',
    settings: { ...DEFAULT_SETTINGS },
    rotation: 0,
    cropOffset: [0.5, 0.5],
    adjust: { brightness: 0, contrast: 0, saturation: 0 },
    smoothness: 1,
    lineColor: '#1a1a1a',
    lineWidthMm: 0.6,
    view: 'flat',
    overlay: 0,
    numbers: true,
    tool: 'select',
    brushMm: 10,
  };
}

const MM: Record<Units, number> = { in: 25.4, cm: 10 };
export const toMm = (value: number, units: Units): number => value * MM[units];
export const fromMm = (mm: number, units: Units): number => Math.round((mm / MM[units]) * 100) / 100;

const SMALLEST_MM = 50;
const LARGEST_MM = 2000;

export function canvasError({ widthMm, heightMm }: Canvas): string | undefined {
  const fits = (v: number) => v >= SMALLEST_MM && v <= LARGEST_MM;
  if (fits(widthMm) && fits(heightMm)) return undefined;
  return 'Each side must be between 5 and 200 cm (2 to 78 inches).';
}

export function rescaleEdits(edits: readonly Edit[], from: Canvas, to: Canvas): Edit[] {
  const sx = to.widthMm / from.widthMm, sy = to.heightMm / from.heightMm;
  const move = ([x, y]: Point): Point => [x * sx, y * sy];
  return edits.map(edit => {
    switch (edit.op) {
      case 'setDepth':
        return { ...edit, at: move(edit.at) };
      case 'mergeObjects':
        return { ...edit, a: move(edit.a), b: move(edit.b) };
      case 'splitObject':
        return { ...edit, line: edit.line.map(move) };
      case 'detail':
        return { ...edit, path: edit.path.map(move), radiusMm: (edit.radiusMm * (sx + sy)) / 2 };
    }
  });
}
