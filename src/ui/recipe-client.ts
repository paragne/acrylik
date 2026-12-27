import type { Solution } from '../mixing/mixer';

export interface RecipeResult {
  target: string;
  solution: Solution;
}

/** Sends one color at a time and remembers only the newest waiting one, so dragging never queues up. */
export function createRecipeClient(
  worker: Worker,
  onResult: (result: RecipeResult) => void,
  onError: () => void,
): { request(hex: string): void } {
  let busy = false;
  let failed = false;
  let waiting: string | null = null;

  function send(hex: string) {
    busy = true;
    worker.postMessage(hex);
  }

  worker.onmessage = ({ data }: MessageEvent<RecipeResult>) => {
    busy = false;
    if (waiting !== null) {
      send(waiting);
      waiting = null;
    }
    onResult(data);
  };

  worker.onerror = () => {
    if (failed) return;
    failed = true;
    onError();
  };

  return {
    request(hex) {
      if (failed) return;
      if (busy) waiting = hex;
      else send(hex);
    },
  };
}
