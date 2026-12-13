import { describe, expect, it } from 'vitest'
import { gaitRate, gaitWeights } from '../src/game/cat/gait'

describe('gaitWeights', () => {
  it('stojící kočka je čisté idle', () => {
    const w = gaitWeights(0)
    expect(w.idle).toBeCloseTo(1, 5)
    expect(w.walk).toBeCloseTo(0, 5)
  })

  it('chůze, klus a cval mají své pásmo', () => {
    expect(gaitWeights(1.2).walk).toBeCloseTo(1, 5)
    expect(gaitWeights(2.8).trot).toBeCloseTo(1, 5)
    expect(gaitWeights(5.5).run).toBeCloseTo(1, 5)
  })

  it('váhy jsou vždy nezáporné a jejich součet je 1', () => {
    for (let speed = 0; speed <= 7; speed += 0.05) {
      const w = gaitWeights(speed)
      expect(w.idle).toBeGreaterThanOrEqual(0)
      expect(w.walk).toBeGreaterThanOrEqual(0)
      expect(w.trot).toBeGreaterThanOrEqual(0)
      expect(w.run).toBeGreaterThanOrEqual(0)
      expect(w.idle + w.walk + w.trot + w.run).toBeCloseTo(1, 5)
    }
  })

  it('přechody jsou plynulé (žádný skok váhy)', () => {
    let prev = gaitWeights(0)
    for (let speed = 0.01; speed <= 7; speed += 0.01) {
      const w = gaitWeights(speed)
      const delta =
        Math.abs(w.idle - prev.idle) +
        Math.abs(w.walk - prev.walk) +
        Math.abs(w.trot - prev.trot) +
        Math.abs(w.run - prev.run)
      expect(delta).toBeLessThan(0.06)
      prev = w
    }
  })

  it('frekvence roste s gaitem', () => {
    expect(gaitRate(gaitWeights(1.2), 1.2)).toBeLessThan(gaitRate(gaitWeights(2.8), 2.8))
    expect(gaitRate(gaitWeights(2.8), 2.8)).toBeLessThan(gaitRate(gaitWeights(5.5), 5.5))
  })

  it('frekvence se snaží krýt rychlost vůči stride (se stropem)', () => {
    const walk = gaitRate(gaitWeights(1.2), 1.2)
    expect(walk).toBeGreaterThan(2.0)
    expect(walk).toBeLessThan(3.6)
    const run = gaitRate(gaitWeights(5.5), 5.5)
    expect(run).toBeGreaterThan(3.5)
    expect(run).toBeLessThan(6.2)
  })
})
