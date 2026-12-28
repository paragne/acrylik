import './style.css';
import { paints } from './mixing/paints';
import type { Pixels } from './shapes/types';
import { createEditor } from './ui/editor';
import { createPaintList } from './ui/paint-list';
import { loadPhoto } from './ui/photo';
import { createRecipeClient } from './ui/recipe-client';
import { createShapesClient } from './ui/shapes-client';
import { createTryColor, DEFAULT_TARGET } from './ui/try-color';

const worker = new Worker(new URL('./ui/recipe-worker.ts', import.meta.url), { type: 'module' });
const tryColor = createTryColor(hex => client.request(hex));
const client = createRecipeClient(worker, tryColor.show, tryColor.fail);

async function toUrl({ width, height, data }: Pixels): Promise<string> {
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  return URL.createObjectURL(await canvas.convertToBlob());
}

const editor = createEditor({
  connect: handlers =>
    createShapesClient(
      () => new Worker(new URL('./ui/shapes-worker.ts', import.meta.url), { type: 'module' }),
      handlers,
    ),
  loadPhoto,
  toUrl,
});

document.querySelector('#editor')!.append(editor);
document.querySelector('#try-color')!.append(tryColor.element);
document.querySelector('#paints')!.append(createPaintList(paints));
client.request(DEFAULT_TARGET);
