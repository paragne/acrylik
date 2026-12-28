import type { Lab } from '../mixing/mixer';

export type { Lab };

export type Id = number;
export type Depth = 'background' | 'middle' | 'foreground';
export type StepKind = 'ground' | Depth | 'shadows' | 'highlights' | 'details';

/** The contract between modules: the planner outputs it, the UI only reads it. */
export interface Project {
  schemaVersion: 1;
  canvas: Canvas;
  image: { blobKey: string; crop: Crop; rotation: number };
  settings: Settings;
  /** Sorted back to front. */
  objects: PaintObject[];
  shapes: Shape[];
  mixes: Mix[];
  steps: Step[];
  /** Replayed after regeneration. */
  edits: Edit[];
}
export interface Canvas { widthMm: number; heightMm: number }
export type Crop = [number, number, number, number];
export interface Settings {
  minAreaMm2: number;
  minWidthMm: number;
  maxObjects: number;
  maxShapes: number;
  maxMixes: number;
  bleedMm: number;
}
export interface PaintObject { id: Id; name: string; depth: Depth; order: number; baseShape: Id; toneShapes: Id[] }
export interface Shape {
  id: Id;
  object: Id;
  kind: 'base' | 'shadow' | 'highlight' | 'detail';
  /** What shows in the finished painting. */
  visible: Path;
  /** Visible area plus bleed under nearer objects. */
  painted: Path;
  target: Lab;
  mix: Id;
  label: Label;
}
export interface Label { x: number; y: number; leader?: [number, number] }
/** Millimetres, outer ring first, then holes. */
export interface Path { rings: Float32Array[] }
export interface Mix {
  id: Id;
  parts: { paint: number; parts: number }[];
  predicted: Lab;
  distance: number;
  outOfRange: boolean;
  millilitres: number;
}
export interface Step { kind: StepKind; index: number; shapes: Id[]; mixes: Id[]; card: StepCard }
export interface StepCard {
  brush: string; water: string; stroke: string; why: string; dryTest: string;
  dryMinutes: [number, number]; mistake: string; fix: string;
}
export type Point = [number, number];
/** Edits store canvas positions in millimetres, not ids, so they survive regeneration. */
export type Edit =
  | { op: 'setDepth'; at: Point; depth: Depth }
  | { op: 'mergeObjects'; a: Point; b: Point }
  | { op: 'splitObject'; line: Point[] }
  | { op: 'detail'; path: Point[]; radiusMm: number; amount: -1 | 1 };

/** RGBA. */
export interface Pixels { width: number; height: number; data: Uint8ClampedArray }
/** RGB, three bytes per pixel. */
export interface Rgb { width: number; height: number; rgb: Uint8ClampedArray }
/** Each from -100 to 100; 0 leaves the photo alone. */
export interface Adjust { brightness: number; contrast: number; saturation: number }

export type Preset = 'simple' | 'medium' | 'detailed';

const base = { maxShapes: 90, bleedMm: 3 };
export const PRESETS: Record<Preset, Settings> = {
  simple: { ...base, minAreaMm2: 80, minWidthMm: 4, maxObjects: 8, maxMixes: 12 },
  medium: { ...base, minAreaMm2: 40, minWidthMm: 3, maxObjects: 14, maxMixes: 16 },
  detailed: { ...base, minAreaMm2: 40, minWidthMm: 3, maxObjects: 20, maxMixes: 16 },
};
export const DEFAULT_SETTINGS = PRESETS.medium;
export const DEFAULT_CANVAS: Canvas = { widthMm: 279.4, heightMm: 355.6 };
