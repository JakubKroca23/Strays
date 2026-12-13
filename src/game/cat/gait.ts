/**
 * Váhy chůzových cyklů podle rychlosti. Čistá matematika bez Three.js —
 * díky tomu jde testovat a animátor nemusí mít žádné prahy ani prudké přepnutí.
 */

export interface GaitWeights {
  idle: number
  walk: number
  trot: number
  run: number
}

/**
 * Očekávaná dráha tlapky za cyklus (m) po IK bake v `tools/ginger_ik.mjs`
 * (2 × strideAmp + 2 × rootAmp). Animátor podle toho ladí frekvenci vůči
 * světové rychlosti — kratší dosah rigu pořád nestačí na 1–7 m/s beze skluzů.
 */
export const GAIT_STRIDE = {
  walk: 0.207,
  trot: 0.223,
  run: 0.23,
} as const

/** Vizuálně snesitelná frekvence (Hz) — horní strop při matchování rychlosti. */
const GAIT_RATE_VISUAL = {
  walk: 2.4,
  trot: 3.2,
  run: 4.2,
} as const

function smoothstep(a: number, b: number, x: number): number {
  if (a === b) return x < a ? 0 : 1
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

/** Plynulé váhy čtyř klipů; součet je vždy 1. */
export function gaitWeights(
  speed: number,
  out: GaitWeights = { idle: 0, walk: 0, trot: 0, run: 0 },
): GaitWeights {
  const moving = smoothstep(0.05, 0.55, speed)
  const trotting = smoothstep(1.9, 2.7, speed)
  const running = smoothstep(3.9, 5.1, speed)
  out.idle = 1 - moving
  out.walk = moving * (1 - trotting)
  out.trot = trotting * (1 - running)
  out.run = running
  return out
}

/**
 * Frekvence krokového cyklu (Hz). Snaží se držet `speed ≈ stride × rate`,
 * ale frekvenci omezí vizuální strop (nohy by jinak jen blikaly).
 */
export function gaitRate(weights: GaitWeights, speed = 0): number {
  const moving = weights.walk + weights.trot + weights.run
  if (moving < 1e-4) return 0.9

  const stride =
    (weights.walk * GAIT_STRIDE.walk +
      weights.trot * GAIT_STRIDE.trot +
      weights.run * GAIT_STRIDE.run) /
    moving
  const visual =
    (weights.walk * GAIT_RATE_VISUAL.walk +
      weights.trot * GAIT_RATE_VISUAL.trot +
      weights.run * GAIT_RATE_VISUAL.run) /
    moving

  const matched = stride > 1e-4 ? speed / stride : visual
  // dovolíme jít nad vizuál, ať se skluz zmenší; ne pod ~85 % vizuálu při pohybu
  const lo = visual * 0.85
  const hi = visual * 1.45
  return Math.min(hi, Math.max(lo, matched))
}
