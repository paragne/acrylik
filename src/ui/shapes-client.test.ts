import { describe, expect, it, vi } from 'vitest';
import { createShapesClient, type GenerateInput } from './shapes-client';
import type { ShapesReply } from './shapes-handler';

class FakeWorker {
  sent: { type: string; id: number }[] = [];
  terminated = false;
  onmessage: ((event: { data: ShapesReply }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(message: { type: string; id: number }) { this.sent.push(message); }
  terminate() { this.terminated = true; }
  reply(data: ShapesReply) { this.onmessage?.({ data }); }
}

function setup() {
  const workers: FakeWorker[] = [];
  const handlers = { progress: vi.fn(), result: vi.fn(), error: vi.fn() };
  const client = createShapesClient(() => {
    workers.push(new FakeWorker());
    return workers.at(-1) as unknown as Worker;
  }, handlers);
  return { workers, handlers, client };
}
const input = {} as GenerateInput;
const result = (id: number, stage: 'preview' | 'full') => ({ type: 'result', id, stage }) as ShapesReply;

describe('shapes client', () => {
  it('stops an unfinished job and ignores its late replies', () => {
    const { workers, handlers, client } = setup();
    client.generate(input);
    client.generate(input);
    expect(workers).toHaveLength(2);
    expect(workers[0]!.terminated).toBe(true);
    workers[0]!.reply(result(1, 'full'));
    workers[1]!.reply(result(1, 'full'));
    expect(handlers.result).not.toHaveBeenCalled();
    workers[1]!.reply(result(2, 'full'));
    expect(handlers.result).toHaveBeenCalledTimes(1);
  });
  it('keeps the worker once a job is finished', () => {
    const { workers, client } = setup();
    client.generate(input);
    workers[0]!.reply(result(1, 'full'));
    client.generate(input);
    expect(workers).toHaveLength(1);
  });
  it('sends edits for the photo on screen', () => {
    const { workers, client } = setup();
    client.generate(input);
    client.undo();
    client.redo();
    client.reset();
    client.edit({ op: 'splitObject', line: [] });
    expect(workers[0]!.sent.map(m => [m.type, m.id])).toEqual([['generate', 1], ['undo', 1], ['redo', 1], ['reset', 1], ['edit', 1]]);
  });
  it('reports a crashed worker and starts another next time', () => {
    const { workers, handlers, client } = setup();
    client.generate(input);
    workers[0]!.onerror?.();
    expect(handlers.error).toHaveBeenCalled();
    client.generate(input);
    expect(workers).toHaveLength(2);
  });
});
