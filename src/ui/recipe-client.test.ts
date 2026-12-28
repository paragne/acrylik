import { expect, test, vi } from 'vitest';
import { createRecipeClient, type RecipeResult } from './recipe-client';

function setup() {
  const posted: string[] = [];
  const worker = { postMessage: (hex: string) => posted.push(hex) } as unknown as Worker;
  const onResult = vi.fn<(r: RecipeResult) => void>();
  const onError = vi.fn<() => void>();
  const client = createRecipeClient(worker, onResult, onError);
  const reply = (target: string) => {
    const result = { target } as RecipeResult;
    worker.onmessage!({ data: result } as MessageEvent);
    return result;
  };
  const crash = () => worker.onerror!({} as ErrorEvent);
  return { posted, client, onResult, onError, reply, crash };
}

test('sends one color at a time and skips to the newest', () => {
  const { posted, client, reply } = setup();
  client.request('#111111');
  client.request('#222222');
  client.request('#333333');
  expect(posted).toEqual(['#111111']);
  reply('#111111');
  expect(posted).toEqual(['#111111', '#333333']);
  reply('#333333');
  expect(posted).toEqual(['#111111', '#333333']);
  client.request('#444444');
  expect(posted).toEqual(['#111111', '#333333', '#444444']);
});

test('passes the reply on unchanged', () => {
  const { client, onResult, reply } = setup();
  client.request('#111111');
  const result = reply('#111111');
  expect(onResult).toHaveBeenCalledExactlyOnceWith(result);
});

test('reports a broken worker once and stops sending', () => {
  const { posted, client, onError, crash } = setup();
  client.request('#111111');
  client.request('#222222');
  crash();
  crash();
  client.request('#333333');
  expect(onError).toHaveBeenCalledTimes(1);
  expect(posted).toEqual(['#111111']);
});
