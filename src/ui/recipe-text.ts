import type { Part } from '../mixing/mixer';
import { paintById } from '../mixing/paints';

/** Mars black, dioxazine purple, phthalo blue and phthalo green. */
const STRONG_PAINTS = new Set([2, 9, 11, 13]);

export function isStrong(paintId: number): boolean {
  return STRONG_PAINTS.has(paintId);
}

export function formatRecipe(parts: readonly Part[]): string {
  const [first] = parts;
  if (first && parts.length === 1) return `${paintById(first.paint).name}, straight from the tube`;
  return parts.map(p => `${p.parts} ${paintById(p.paint).name}`).join(' : ');
}

/** Skips a paint that is the largest part: that is the base the others are added to. */
export function strongNote(parts: readonly Part[]): string | null {
  const isAdded = (part: Part) => parts.some(other => other !== part && other.parts >= part.parts);
  const names = parts.filter(p => isStrong(p.paint) && isAdded(p)).map(p => paintById(p.paint).name);
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} is strong. Add it a little at a time.`;
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)} are strong. Add them a little at a time.`;
}
