import { beforeAll, describe, expect, it } from 'vitest'
import * as RAPIER from '@dimforge/rapier3d-compat'
import { CatController } from '../src/game/cat/controller'
import type { Input } from '../src/core/input'
import { PHYSICS } from '../src/core/config'

beforeAll(async () => {
  await RAPIER.init()
})

function makeWorld(): RAPIER.World {
  const world = new RAPIER.World({ x: 0, y: PHYSICS.gravity, z: 0 })
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0))
  world.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50), ground)
  return world
}

function makeInput(overrides: Partial<Record<string, unknown>> = {}): Input {
  return {
    forward: 0,
    strafe: 0,
    lookX: 0,
    lookY: 0,
    sprint: false,
    walk: false,
    jumpHeld: false,
    jumpPressed: false,
    interactPressed: false,
    meowPressed: false,
    pausePressed: false,
    consumeInteract: () => false,
    consumeMeow: () => false,
    ...overrides,
  } as unknown as Input
}

function step(world: RAPIER.World, cat: CatController, input: Input, frames: number, dt = PHYSICS.step): void {
  for (let i = 0; i < frames; i++) {
    cat.fixedUpdate(dt, input, 0, false)
    world.step()
  }
}

describe('CatController', () => {
  it('stojí na zemi ve spawnu', () => {
    const world = makeWorld()
    const cat = new CatController(world, { x: 0, y: 0.3, z: 0 })
    step(world, cat, makeInput(), 30)
    expect(cat.grounded).toBe(true)
    expect(cat.y).toBeGreaterThan(0.15)
    expect(cat.y).toBeLessThan(0.35)
    expect(cat.motion).toBe('idle')
  })

  it('rozjede se dopředu a zrychlí', () => {
    const world = makeWorld()
    const cat = new CatController(world, { x: 0, y: 0.3, z: 0 })
    const input = makeInput({ forward: 1 })
    step(world, cat, input, 10)
    step(world, cat, input, 60)

    expect(cat.z).toBeLessThan(-2)
    expect(cat.speed).toBeGreaterThan(2)
    expect(cat.motion).not.toBe('idle')
  })

  it('sprint je rychlejší než klus', () => {
    const world = makeWorld()
    const cat = new CatController(world, { x: 0, y: 0.3, z: 0 })
    const input = makeInput({ forward: 1, sprint: true })
    step(world, cat, input, 90)
    expect(cat.speed).toBeGreaterThan(5.5)
    expect(cat.motion).toBe('run')
  })

  it('skočí a zase dopadne', () => {
    const world = makeWorld()
    const cat = new CatController(world, { x: 0, y: 0.3, z: 0 })
    step(world, cat, makeInput(), 20)
    const groundY = cat.y

    const jumpInput = makeInput({ jumpPressed: true, jumpHeld: true })
    step(world, cat, jumpInput, 1)
    const afterPress = makeInput({ jumpHeld: true })
    step(world, cat, afterPress, 12)

    expect(cat.y).toBeGreaterThan(groundY + 0.3)
    expect(cat.grounded).toBe(false)
    expect(cat.motion).toBe('air')

    step(world, cat, afterPress, 90)
    expect(cat.grounded).toBe(true)
    expect(cat.y).toBeCloseTo(groundY, 1)
  })

  it('respektuje coyote time po opuštění hrany', () => {
    const world = makeWorld()
    const cat = new CatController(world, { x: 0, y: 0.3, z: 0 })
    step(world, cat, makeInput(), 30)

    // simulace: kočka je ve vzduchu, ale ještě může skočit
    cat.grounded = false
    const input = makeInput({ jumpPressed: true, jumpHeld: true })
    cat.fixedUpdate(PHYSICS.step, input, 0, false)
    expect(cat.velY).toBeGreaterThan(0)
  })

  it('neprojde zdí', () => {
    const world = makeWorld()
    const wall = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 1, -4))
    world.createCollider(RAPIER.ColliderDesc.cuboid(3, 1, 0.3), wall)

    const cat = new CatController(world, { x: 0, y: 0.3, z: 0 })
    step(world, cat, makeInput({ forward: 1 }), 180)

    expect(cat.z).toBeGreaterThan(-3.6)
  })
})
