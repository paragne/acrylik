import { describe, expect, it } from 'vitest';
import { Session } from './session';
import { paintModel } from './test-scene';
import { DEFAULT_SETTINGS, type Edit } from './types';

const base = () => paintModel(200, 200, x => [x < 60 ? 1 : x < 140 ? 2 : 3]);
const near: Edit = { op: 'setDepth', at: [10, 10], depth: 'foreground' };
const merge: Edit = { op: 'mergeObjects', a: [50, 10], b: [90, 10] };

describe('Session', () => {
  it('undoes and redoes', () => {
    const session = new Session(base(), DEFAULT_SETTINGS);
    session.apply(near);
    session.apply(merge);
    const after = session.model();
    session.undo();
    session.undo();
    expect(session.model()).toEqual(base());
    expect(session.canUndo).toBe(false);
    session.redo();
    session.redo();
    expect(session.model()).toEqual(after);
  });
  it('drops the redo tail after a new edit', () => {
    const session = new Session(base(), DEFAULT_SETTINGS);
    session.apply(near);
    session.undo();
    session.apply(merge);
    expect(session.canRedo).toBe(false);
    expect(session.edits).toEqual([merge]);
  });
  it('does not record an edit that does nothing', () => {
    const session = new Session(base(), DEFAULT_SETTINGS);
    expect(session.apply({ ...near, depth: 'middle' }).skipped).toBe('Nothing to change here.');
    expect(session.edits).toEqual([]);
  });
  it('forgets everything on reset', () => {
    const session = new Session(base(), DEFAULT_SETTINGS);
    session.apply(near);
    session.reset();
    expect(session.edits).toEqual([]);
    expect(session.model()).toEqual(base());
  });
  it('replays saved edits on a fresh model and reports the ones that no longer fit', () => {
    const session = new Session(base(), DEFAULT_SETTINGS);
    session.apply(near);
    session.apply(merge);
    const again = new Session(base(), DEFAULT_SETTINGS);
    expect(again.load([...session.edits, { ...near, at: [999, 0] }])).toEqual(['Tap a shape on the canvas.']);
    expect(again.model()).toEqual(session.model());
  });
  it('rebuilds older steps it no longer holds', () => {
    const session = new Session(base(), DEFAULT_SETTINGS);
    const depths = ['foreground', 'background'] as const;
    for (let i = 0; i < 30; i++) session.apply({ ...near, depth: depths[i % 2]! });
    for (let i = 0; i < 29; i++) session.undo();
    expect(session.model().objects.get(1)!.depth).toBe('foreground');
  });
});
