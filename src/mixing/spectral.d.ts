// Only the default import works in both Node and the browser build.
declare module 'spectral.js' {
  export class Color {
    constructor(value: string | number[]);
    tintingStrength: number;
    readonly OKLab: [number, number, number];
    readonly XYZ: [number, number, number];
    /** Uppercase hex. */
    toString(): string;
  }
  const spectral: { Color: typeof Color; mix(...colors: [Color, number][]): Color };
  export default spectral;
}
