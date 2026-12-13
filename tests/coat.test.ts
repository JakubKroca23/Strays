import { describe, expect, it } from 'vitest'
import { isCoatId, remapCoatImageData, remapCoatPixel, type CoatId } from '../src/game/npc/coat'

describe('isCoatId', () => {
  it('přijme známé srsti', () => {
    expect(isCoatId('black')).toBe(true)
    expect(isCoatId('calico')).toBe(true)
    expect(isCoatId('ginger')).toBe(false)
    expect(isCoatId(1)).toBe(false)
  })
})

describe('remapCoatPixel', () => {
  const bright = { r: 210, g: 140, b: 60 }
  const out = { r: 0, g: 0, b: 0 }

  it('black je výrazně tmavší než ginger', () => {
    remapCoatPixel(bright.r, bright.g, bright.b, 0, 0, 'black', out)
    expect(out.r + out.g + out.b).toBeLessThan(120)
  })

  it('white je světlejší než grey', () => {
    const grey = { r: 0, g: 0, b: 0 }
    const white = { r: 0, g: 0, b: 0 }
    remapCoatPixel(bright.r, bright.g, bright.b, 0, 0, 'grey', grey)
    remapCoatPixel(bright.r, bright.g, bright.b, 0, 0, 'white', white)
    expect(white.r + white.g + white.b).toBeGreaterThan(grey.r + grey.g + grey.b)
  })

  it('calico dává různé skvrny na různých buňkách', () => {
    const a = { r: 0, g: 0, b: 0 }
    const b = { r: 0, g: 0, b: 0 }
    remapCoatPixel(bright.r, bright.g, bright.b, 0, 0, 'calico', a)
    remapCoatPixel(bright.r, bright.g, bright.b, 64, 0, 'calico', b)
    expect(a.r !== b.r || a.g !== b.g || a.b !== b.b).toBe(true)
  })

  it('tabby je tlumenější než ginger vstup (ne čistá oranž)', () => {
    remapCoatPixel(bright.r, bright.g, bright.b, 0, 0, 'tabby', out)
    expect(out.r).toBeLessThan(bright.r)
    expect(Math.abs(out.r - out.g)).toBeLessThan(40)
  })
})

describe('remapCoatImageData', () => {
  it('přepíše albedo a nechá alpha', () => {
    const width = 2
    const data = new Uint8ClampedArray([200, 120, 40, 255, 180, 100, 50, 200])
    remapCoatImageData(data, width, 'grey' satisfies CoatId)
    expect(data[3]).toBe(255)
    expect(data[7]).toBe(200)
    expect(data[0]).not.toBe(200)
  })
})
