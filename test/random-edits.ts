import { expect, it } from 'vitest';
import { loadPhoto, PHOTOS } from './fixtures/load';
import { buildTable } from '../src/mixing/mixer';
import { build } from '../src/shapes/build';
import { fillCrop, prepare } from '../src/shapes/image';
import { checkInvariants } from '../src/shapes/invariants';
import { segment } from '../src/shapes/segment';
import { Session } from '../src/shapes/session';
import { DEFAULT_CANVAS, DEFAULT_SETTINGS, PRESETS, type Depth, type Edit, type Point } from '../src/shapes/types';

const table = buildTable();
const image = { blobKey: 'test', crop: [0, 0, 1, 1] as [number, number, number, number], rotation: 0 };
const ATTEMPTS = 200;

/** 200 seeded random edits, undos and redos, checking the rules after each accepted one. */
export function checkRandomEdits(name: (typeof PHOTOS)[number]): void {
  it(`keeps every rule after each of ${ATTEMPTS} random attempts on ${name}`, () => {
    const src = loadPhoto(name);
    const canvas =
      src.width > src.height ? { widthMm: DEFAULT_CANVAS.heightMm, heightMm: DEFAULT_CANVAS.widthMm } : DEFAULT_CANVAS;
    const rgb = prepare(src, fillCrop(src.width, src.height, 0, canvas, [0.5, 0.5]), 0, 350, {
      brightness: 0, contrast: 0, saturation: 0,
    });
    let session = new Session(segment(rgb, canvas, DEFAULT_SETTINGS), DEFAULT_SETTINGS);

    let seed = 7 + PHOTOS.indexOf(name);
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const point = (): Point => [random() * canvas.widthMm, random() * canvas.heightMm];
    const near = ([x, y]: Point, reach: number): Point => [
      Math.min(canvas.widthMm, Math.max(0, x + (random() - 0.5) * reach)),
      Math.min(canvas.heightMm, Math.max(0, y + (random() - 0.5) * reach)),
    ];
    const edit = (op: number): Edit => {
      const at = point();
      if (op === 0) return { op: 'setDepth', at, depth: (['background', 'middle', 'foreground'] as Depth[])[Math.floor(random() * 3)]! };
      if (op === 1) return { op: 'mergeObjects', a: at, b: near(at, 120) };
      if (op === 2) {
        const across = random() < 0.5;
        return {
          op: 'splitObject',
          line: across ? [[0, at[1]], near([canvas.widthMm / 2, at[1]], 30), [canvas.widthMm, at[1]]] : [[at[0], 0], [at[0], canvas.heightMm]],
        };
      }
      return { op: 'detail', path: [at, near(at, 60)], radiusMm: 5 + random() * 15, amount: op === 3 ? 1 : -1 };
    };

    const accepted: Record<string, number> = {};
    let skipped = 0;
    const check = (label: string) => {
      const { project, quality } = build(session.model(), DEFAULT_SETTINGS, table, { smoothness: 1, image });
      expect(checkInvariants(project), label).toEqual([]);
      expect(quality.crossings, label).toBe(0);
    };
    for (let i = 0; i < ATTEMPTS; i++) {
      // Halfway, and at the end, the photo is processed again with other settings and the edits replayed.
      if (i === ATTEMPTS / 2 || i === ATTEMPTS - 1) {
        const edits = session.edits;
        session = new Session(segment(rgb, canvas, PRESETS.simple), DEFAULT_SETTINGS);
        session.load(edits);
        check(`attempt ${i}: regeneration`);
      }
      const op = Math.floor(random() * 7);
      let label: string;
      if (op === 5 || op === 6) {
        if (!(op === 5 ? session.canUndo : session.canRedo)) {
          skipped++;
          continue;
        }
        if (op === 5) session.undo();
        else session.redo();
        label = op === 5 ? 'undo' : 'redo';
      } else {
        const next = edit(op);
        if (session.apply(next).skipped) {
          skipped++;
          continue;
        }
        label = next.op === 'detail' ? `detail ${next.amount}` : next.op;
      }
      accepted[label] = (accepted[label] ?? 0) + 1;
      check(`attempt ${i}: ${label}`);
    }
    console.log(name, JSON.stringify(accepted), `skipped ${skipped}`);
    for (const label of ['setDepth', 'mergeObjects', 'splitObject', 'detail 1', 'detail -1', 'undo', 'redo']) {
      expect(accepted[label] ?? 0, label).toBeGreaterThan(0);
    }
  });
}
