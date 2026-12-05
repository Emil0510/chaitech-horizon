export const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);

export const clamp01 = (v: number): number => clamp(v, 0, 1);

/** Wrap an angle to (-PI, PI]. */
export function wrapAngle(a: number): number {
  const TWO_PI = Math.PI * 2;
  let r = a % TWO_PI;
  if (r <= -Math.PI) r += TWO_PI;
  else if (r > Math.PI) r -= TWO_PI;
  return r;
}

/** Heading (radians, see types.ts) that points along direction (dx, dz). */
export const headingFromDir = (dx: number, dz: number): number => Math.atan2(dx, dz);

/** Positive modulo. */
export const mod = (a: number, n: number): number => ((a % n) + n) % n;
