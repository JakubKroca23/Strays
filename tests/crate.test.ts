import { describe, expect, it } from 'vitest'
import { CRATE } from '../src/core/config'
import { crateStartedMoving } from '../src/game/level'

const stepSq = CRATE.pushStep * CRATE.pushStep

describe('crateStartedMoving', () => {
  it('hlásí jen přechod z klidu do pohybu', () => {
    expect(crateStartedMoving(false, stepSq + 1e-8, 0, stepSq)).toBe(true)
    expect(crateStartedMoving(true, stepSq + 1e-8, 0, stepSq)).toBe(false)
  })

  it('ignoruje drobný posun a prodlevu', () => {
    expect(crateStartedMoving(false, stepSq, 0, stepSq)).toBe(false)
    expect(crateStartedMoving(false, stepSq * 4, 0.2, stepSq)).toBe(false)
  })
})
