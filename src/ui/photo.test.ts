import { describe, expect, it } from 'vitest';
import { canvasError, fromMm, rescaleEdits, toMm } from './editor-state';
import { loadPhoto, scaledSize, type Decoder } from './photo';

const bad: Decoder = () => Promise.reject(new Error('decode'));
const file = (name: string, type: string) => new File(['x'], name, { type });

describe('photo', () => {
  it('limits the long edge to 2000 pixels', () => {
    expect(scaledSize(8000, 6000)).toEqual([2000, 1500]);
    expect(scaledSize(600, 400)).toEqual([600, 400]);
  });
  it('reads pixels at the limited size', async () => {
    const calls: number[][] = [];
    const photo = await loadPhoto(file('a.jpg', 'image/jpeg'), async () => ({
      width: 8000,
      height: 6000,
      read: (w, h) => (calls.push([w, h]), { width: w, height: h, data: new Uint8ClampedArray(4) }),
    }));
    expect(calls).toEqual([[2000, 1500]]);
    expect(photo.width).toBe(2000);
  });
  it('explains a file it cannot read', async () => {
    await expect(loadPhoto(file('a.jpg', 'image/jpeg'), bad)).rejects.toThrow(
      'This file could not be read. Choose a JPG, PNG or WebP photo.',
    );
    await expect(loadPhoto(file('a.HEIC', ''), bad)).rejects.toThrow(
      'This browser cannot open HEIC photos. Save it as a JPG and choose that.',
    );
  });
});

describe('canvas units', () => {
  it('converts inches and centimetres', () => {
    expect(toMm(11, 'in')).toBeCloseTo(279.4);
    expect(toMm(30, 'cm')).toBe(300);
    expect(fromMm(355.6, 'in')).toBe(14);
  });
  it('rejects sizes it cannot work with', () => {
    expect(canvasError({ widthMm: 40, heightMm: 300 })).toMatch(/between/);
    expect(canvasError({ widthMm: 300, heightMm: 2001 })).toMatch(/between/);
    expect(canvasError({ widthMm: NaN, heightMm: 300 })).toMatch(/between/);
    expect(canvasError({ widthMm: 279.4, heightMm: 355.6 })).toBeUndefined();
  });
  it('moves stored edits with the canvas size', () => {
    const [edit, stroke] = rescaleEdits(
      [
        { op: 'setDepth', at: [10, 20], depth: 'middle' },
        { op: 'detail', path: [[10, 10]], radiusMm: 5, amount: 1 },
      ],
      { widthMm: 279.4, heightMm: 355.6 },
      { widthMm: 558.8, heightMm: 711.2 },
    );
    expect(edit).toMatchObject({ at: [20, 40] });
    expect(stroke).toMatchObject({ path: [[20, 20]], radiusMm: 10 });
  });
});
