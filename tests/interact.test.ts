import { describe, expect, it } from 'vitest'
import { chooseTarget, InteractSystem, type Interactable } from '../src/game/interact/system'

function makeItem(overrides: Partial<Interactable> & { id: string; x: number; z: number }): Interactable {
  return {
    id: overrides.id,
    x: overrides.x,
    y: overrides.y ?? 0.3,
    z: overrides.z,
    radius: overrides.radius ?? 2,
    height: overrides.height ?? 1.2,
    prompt: overrides.prompt ?? 'E',
    enabled: overrides.enabled ?? true,
    hearing: overrides.hearing ?? 0,
    interact: overrides.interact ?? (() => undefined),
    onMeow: overrides.onMeow,
  }
}

describe('chooseTarget', () => {
  it('vybere nejbližší objekt v dosahu', () => {
    const far = makeItem({ id: 'far', x: 0, z: -1.8 })
    const near = makeItem({ id: 'near', x: 0, z: -0.5 })
    expect(chooseTarget([far, near], 0, 0.3, 0)?.id).toBe('near')
  })

  it('ignoruje objekty mimo vodorovný dosah', () => {
    const item = makeItem({ id: 'tarp', x: 0, z: 0, radius: 1.7 })
    expect(chooseTarget([item], 0, 0.3, 3)).toBeNull()
    expect(chooseTarget([item], 0, 0.3, 1.6)?.id).toBe('tarp')
  })

  it('respektuje svislou toleranci (kočka na střeše nemluví s robotem)', () => {
    const robot = makeItem({ id: 'vendor', x: 0, z: 0, y: 0.7, height: 1.7 })
    expect(chooseTarget([robot], 0, 0.3, 0.5)?.id).toBe('vendor')
    expect(chooseTarget([robot], 0, 3.3, 0.5)).toBeNull()
  })

  it('přeskočí vypnutý objekt', () => {
    const torn = makeItem({ id: 'tarp', x: 0, z: 0, enabled: false })
    expect(chooseTarget([torn], 0, 0.3, 0)).toBeNull()
  })
})

describe('InteractSystem', () => {
  it('provede interakci jen s aktuálním cílem', () => {
    const system = new InteractSystem()
    let tarpHits = 0
    let vendorHits = 0
    const tarp = makeItem({ id: 'tarp', x: 0, z: 0, interact: () => tarpHits++ })
    const vendor = makeItem({ id: 'vendor', x: 5, z: 0, interact: () => vendorHits++ })
    system.add(tarp)
    system.add(vendor)

    system.update(0, 0.3, 0.4)
    expect(system.prompt).toBe('E')
    expect(system.tryInteract()).toBe(true)
    expect(tarpHits).toBe(1)
    expect(vendorHits).toBe(0)

    system.update(10, 0.3, 10)
    expect(system.prompt).toBeNull()
    expect(system.tryInteract()).toBe(false)
  })

  it('mňau slyší jen objekty v dosahu sluchu', () => {
    const system = new InteractSystem()
    let nearHeard = 0
    let farHeard = 0
    system.add(
      makeItem({ id: 'near', x: 0, z: 0, hearing: 9, onMeow: () => nearHeard++ }),
    )
    system.add(
      makeItem({ id: 'far', x: 20, z: 0, hearing: 9, onMeow: () => farHeard++ }),
    )
    system.add(makeItem({ id: 'deaf', x: 0.5, z: 0, hearing: 0 }))

    expect(system.meow(0, 0.3, 1)).toBe(1)
    expect(nearHeard).toBe(1)
    expect(farHeard).toBe(0)
  })

  it('vypnutý objekt nereaguje na mňau', () => {
    const system = new InteractSystem()
    let heard = 0
    const torn = makeItem({
      id: 'tarp',
      x: 0,
      z: 0,
      enabled: false,
      hearing: 9,
      onMeow: () => heard++,
    })
    system.add(torn)
    expect(system.meow(0, 0.3, 0)).toBe(0)
    expect(heard).toBe(0)
  })
})
