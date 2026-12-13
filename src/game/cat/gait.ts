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

/** Frekvence krokového cyklu (Hz) podle převládajícího gaitu. */
export function gaitRate(weights: GaitWeights): number {
  return weights.walk * 1.35 + weights.trot * 2.35 + weights.run * 3.8
}
