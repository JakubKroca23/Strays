import { describe, expect, it } from 'vitest'
import {
  clamp,
  damp,
  dampAngle,
  invLerp,
  jumpVelocity,
  lerp,
  moveTowards,
  remap,
  turnTowards,
  wrapAngle,
} from '../src/core/math'

describe('clamp / lerp', () => {
  it('clampuje do rozsahu', () => {
    expect(clamp(5, 0, 1)).toBe(1)
    expect(clamp(-5, 0, 1)).toBe(0)
    expect(clamp(0.5, 0, 1)).toBe(0.5)
  })

  it('lerpuje', () => {
    expect(lerp(0, 10, 0.5)).toBe(5)
    expect(lerp(2, 4, 0)).toBe(2)
    expect(lerp(2, 4, 1)).toBe(4)
  })
})

describe('damp', () => {
  it('se blíží cíli a nikdy nepřestřelí', () => {
    let v = 0
    for (let i = 0; i < 120; i++) v = damp(v, 10, 10, 1 / 60)
    expect(v).toBeGreaterThan(9.9)
    expect(v).toBeLessThanOrEqual(10)
  })

  it('je nezávislý na velikosti kroku (přibližně)', () => {
    const a = damp(damp(0, 1, 5, 1 / 120), 1, 5, 1 / 120)
    const b = damp(0, 1, 5, 1 / 60)
    expect(Math.abs(a - b)).toBeLessThan(0.001)
  })
})

describe('wrapAngle', () => {
  it('normalizuje do (-PI, PI]', () => {
    expect(wrapAngle(0)).toBeCloseTo(0)
    expect(wrapAngle(Math.PI * 2)).toBeCloseTo(0)
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI)
    expect(wrapAngle(-Math.PI * 1.5)).toBeCloseTo(Math.PI * 0.5)
  })
})

describe('turnTowards', () => {
  it('otočí nejkratší cestou', () => {
    const result = turnTowards(Math.PI * 0.9, -Math.PI * 0.9, 0.1)
    expect(result).toBeGreaterThan(Math.PI * 0.9)
  })

  it('nepřestřelí cíl', () => {
    expect(turnTowards(0, 0.05, 1)).toBeCloseTo(0.05)
  })
})

describe('dampAngle', () => {
  it('jde přes hranici PI', () => {
    const result = dampAngle(Math.PI * 0.95, -Math.PI * 0.95, 10, 0.1)
    expect(Math.abs(wrapAngle(result))).toBeGreaterThan(Math.PI * 0.9)
  })
})

describe('moveTowards', () => {
  it('se zastaví přesně na cíli', () => {
    expect(moveTowards(0, 1, 2)).toBe(1)
    expect(moveTowards(0, 1, 0.25)).toBe(0.25)
    expect(moveTowards(1, 0, 0.25)).toBe(0.75)
  })
})

describe('pomocné', () => {
  it('invLerp a remap', () => {
    expect(invLerp(0, 10, 5)).toBe(0.5)
    expect(invLerp(0, 10, 20)).toBe(1)
    expect(remap(5, 0, 10, 100, 200)).toBe(150)
  })

  it('jumpVelocity dá požadovanou výšku', () => {
    const g = 22
    const v = jumpVelocity(0.95, g)
    const maxHeight = (v * v) / (2 * g)
    expect(maxHeight).toBeCloseTo(0.95)
  })
})
