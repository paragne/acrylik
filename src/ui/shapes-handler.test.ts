import { describe, expect, it, vi } from 'vitest';
import { buildTable } from '../mixing/mixer';
import { scene } from '../shapes/test-scene';
import { DEFAULT_CANVAS, DEFAULT_SETTINGS, type Pixels } from '../shapes/types';
import { createShapesHandler, type ShapesReply, type ShapesRequest } from './shapes-handler';

function pixels(): Pixels {
  const { width, height, rgb } = scene();
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < width * height; i++) data.set(rgb.subarray(i * 3, i * 3 + 3), i * 4);
  return { width, height, data };
}
const generate: ShapesRequest = {
  type: 'generate', id: 4, photo: pixels(), canvas: DEFAULT_CANVAS, smoothness: 1, settings: DEFAULT_SETTINGS, edits: [],
  image: { blobKey: 'p', crop: [0, 0, 1, 1], rotation: 0 }, adjust: { brightness: 0, contrast: 0, saturation: 0 },
};
const table = buildTable();

function setup() {
  const replies: ShapesReply[] = [];
  const handle = createShapesHandler(table, reply => replies.push(reply));
  const results = () => replies.flatMap(r => (r.type === 'result' ? [r] : []));
  return { replies, results, handle };
}

describe('shapes handler', () => {
  const { replies, results, handle } = setup();
  handle(generate);

  it('reports progress, then a preview, then the full result', () => {
    expect(replies[0]).toMatchObject({ type: 'progress', id: 4 });
    expect(results().map(r => r.stage)).toEqual(['preview', 'full']);
    const [preview, full] = results();
    expect(Math.max(preview!.underlay.width, preview!.underlay.height)).toBe(350);
    expect(Math.max(full!.underlay.width, full!.underlay.height)).toBe(700);
    expect(full!.ms).toBeGreaterThan(0);
  });
  it('edits, undoes and keeps the edit list in the project', () => {
    handle({ type: 'edit', id: 4, edit: { op: 'setDepth', at: [140, 20], depth: 'foreground' } });
    expect(results().at(-1)!.project.edits).toHaveLength(1);
    expect(results().at(-1)!.canUndo).toBe(true);
    handle({ type: 'undo', id: 4 });
    expect(results().at(-1)!.project.edits).toHaveLength(0);
    expect(results().at(-1)!.canRedo).toBe(true);
  });
  it('says why an edit did nothing', () => {
    handle({ type: 'edit', id: 4, edit: { op: 'setDepth', at: [999, 0], depth: 'middle' } });
    expect(results().at(-1)!.skipped).toEqual(['Tap a shape on the canvas.']);
  });
  it('keeps the last good session when a new one fails', () => {
    // The handler logs the failure for debugging.
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    handle({ ...generate, id: 5, photo: null as unknown as Pixels });
    expect(replies.at(-1)).toMatchObject({ type: 'error', id: 5 });
    // The client has moved on to the newer id.
    handle({ type: 'redo', id: 5 });
    expect(results().at(-1)).toMatchObject({ id: 5, generated: false });
    expect(results().at(-1)!.project.edits).toHaveLength(1);
  });
  it('asks for the photo again when there is nothing to edit', () => {
    const fresh = setup();
    fresh.handle({ type: 'undo', id: 1 });
    expect(fresh.replies).toEqual([{ type: 'error', id: 1, message: 'Choose the photo again.' }]);
  });
});
