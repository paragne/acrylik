import { describe, expect, it } from 'vitest';
import { components } from './regions';
import { pxPerMm, toneRegions } from './model';
import { segment } from './segment';
import { flat, scene } from './test-scene';
import { DEFAULT_CANVAS, DEFAULT_SETTINGS } from './types';

// Three objects, so the sky gradient does not use up the whole object budget.
const settings = { ...DEFAULT_SETTINGS, maxObjects: 3 };
const model = segment(scene(), DEFAULT_CANVAS, settings);
const at = (u: number, v: number) => Math.floor(v * model.height) * model.width + Math.floor(u * model.width);
const objectAt = (u: number, v: number) => model.object[at(u, v)]!;

describe('segment', () => {
  it('guesses the sky far and the box near', () => {
    expect(model.objects.get(objectAt(0.5, 0.05))!.depth).toBe('background');
    expect(model.objects.get(objectAt(0.4, 0.7))!.depth).toBe('foreground');
  });
  it('keeps the two sides of the box in one object with a shadow', () => {
    expect(objectAt(0.4, 0.7)).toBe(objectAt(0.6, 0.7));
    const tones = [model.tone[at(0.4, 0.7)]!, model.tone[at(0.6, 0.7)]!];
    const kinds = tones.map(t => (t ? model.kinds.get(t) : 'base'));
    expect(kinds).toContain('base');
    expect(tones[0]).not.toBe(tones[1]);
  });
  it('gives a flat color one object and no tones', () => {
    const m = segment(flat(275, 350), DEFAULT_CANVAS, DEFAULT_SETTINGS);
    expect(m.objects.size).toBe(1);
    expect(m.tone.every(t => t === 0)).toBe(true);
  });
  it('removes a stripe too thin to paint', () => {
    const image = flat(275, 350);
    for (let y = 0; y < 350; y++) image.rgb.set([230, 40, 40], (y * 275 + 100) * 3);
    const m = segment(image, DEFAULT_CANVAS, DEFAULT_SETTINGS);
    expect(m.objects.size).toBe(1);
    expect(m.tone.every(t => t === 0)).toBe(true);
  });
  it('keeps every object and tone region large enough and connected', () => {
    const scale = pxPerMm(model);
    const minimum = DEFAULT_SETTINGS.minAreaMm2 * scale.x * scale.y;
    expect(components(model.object, model.width, model.height).count).toBe(model.objects.size);
    for (const region of toneRegions(model)) expect(region.pixels).toBeGreaterThanOrEqual(minimum);
    expect(new Set(toneRegions(model).map(r => r.tone)).size).toBe(toneRegions(model).length);
  });
  it('is repeatable', () => {
    const again = segment(scene(), DEFAULT_CANVAS, settings);
    expect(again.object).toEqual(model.object);
    expect(again.tone).toEqual(model.tone);
  });
});
