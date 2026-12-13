import RAPIER from '@dimforge/rapier3d-compat'
import { CAT, PHYSICS } from '../../core/config'
import { clamp, jumpVelocity, lerp, moveTowards, turnTowards, wrapAngle } from '../../core/math'
import type { Input } from '../../core/input'

export type CatMotion = 'idle' | 'walk' | 'trot' | 'run' | 'air'

/**
 * Kinematický kočičí controller nad Rapierem.
 * Drží vlastní stav (pozici, yaw, rychlosti) a je čistě numerický —
 * render si stav jen čte, takže jde testovat bez WebGL.
 */
export class CatController {
  readonly body: RAPIER.RigidBody
  readonly collider: RAPIER.Collider
  private readonly charCtrl: RAPIER.KinematicCharacterController

  /** aktuální pozice těžiště */
  x = 0
  y = 0
  z = 0
  /** pozice v předchozím kroku pro interpolaci renderu */
  prevX = 0
  prevY = 0
  prevZ = 0

  yaw = 0
  prevYaw = 0

  speed = 0
  velY = 0
  /** úhlová rychlost otáčení (rad/s) — pro náklon modelu v zatáčce */
  yawRate = 0
  grounded = true
  motion: CatMotion = 'idle'

  /** síla dopadu pro juice (0 = žádný) */
  landingImpact = 0
  /** čas od posledního skoku (pro animaci) */
  airTime = 0
  jumpCount = 0

  private coyote = 0
  private jumpBuffer = 0
  private wasGrounded = true
  private targetSpeed = 0
  private desiredYaw = 0

  /** scratch — žádné alokace ve smyčce */
  private readonly desired = { x: 0, y: 0, z: 0 }

  constructor(world: RAPIER.World, spawn: { x: number; y: number; z: number }, yaw = 0) {
    this.x = this.prevX = spawn.x
    this.y = this.prevY = spawn.y
    this.z = this.prevZ = spawn.z
    this.yaw = this.prevYaw = yaw
    this.desiredYaw = yaw

    const halfCylinder = Math.max(0.01, (CAT.height - CAT.radius * 2) / 2)
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z),
    )
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(halfCylinder, CAT.radius).setFriction(0.4),
      this.body,
    )

    this.charCtrl = world.createCharacterController(0.02)
    this.charCtrl.setUp({ x: 0, y: 1, z: 0 })
    this.charCtrl.enableAutostep(CAT.stepHeight, 0.12, true)
    this.charCtrl.enableSnapToGround(CAT.snapToGround)
    this.charCtrl.setMaxSlopeClimbAngle(CAT.maxSlope)
    this.charCtrl.setMinSlopeSlideAngle(CAT.minSlide)
    this.charCtrl.setApplyImpulsesToDynamicBodies(true)
    this.charCtrl.setCharacterMass(CAT.mass)
  }

  /** Interpolovaná poloha pro render (alpha 0..1 mezi dvěma fyzikálními kroky). */
  renderPosition(alpha: number, out: { x: number; y: number; z: number }): void {
    out.x = lerp(this.prevX, this.x, alpha)
    out.y = lerp(this.prevY, this.y, alpha)
    out.z = lerp(this.prevZ, this.z, alpha)
  }

  renderYaw(alpha: number): number {
    return this.prevYaw + wrapAngle(this.yaw - this.prevYaw) * alpha
  }

  /** Jeden fixní krok. Volá se před world.step(). */
  fixedUpdate(dt: number, input: Input, cameraYaw: number, walkModifier: boolean): void {
    this.prevX = this.x
    this.prevY = this.y
    this.prevZ = this.z
    this.prevYaw = this.yaw

    // --- vstup → směr v prostoru kamery ---
    const hasInput = Math.hypot(input.forward, input.strafe) > 0.05
    const sinYaw = Math.sin(cameraYaw)
    const cosYaw = Math.cos(cameraYaw)
    // dopředu = (−sin, 0, −cos), doprava = (cos, 0, −sin)
    const dirX = -sinYaw * input.forward + cosYaw * input.strafe
    const dirZ = -cosYaw * input.forward - sinYaw * input.strafe
    const dirLen = Math.hypot(dirX, dirZ)

    const magnitude = clamp(Math.hypot(input.forward, input.strafe), 0, 1)

    if (dirLen > 0.001) {
      const nx = dirX / dirLen
      const nz = dirZ / dirLen
      this.desiredYaw = Math.atan2(-nx, -nz)

      const base = lerp(CAT.speed.walk, CAT.speed.trot, magnitude)
      this.targetSpeed = input.sprint ? CAT.speed.sprint : walkModifier ? CAT.speed.walk : base
    } else {
      this.targetSpeed = 0
    }

    // --- otáčení ---
    const turnRate = lerp(CAT.turnRateSlow, CAT.turnRateFast, clamp(this.speed / CAT.speed.run, 0, 1))
    const angleToTarget = Math.abs(wrapAngle(this.desiredYaw - this.yaw))
    const turningInPlace = hasInput && this.speed < 0.6 && angleToTarget > CAT.turnInPlaceAngle
    const yawBefore = this.yaw
    this.yaw = turnTowards(this.yaw, this.desiredYaw, turnRate * dt)
    this.yawRate = wrapAngle(this.yaw - yawBefore) / Math.max(dt, 1e-5)

    // --- rychlost ---
    if (turningInPlace) {
      this.speed = moveTowards(this.speed, 0, CAT.decel * dt)
    } else {
      const accel = this.targetSpeed > this.speed ? CAT.accel : CAT.decel
      const airFactor = this.grounded ? 1 : CAT.airControl
      this.speed = moveTowards(this.speed, this.targetSpeed, accel * airFactor * dt)
    }

    // --- skok ---
    if (input.jumpPressed) this.jumpBuffer = CAT.jumpBufferTime
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt)
    this.coyote = this.grounded ? CAT.coyoteTime : Math.max(0, this.coyote - dt)

    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.velY = jumpVelocity(CAT.jumpHeight, PHYSICS.gravity)
      this.jumpBuffer = 0
      this.coyote = 0
      this.grounded = false
      this.jumpCount++
    }

    // variabilní výška skoku
    if (this.velY > 0 && !input.jumpHeld) this.velY *= CAT.jumpCutMultiplier

    // --- gravitace ---
    if (!this.grounded) {
      this.velY += PHYSICS.gravity * dt
      this.airTime += dt
    } else {
      this.velY = -1.5
      this.airTime = 0
    }

    // --- pohyb přes character controller ---
    const moveSpeed = this.speed * (turningInPlace ? 0.15 : 1)
    const fx = -Math.sin(this.yaw)
    const fz = -Math.cos(this.yaw)

    this.desired.x = fx * moveSpeed * dt
    this.desired.y = this.velY * dt
    this.desired.z = fz * moveSpeed * dt

    this.charCtrl.computeColliderMovement(this.collider, this.desired)
    const mv = this.charCtrl.computedMovement()

    this.x += mv.x
    this.y += mv.y
    this.z += mv.z
    this.body.setNextKinematicTranslation({ x: this.x, y: this.y, z: this.z })

    const grounded = this.charCtrl.computedGrounded()
    if (grounded && !this.wasGrounded) this.landingImpact = Math.min(1, Math.abs(this.velY) / 7)
    if (grounded && !this.wasGrounded && Math.abs(this.velY) > 12) this.landingImpact = 1

    // pokud jsme stoupali a něco nás zastavilo, nuluj vertikální rychlost
    if (this.velY > 0 && mv.y < this.velY * dt - 1e-4) this.velY = 0
    if (grounded) this.velY = 0

    this.grounded = grounded
    this.wasGrounded = grounded

    // --- stav pro animace ---
    if (!grounded) this.motion = 'air'
    else if (this.speed < CAT.threshold.walk) this.motion = 'idle'
    else if (this.speed < CAT.threshold.trot) this.motion = 'walk'
    else if (this.speed < CAT.threshold.run) this.motion = 'trot'
    else this.motion = 'run'

    // doznívání dopadu
    this.landingImpact = Math.max(0, this.landingImpact - dt * 3)
  }

  /** Dopad, který právě nastal (pro kameru a částice). */
  consumeLanding(): number {
    const v = this.landingImpact
    this.landingImpact = 0
    return v
  }

  teleport(x: number, y: number, z: number): void {
    this.x = this.prevX = x
    this.y = this.prevY = y
    this.z = this.prevZ = z
    this.speed = 0
    this.velY = 0
    this.body.setTranslation({ x, y, z }, true)
  }

  /** Volitelné: otočí kočku k cíli (např. při cutscéně). */
  faceTowards(x: number, z: number): void {
    this.yaw = this.desiredYaw = Math.atan2(-(x - this.x), -(z - this.z))
  }
}
