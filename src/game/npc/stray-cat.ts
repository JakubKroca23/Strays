import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { STRAY_CAT } from '../../core/config'
import { wrapAngle } from '../../core/math'
import { CatAnimator } from '../cat/animator'
import { applyCoat, type CoatId, type CoatTextureCache } from './coat'

export interface CatNpcDef {
  id: string
  x: number
  y?: number
  z: number
  yaw: number
  coat: CoatId
  /** poloměr toulání kolem spawnu (m); 0 = jen idle */
  wander?: number
}

/**
 * Nehráčská kočka: stejný mesh jako hráč, jiná srst, bez fyziky a interakce.
 * Idle nebo krátké toulání v kruhu kolem spawnu — nemění win condition ani cestu.
 */
export class StrayCat {
  readonly root: THREE.Group
  readonly id: string
  readonly coat: CoatId

  private readonly animator: CatAnimator
  private readonly homeX: number
  private readonly homeZ: number
  private readonly baseY: number
  private readonly wanderRadius: number
  private readonly yawOffset: number

  private x: number
  private z: number
  private yaw: number
  private targetX: number
  private targetZ: number
  private idleLeft: number
  private walking = false
  private readonly speed = STRAY_CAT.walkSpeed

  private constructor(
    def: CatNpcDef,
    root: THREE.Group,
    animator: CatAnimator,
    yawOffset: number,
  ) {
    this.id = def.id
    this.coat = def.coat
    this.root = root
    this.animator = animator
    this.homeX = def.x
    this.homeZ = def.z
    this.baseY = def.y ?? 0
    this.wanderRadius = Math.max(0, def.wander ?? STRAY_CAT.wanderDefault)
    this.yawOffset = yawOffset
    this.x = def.x
    this.z = def.z
    this.yaw = def.yaw
    this.targetX = def.x
    this.targetZ = def.z
    this.idleLeft = STRAY_CAT.idleMin + (hash01(def.id) * (STRAY_CAT.idleMax - STRAY_CAT.idleMin))
    // Stejně jako hráč: vizuální root na zemi (hráč má kapsli ve výšce pivotu − offset).
    this.root.position.set(this.x, this.baseY, this.z)
    this.root.rotation.y = this.yaw
  }

  static create(
    def: CatNpcDef,
    template: THREE.Object3D,
    clips: THREE.AnimationClip[],
    cache: CoatTextureCache,
    scale: number,
    modelYaw: number,
  ): StrayCat {
    const model = cloneSkinned(template)
    applyCoat(model, def.coat, cache)
    model.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.castShadow = true
      obj.receiveShadow = true
      obj.frustumCulled = true
    })

    const holder = new THREE.Group()
    holder.rotation.y = modelYaw
    holder.scale.setScalar(scale)
    holder.add(model)

    const root = new THREE.Group()
    root.rotation.order = 'YXZ'
    root.add(holder)

    const animator = new CatAnimator(model, clips)
    return new StrayCat(def, root, animator, 0)
  }

  /** Každý snímek. Bez alokací — cíle a stavy jsou pole třídy. */
  update(dt: number): void {
    if (this.wanderRadius <= 0) {
      this.animator.update(dt, 'idle', 0, 0, 0, 0)
      return
    }

    if (!this.walking) {
      this.idleLeft -= dt
      if (this.idleLeft <= 0) this.pickTarget()
      this.root.position.set(this.x, this.baseY, this.z)
      this.root.rotation.y = this.yaw
      this.animator.update(dt, 'idle', 0, 0, 0, 0)
      return
    }

    const dx = this.targetX - this.x
    const dz = this.targetZ - this.z
    const dist = Math.sqrt(dx * dx + dz * dz)
    if (dist < 0.12) {
      this.walking = false
      this.idleLeft = STRAY_CAT.idleMin + hash01(`${this.id}:${this.targetX}`) * (STRAY_CAT.idleMax - STRAY_CAT.idleMin)
      this.animator.update(dt, 'idle', 0, 0, 0, 0)
      return
    }

    const desiredYaw = Math.atan2(dx, dz)
    const yawDelta = wrapAngle(desiredYaw - this.yaw)
    const turn = Math.max(-4.5 * dt, Math.min(4.5 * dt, yawDelta))
    this.yaw += turn

    const step = Math.min(dist, this.speed * dt)
    this.x += Math.sin(this.yaw) * step
    this.z += Math.cos(this.yaw) * step

    this.root.position.set(this.x, this.baseY, this.z)
    this.root.rotation.y = this.yaw + this.yawOffset
    this.animator.update(dt, 'walk', this.speed, turn / Math.max(dt, 1e-4), 0, 0)
  }

  private pickTarget(): void {
    const angle = hash01(`${this.id}:a:${this.idleLeft}`) * Math.PI * 2
    const radius = 0.35 + hash01(`${this.id}:r:${this.x}`) * Math.max(0.2, this.wanderRadius - 0.35)
    this.targetX = this.homeX + Math.sin(angle) * radius
    this.targetZ = this.homeZ + Math.cos(angle) * radius
    this.walking = true
  }
}

/** Stabilní 0..1 z řetězce — bez Math.random, ať je scéna deterministická. */
function hash01(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) / 4294967295
}
