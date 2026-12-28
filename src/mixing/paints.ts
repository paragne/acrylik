import data from './paints.json';

export interface Paint {
  /** 1 to 16, as shown to the user. */
  id: number;
  name: string;
  /** Color of the pure paint, for display. */
  swatch: string;
  /** sRGB fitted for mixing. Differs from the swatch for dark transparent paints. */
  mix: number[];
  tinting: number;
  /** Lightness (CIE L*) of a tint with 10 parts white. */
  publishedTint: number | null;
}

export const paints: readonly Paint[] = data;

export function paintById(id: number): Paint {
  const paint = paints.find(p => p.id === id);
  if (!paint) throw new RangeError(`No paint has id ${id}`);
  return paint;
}
