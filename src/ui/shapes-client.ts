import type { Edit } from '../shapes/types';
import type { GenerateInput, ShapesReply, ShapesResult } from './shapes-handler';

export type { GenerateInput, ShapesResult };

export interface ShapesHandlers {
  progress(phase: string): void;
  result(result: ShapesResult): void;
  error(message: string): void;
}

export interface ShapesClient {
  generate(input: GenerateInput): void;
  edit(edit: Edit): void;
  undo(): void;
  redo(): void;
  reset(): void;
}

/** Runs shape processing in a worker. A newer photo or setting replaces the job in progress. */
export function createShapesClient(spawn: () => Worker, handlers: ShapesHandlers): ShapesClient {
  let worker: Worker | undefined;
  let id = 0;
  let busy = false;

  function start(): Worker {
    const next = spawn();
    next.onmessage = ({ data }: MessageEvent<ShapesReply>) => {
      if (next !== worker || data.id !== id) return;
      if (data.type === 'progress') {
        handlers.progress(data.phase);
        return;
      }
      if (data.type === 'error' || data.stage === 'full') busy = false;
      if (data.type === 'error') handlers.error(data.message);
      else handlers.result(data);
    };
    next.onerror = () => {
      if (next !== worker) return;
      next.terminate();
      worker = undefined;
      busy = false;
      handlers.error('Shape processing stopped. Choose the photo again.');
    };
    return next;
  }

  return {
    generate(input) {
      if (worker && busy) {
        worker.terminate();
        worker = undefined;
      }
      worker ??= start();
      busy = true;
      worker.postMessage({ type: 'generate', id: ++id, ...input });
    },
    edit: edit => worker?.postMessage({ type: 'edit', id, edit }),
    undo: () => worker?.postMessage({ type: 'undo', id }),
    redo: () => worker?.postMessage({ type: 'redo', id }),
    reset: () => worker?.postMessage({ type: 'reset', id }),
  };
}
