import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { CAMERA } from '../../core/config'
import { clamp, damp, dampAngle, lerp } from '../../core/math'
import type { Input } from '../../core/input'

/**
 * Third-person kamera: orbit kolem kočky, kolize proti levelu, auto-FOV a shake.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera

  yaw = 0
  pitch = 0.22

  /** násobek citlivosti z nastavení (1 = výchozí) */
  sensitivity = 1

  private currentDistance: number = CAMERA.distance
  private shake = 0
  private shakeTime = 0
  private bvh: MeshBVH | null = null
  private lead = 0
  private restLookTime = 0

  private readonly pivot = new THREE.Vector3()
  private readonly lookTarget = new THREE.Vector3()
  private readonly camDir = new THREE.Vector3()
  private readonly desiredPos = new THREE.Vector3()
  private readonly ray = new THREE.Ray()

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, aspect, 0.05, 220)
    this.camera.rotation.order = 'YXZ'
  }

  setCollisionGeometry(bvh: MeshBVH | null): void {
    this.bvh = bvh
  }

  reset(x: number, y: number, z: number, yaw: number): void {
    this.yaw = yaw
    this.currentDistance = CAMERA.distance
    this.pivot.set(x, y + CAMERA.height, z)
    this.computeCamDir()
    this.camera.position.copy(this.pivot).addScaledVector(this.camDir, this.currentDistance)
    this.camera.fov = CAMERA.fov
    this.camera.updateProjectionMatrix()
    this.aim()
  }

  addShake(amount: number): void {
    this.shake = Math.max(this.shake, amount)
  }

  update(dt: number, input: Input, x: number, y: number, z: number, speed: number, catYaw: number): void {
    const lookMagnitude = Math.abs(input.lookX) + Math.abs(input.lookY)
    this.restLookTime = lookMagnitude > 1 ? 0 : this.restLookTime + dt

    this.yaw -= input.lookX * CAMERA.sensitivity * this.sensitivity
    this.pitch = clamp(
      this.pitch + input.lookY * CAMERA.sensitivity * this.sensitivity,
      CAMERA.minPitch,
      CAMERA.maxPitch,
    )

    // když hráč nic nenatočí a kočka běží, kamera se plynule srovná za ni
    if (speed > 0.8 && this.restLookTime > 1.0) {
      this.yaw = dampAngle(this.yaw, catYaw, 1.9, dt)
    }

    // look-ahead: kamera se dívá kousek dopředu ve směru pohybu
    const targetLead = speed > 0.25 ? Math.min(speed * 0.055, 0.3) : 0
    this.lead = damp(this.lead, targetLead, 5, dt)

    this.pivot.set(
      x - Math.sin(catYaw) * this.lead,
      y + CAMERA.height,
      z - Math.cos(catYaw) * this.lead,
    )
    this.computeCamDir()

    // --- kolize: zkrátit rameno, když je mezi kamerou a kočkou zeď ---
    let targetDist: number = CAMERA.distance
    if (this.bvh) {
      this.ray.origin.copy(this.pivot)
      this.ray.direction.copy(this.camDir)
      const hit = this.bvh.raycastFirst(this.ray)
      if (hit && hit.distance < targetDist) {
        targetDist = Math.max(0.5, hit.distance - CAMERA.collisionRadius)
      }
    }
    const closing = targetDist < this.currentDistance
    this.currentDistance = damp(this.currentDistance, targetDist, closing ? 40 : 9, dt)

    this.desiredPos.copy(this.pivot).addScaledVector(this.camDir, this.currentDistance)
    this.camera.position.copy(this.desiredPos)

    // --- shake ---
    if (this.shake > 0.001) {
      this.shakeTime += dt * 40
      const s = this.shake * this.shake * 0.08
      this.camera.position.x += Math.sin(this.shakeTime * 1.7) * s
      this.camera.position.y += Math.sin(this.shakeTime * 2.3 + 1.1) * s
      this.camera.position.z += Math.sin(this.shakeTime * 1.3 + 2.7) * s
      this.shake = Math.max(0, this.shake - dt * 3.4)
    }

    this.aim()

    // --- fov podle rychlosti ---
    const targetFov = lerp(CAMERA.fov, CAMERA.fovRun, clamp(speed / 6.5, 0, 1))
    const nextFov = damp(this.camera.fov, targetFov, CAMERA.fovLambda, dt)
    if (Math.abs(nextFov - this.camera.fov) > 0.001) {
      this.camera.fov = nextFov
      this.camera.updateProjectionMatrix()
    }
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
  }

  private computeCamDir(): void {
    const cp = Math.cos(this.pitch)
    this.camDir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).normalize()
  }

  private aim(): void {
    this.lookTarget.set(
      this.pivot.x - Math.sin(this.yaw) * CAMERA.lookAhead,
      this.pivot.y + 0.02,
      this.pivot.z - Math.cos(this.yaw) * CAMERA.lookAhead,
    )
    this.camera.lookAt(this.lookTarget)
  }
}
