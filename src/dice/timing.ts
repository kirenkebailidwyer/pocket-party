/** Off uses the flat tumble. Three.js and cannon-es stay unloaded until this is true. */
export const DICE_3D = false;

export const THROW_MS = 2200;

export type Flick = { x: number; y: number; seed: number };

export type TossFrame = {
  p: [number, number, number];
  q: [number, number, number, number];
};
