/** Hue 0-360, saturation 0-100, lightness 0-100, whole numbers. */
export type Hsl = [number, number, number];

/** Lowercase #rrggbb from what a person might type, or null. */
export function parseHex(text: string): string | null {
  const digits = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim())?.[1]?.toLowerCase();
  if (!digits) return null;
  return `#${digits.length === 3 ? digits.replace(/./g, '$&$&') : digits}`;
}

export function hslToHex([hue, saturation, lightness]: Hsl): string {
  const l = lightness / 100;
  const a = (saturation / 100) * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Expects #rrggbb, as parseHex returns. */
export function hexToHsl(hex: string): Hsl {
  const channel = (start: number) => parseInt(hex.slice(start, start + 2), 16) / 255;
  const [r, g, b] = [channel(1), channel(3), channel(5)];
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  const l = max - range / 2;
  if (range === 0) return [0, 0, Math.round(l * 100)];
  const s = range / (1 - Math.abs(2 * l - 1));
  const sixth =
    max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return [Math.round(sixth * 60) % 360, Math.round(s * 100), Math.round(l * 100)];
}
