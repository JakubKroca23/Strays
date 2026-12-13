import { describe, expect, it } from 'vitest'
import { TOUCH } from '../src/core/config'
import { stickAxes } from '../src/core/touch'

describe('stickAxes', () => {
  it('je v klidu uvnitř mrtvé zóny', () => {
    const still = stickAxes(0, 0, TOUCH.stickRadius, TOUCH.deadzone)
    expect(still.x).toBe(0)
    expect(still.y).toBe(0)

    const inner = stickAxes(2, -2, TOUCH.stickRadius, TOUCH.deadzone)
    expect(inner.x).toBe(0)
    expect(inner.y).toBe(0)
  })

  it('prst nahoru je pohyb dopředu', () => {
    const v = stickAxes(0, -TOUCH.stickRadius, TOUCH.stickRadius, TOUCH.deadzone)
    expect(v.x).toBeCloseTo(0, 5)
    expect(v.y).toBeCloseTo(1, 5)
  })

  it('ořezává vychýlení na poloměr', () => {
    const v = stickAxes(200, 0, TOUCH.stickRadius, TOUCH.deadzone)
    expect(v.x).toBeCloseTo(1, 5)
    expect(v.y).toBeCloseTo(0, 5)
  })

  it('za mrtvou zónou nabíhá od nuly', () => {
    const radius = TOUCH.stickRadius
    const dead = TOUCH.deadzone
    const edge = stickAxes(radius * dead, 0, radius, dead)
    expect(edge.x).toBeCloseTo(0, 5)

    const mid = stickAxes(radius * ((1 + dead) / 2), 0, radius, dead)
    expect(mid.x).toBeCloseTo(0.5, 5)
  })

  it('na plné diagonále drží jednotkovou délku', () => {
    const v = stickAxes(80, -80, TOUCH.stickRadius, TOUCH.deadzone)
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1, 5)
    expect(v.x).toBeGreaterThan(0)
    expect(v.y).toBeGreaterThan(0)
  })
})