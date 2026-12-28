import { applyEdit } from './edits';
import type { Model } from './model';
import type { Edit, Settings } from './types';

/** How many recent steps keep their pixels; older ones are replayed when needed. */
const CACHED = 12;

/** The edit history of one segmented photo. */
export class Session {
  private history: Edit[] = [];
  private cursor = 0;
  /** Model after the first n edits. */
  private cache = new Map<number, Model>();

  constructor(private base: Model, private settings: Settings) {}

  get edits(): Edit[] {
    return this.history.slice(0, this.cursor);
  }
  get canUndo(): boolean {
    return this.cursor > 0;
  }
  get canRedo(): boolean {
    return this.cursor < this.history.length;
  }

  apply(edit: Edit): { skipped?: string } {
    const result = applyEdit(this.model(), edit, this.settings);
    if ('skipped' in result) return result;
    this.history.length = this.cursor;
    for (const step of this.cache.keys()) if (step > this.cursor) this.cache.delete(step);
    this.history.push(edit);
    this.remember(++this.cursor, result.model);
    return {};
  }

  undo(): void {
    if (this.canUndo) this.cursor--;
  }

  redo(): void {
    if (this.canRedo) this.cursor++;
  }

  reset(): void {
    this.history = [];
    this.cursor = 0;
    this.cache.clear();
  }

  /** Replays saved edits. Returns why any of them no longer applies. */
  load(edits: readonly Edit[]): string[] {
    this.reset();
    return edits.flatMap(edit => this.apply(edit).skipped ?? []);
  }

  model(): Model {
    let step = this.cursor;
    while (step > 0 && !this.cache.has(step)) step--;
    let model = this.cache.get(step) ?? this.base;
    while (step < this.cursor) {
      const result = applyEdit(model, this.history[step]!, this.settings);
      if (!('skipped' in result)) model = result.model;
      this.remember(++step, model);
    }
    return model;
  }

  private remember(step: number, model: Model): void {
    this.cache.delete(step);
    this.cache.set(step, model);
    if (this.cache.size > CACHED) this.cache.delete(this.cache.keys().next().value!);
  }
}
