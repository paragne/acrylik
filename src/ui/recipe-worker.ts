import { buildTable, solve, toLab } from '../mixing/mixer';
import type { RecipeResult } from './recipe-client';

const table = buildTable();

self.onmessage = ({ data: target }: MessageEvent<string>) => {
  const result: RecipeResult = { target, solution: solve(toLab(target), table) };
  self.postMessage(result);
};
