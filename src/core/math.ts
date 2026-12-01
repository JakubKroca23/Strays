/** Čisté matematické pomocníky — bez závislosti na Three.js, testované. */

export const TAU = Math.PI * 2

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Frame-rate nezavislé vyhlazení. lambda = rychlost přibližování. */
export function damp(a: number, b: number, lambda: number, dt: number): number {
  return lerp(a, b, 1 - Math.exp(-lambda * dt))
}

export function smoothstep(t: number): number {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

/** Posun k cíli maximální rychlostí. */
export function moveTowards(current: number, target: number, maxDelta: number): number {
  const diff = target - current
  if (Math.abs(diff) <= maxDelta) return target
  return current + Math.sign(diff) * maxDelta
}

/** Normalizace úhlu do (-PI, PI]. */
export function wrapAngle(angle: number): number {
  let a = angle % TAU
  if (a > Math.PI) a -= TAU
  else if (a <= -Math.PI) a += TAU
  return a
}

/** Nejkratší interpolace úhlu. */
export function dampAngle(a: number, b: number, lambda: number, dt: number): number {
  const delta = wrapAngle(b - a)
  return a + delta * (1 - Math.exp(-lambda * dt))
}

/** Posun úhlu k cíli maximální úhlovou rychlostí (nejkratší cestou). */
export function turnTowards(current: number, target: number, maxDelta: number): number {
  const delta = wrapAngle(target - current)
  if (Math.abs(delta) <= maxDelta) return current + delta
  return current + Math.sign(delta) * maxDelta
}

export function invLerp(a: number, b: number, v: number): number {
  return a === b ? 0 : clamp((v - a) / (b - a), 0, 1)
}

export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1)
  return 1 - (1 - x) ** 3
}

/** mapování hodnoty z jednoho rozsahu do druhého s clampem */
export function remap(v: number, inMin: number, inMax: number, outMin: number, outMax: number): number {
  return lerp(outMin, outMax, invLerp(inMin, inMax, v))
}

/** rychlost skoku pro danou výšku a gravitaci: v = sqrt(2 g h) */
export function jumpVelocity(height: number, gravity: number): number {
  return Math.sqrt(2 * Math.abs(gravity) * height)
}
