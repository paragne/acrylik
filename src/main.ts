import './style.css';
import { paints } from './mixing/paints';
import { createPaintList } from './ui/paint-list';
import { createRecipeClient } from './ui/recipe-client';
import { createTryColor, DEFAULT_TARGET } from './ui/try-color';

const worker = new Worker(new URL('./ui/recipe-worker.ts', import.meta.url), { type: 'module' });
const tryColor = createTryColor(hex => client.request(hex));
const client = createRecipeClient(worker, tryColor.show, tryColor.fail);

document.querySelector('#try-color')!.append(tryColor.element);
document.querySelector('#paints')!.append(createPaintList(paints));
client.request(DEFAULT_TARGET);
