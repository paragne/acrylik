import type { Pixels } from '../shapes/types';

const LONG_EDGE = 2000;

export interface Decoded {
  width: number;
  height: number;
  /** Pixels at the requested size. */
  read(width: number, height: number): Pixels;
}
export type Decoder = (file: File) => Promise<Decoded>;

export function scaledSize(width: number, height: number, max = LONG_EDGE): [number, number] {
  const scale = Math.min(1, max / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/** The browser's own decoder, turned upright from the photo's metadata. */
const decodeInBrowser: Decoder = async file => {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  return {
    width: bitmap.width,
    height: bitmap.height,
    read(width, height) {
      const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();
      return { width, height, data: context.getImageData(0, 0, width, height).data };
    },
  };
};

export async function loadPhoto(file: File, decode: Decoder = decodeInBrowser): Promise<Pixels> {
  try {
    const image = await decode(file);
    return image.read(...scaledSize(image.width, image.height));
  } catch (cause) {
    const heic = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
    throw new Error(
      heic
        ? 'This browser cannot open HEIC photos. Save it as a JPG and choose that.'
        : 'This file could not be read. Choose a JPG, PNG or WebP photo.',
      { cause },
    );
  }
}
