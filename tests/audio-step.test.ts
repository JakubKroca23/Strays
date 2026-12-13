import { describe, expect, it } from 'vitest'
import { stepPlayback } from '../src/core/audio'
import { AUDIO } from '../src/core/config'

describe('stepPlayback', () => {
  it('drží kroky pod meowem i při plné intenzitě', () => {
    const full = stepPlayback(1, 'stone', () => 0.5)
    expect(full.gain).toBeLessThan(AUDIO.meow)
    expect(full.gain).toBeCloseTo(
      AUDIO.step.stone * (AUDIO.stepIntensityMin + AUDIO.stepIntensitySpan),
      5,
    )
  })

  it('metal je tišší než stone při stejné intenzitě', () => {
    const stone = stepPlayback(0.7, 'stone', () => 0.5)
    const metal = stepPlayback(0.7, 'metal', () => 0.5)
    const wood = stepPlayback(0.7, 'wood', () => 0.5)
    expect(metal.gain).toBeLessThan(stone.gain)
    expect(wood.gain).toBeLessThan(stone.gain)
    expect(wood.gain).toBeGreaterThan(metal.gain)
  })

  it('rate jitter zůstává kolem 1', () => {
    const lo = stepPlayback(0.5, 'wood', () => 0)
    const hi = stepPlayback(0.5, 'wood', () => 1)
    expect(lo.rate).toBeCloseTo(1 - AUDIO.stepRateJitter, 5)
    expect(hi.rate).toBeCloseTo(1 + AUDIO.stepRateJitter, 5)
  })

  it('nulová intenzita není úplně ticho', () => {
    const soft = stepPlayback(0, 'stone', () => 0.5)
    expect(soft.gain).toBeGreaterThan(0)
    expect(soft.gain).toBeCloseTo(AUDIO.step.stone * AUDIO.stepIntensityMin, 5)
  })
})
