import * as THREE from 'three'
import * as RAPIER from '@dimforge/rapier3d-compat'
import { COLORS } from '../../core/config'
import type { TarpDef } from '../level'
import type { Interactable } from './system'

const SCRATCHES_TO_TEAR = 3
const FALL_TIME = 1.1

export interface TarpOptions {
  prompt: string
  onScratch: () => void
  onTorn: () => void
}

/**
 * Plachta přes průchod z uličky na trh. Drží statický collider, dokud ji
 * kočka třikrát nerozškrábe; pak se collider odstraní a plachta spadne.
 * Tohle je první interakce ve hře — učí „E“ bez textového tutoriálu.
 */
export class TarpGate {
  readonly item: Interactable

  private readonly world: RAPIER.World
  private readonly pivot: THREE.Group
  private readonly cloth: THREE.Mesh
  private readonly tears: THREE.Mesh[] = []
  private readonly body: RAPIER.RigidBody
  private readonly onScratch: () => void
  private readonly onTorn: () => void
  private scratches = 0
  private fallTimer = -1

  constructor(world: RAPIER.World, scene: THREE.Scene, def: TarpDef, options: TarpOptions) {
    this.world = world
    this.onScratch = options.onScratch
    this.onTorn = options.onTorn

    const pivot = new THREE.Group()
    pivot.position.set(def.x, def.h + 0.02, def.z)

    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(def.w, def.h),
      new THREE.MeshStandardMaterial({
        color: COLORS.tarp,
        roughness: 0.96,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
    )
    cloth.position.y = -def.h / 2
    cloth.castShadow = true
    cloth.receiveShadow = true
    pivot.add(cloth)

    // švy a spodní lem — plachta musí číst jako látka, ne jako zeď
    const seamMaterial = new THREE.MeshStandardMaterial({
      color: COLORS.tarpSeam,
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
    for (const seamY of [-0.2, 0.22]) {
      const seam = new THREE.Mesh(new THREE.PlaneGeometry(def.w, 0.055), seamMaterial)
      seam.position.set(0, seamY * def.h, 0.014)
      cloth.add(seam)
    }
    const hem = new THREE.Mesh(new THREE.PlaneGeometry(def.w, 0.14), seamMaterial)
    hem.position.set(0, -def.h / 2 + 0.07, 0.014)
    cloth.add(hem)

    const tearMaterial = new THREE.MeshBasicMaterial({ color: COLORS.tear, side: THREE.DoubleSide })
    const tearLayout = [
      { x: -def.w * 0.28, y: -def.h * 0.1, w: 0.12, h: def.h * 0.42 },
      { x: def.w * 0.06, y: def.h * 0.22, w: 0.16, h: def.h * 0.55 },
      { x: def.w * 0.3, y: -def.h * 0.3, w: 0.1, h: def.h * 0.35 },
    ]
    for (const t of tearLayout) {
      const tear = new THREE.Mesh(new THREE.PlaneGeometry(t.w, t.h), tearMaterial)
      tear.position.set(t.x, t.y, 0.012)
      tear.visible = false
      cloth.add(tear)
      this.tears.push(tear)
    }

    scene.add(pivot)

    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(def.x, def.h / 2 + 0.02, def.z),
    )
    world.createCollider(RAPIER.ColliderDesc.cuboid(def.w / 2, def.h / 2, 0.05), body)

    this.pivot = pivot
    this.cloth = cloth
    this.body = body

    this.item = {
      id: 'tarp',
      x: def.x,
      y: 0.4,
      z: def.z,
      radius: 1.7,
      height: 2.4,
      prompt: options.prompt,
      enabled: true,
      hearing: 0,
      interact: () => this.scratch(),
    }
  }

  private scratch(): void {
    if (this.fallTimer >= 0) return
    this.scratches++
    this.onScratch()

    const tear = this.tears[this.scratches - 1]
    if (tear) tear.visible = true

    if (this.scratches < SCRATCHES_TO_TEAR) {
      // plachta se rozhoupe, aby bylo vidět, že se něco děje
      this.cloth.rotation.z = (this.scratches % 2 === 0 ? 1 : -1) * 0.012
      return
    }

    this.item.enabled = false
    this.cloth.rotation.z = 0
    this.world.removeRigidBody(this.body)
    this.fallTimer = 0
    this.onTorn()
  }

  /** Tiché otevření při načtení uložené hry — bez animace a zvuku. */
  openSilently(): void {
    if (!this.item.enabled) return
    this.scratches = SCRATCHES_TO_TEAR
    for (const tear of this.tears) tear.visible = true
    this.item.enabled = false
    this.world.removeRigidBody(this.body)
    this.pivot.visible = false
    this.fallTimer = -1
  }

  /** Animace pádu. Volá se každý snímek; po dopadu se schová. */
  update(dt: number): void {
    if (this.fallTimer < 0) return
    this.fallTimer += dt
    const k = Math.min(1, this.fallTimer / FALL_TIME)
    this.pivot.rotation.x = (Math.PI / 2) * k * k
    if (k >= 1) {
      this.pivot.visible = false
      this.fallTimer = -1
    }
  }
}
