import { describe, expect, it } from 'vitest';
import { loadPhoto, PHOTOS } from '../../test/fixtures/load';
import { buildTable } from '../mixing/mixer';
import { build } from './build';
import { fillCrop, prepare } from './image';
import { checkInvariants } from './invariants';
import { segment } from './segment';
import { DEFAULT_CANVAS, DEFAULT_SETTINGS } from './types';

const table = buildTable();
const image = { blobKey: 'test', crop: [0, 0, 1, 1] as [number, number, number, number], rotation: 0 };

// The limits of requirements section 9, on the four test photos at full size.
describe.each(PHOTOS)('%s', name => {
  const start = performance.now();
  const src = loadPhoto(name);
  const landscape = src.width > src.height;
  // Landscape photos get a landscape canvas, so the prototype's subjects are not cropped away.
  const canvas = landscape ? { widthMm: DEFAULT_CANVAS.heightMm, heightMm: DEFAULT_CANVAS.widthMm } : DEFAULT_CANVAS;
  const crop = fillCrop(src.width, src.height, 0, canvas, [0.5, 0.5]);
  const rgb = prepare(src, crop, 0, 700, { brightness: 0, contrast: 0, saturation: 0 });
  const { project, quality } = build(segment(rgb, canvas, DEFAULT_SETTINGS), DEFAULT_SETTINGS, table, {
    smoothness: 1,
    image,
  });
  console.log(
    `${name}: ${project.objects.length} objects, ${project.shapes.length} shapes, ` +
      `turn ${quality.objectTurn.toFixed(1)}/${quality.allTurn.toFixed(1)} deg/mm, ` +
      `drift ${quality.driftP95Mm.toFixed(2)} mm, ${Math.round(performance.now() - start)} ms`,
  );

  it('meets the rules of the data model', () => expect(checkInvariants(project)).toEqual([]));
  it('keeps object edges under 3 degrees per mm', () => expect(quality.objectTurn).toBeLessThanOrEqual(3));
  it('keeps all lines under 4 degrees per mm', () => expect(quality.allTurn).toBeLessThanOrEqual(4));
  it('stays within 2 mm of the traced edge', () => expect(quality.driftP95Mm).toBeLessThanOrEqual(2));
  it('has no crossing outline', () => expect(quality.crossings).toBe(0));
});
