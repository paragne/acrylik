import type { TableRow } from '../mixing/mixer';
import { build } from '../shapes/build';
import { prepare, type Rotation } from '../shapes/image';
import { segment } from '../shapes/segment';
import { Session } from '../shapes/session';
import type { Adjust, Canvas, Edit, Pixels, Project, Rgb, Settings } from '../shapes/types';

export const PREVIEW_EDGE = 350;
export const FULL_EDGE = 700;

export interface GenerateInput {
  /** Upright photo. */
  photo: Pixels;
  image: Project['image'];
  canvas: Canvas;
  adjust: Adjust;
  smoothness: number;
  settings: Settings;
  edits: Edit[];
}

export type ShapesRequest =
  | ({ type: 'generate'; id: number } & GenerateInput)
  | { type: 'edit'; id: number; edit: Edit }
  | { type: 'undo' | 'redo' | 'reset'; id: number };

export interface ShapesResult {
  type: 'result';
  /** The generate request this belongs to. */
  id: number;
  project: Project;
  stage: 'preview' | 'full';
  /** From processing the photo, not from an edit. */
  generated: boolean;
  ms: number;
  canUndo: boolean;
  canRedo: boolean;
  /** Why edits did nothing. */
  skipped: string[];
  /** The cropped photo the shapes were made from. */
  underlay: Pixels;
}

export type ShapesReply =
  | ShapesResult
  | { type: 'progress'; id: number; phase: string }
  | { type: 'error'; id: number; message: string };

interface Current {
  session: Session;
  input: GenerateInput;
  underlay: Pixels;
}

function rgba({ width, height, rgb }: Rgb): Pixels {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < width * height; i++) data.set(rgb.subarray(i * 3, i * 3 + 3), i * 4);
  return { width, height, data };
}

export function createShapesHandler(table: readonly TableRow[], post: (reply: ShapesReply) => void) {
  let current: Current | undefined;

  function reply(
    { session, input, underlay }: Current,
    { id, stage, generated }: Pick<ShapesResult, 'id' | 'stage' | 'generated'>,
    started: number,
    skipped: string[],
  ) {
    const { project } = build(session.model(), input.settings, table, {
      smoothness: input.smoothness,
      image: input.image,
    });
    project.edits = session.edits;
    post({
      type: 'result', id, project, stage, generated, skipped, underlay,
      ms: performance.now() - started,
      canUndo: session.canUndo,
      canRedo: session.canRedo,
    });
  }

  function generate(id: number, input: GenerateInput) {
    const { photo, image, canvas, adjust, settings, edits } = input;
    const started = performance.now();
    for (const [stage, edge] of [['preview', PREVIEW_EDGE], ['full', FULL_EDGE]] as const) {
      post({ type: 'progress', id, phase: stage === 'preview' ? 'Finding shapes…' : 'Refining outlines…' });
      const rgb = prepare(photo, image.crop, image.rotation as Rotation, edge, adjust);
      const session = new Session(segment(rgb, canvas, settings), settings);
      const skipped = session.load(edits);
      const next = { session, input, underlay: rgba(rgb) };
      reply(next, { id, stage, generated: true }, started, skipped);
      current = next;
    }
  }

  return (request: ShapesRequest): void => {
    try {
      if (request.type === 'generate') {
        generate(request.id, request);
        return;
      }
      // Edits apply to the last photo that worked, even if a newer one failed.
      if (!current) {
        post({ type: 'error', id: request.id, message: 'Choose the photo again.' });
        return;
      }
      const started = performance.now();
      let skipped: string | undefined;
      if (request.type === 'edit') skipped = current.session.apply(request.edit).skipped;
      else current.session[request.type]();
      reply(current, { id: request.id, stage: 'full', generated: false }, started, skipped ? [skipped] : []);
    } catch (error) {
      console.error(error);
      post({ type: 'error', id: request.id, message: 'Something went wrong while making the shapes. Try a simpler preset.' });
    }
  };
}
