import * as THREE from 'three'
import { gaitRate, gaitWeights, type GaitWeights } from './gait'

export type Locomotion = 'idle' | 'walk' | 'trot' | 'run' | 'air'

const GAITS = ['idle', 'walk', 'trot', 'run'] as const
const PHASED = ['walk', 'trot', 'run'] as const
const TAU = Math.PI * 2

interface Overlay {
  action: THREE.AnimationAction
  time: number
  duration: number
  fadeIn: number
  fadeOut: number
  strength: number
}

function smooth01(x: number): number {
  const u = Math.min(1, Math.max(0, x))
  return u * u * (3 - 2 * u)
}

/**
 * Animátor kočky: čtyři pochody běží současně a jejich váhy se plynule
 * mění podle rychlosti. Fáze je společná, takže se nohy mezi klipy
 * nerozejdou. Jednorázové akce (mňau, škrábnutí, skok) jdou přes overlay,
 * který na chvíli potlačí pochod a pak se vypne.
 */
export class CatAnimator {
  private readonly mixer: THREE.AnimationMixer
  private readonly actions = new Map<string, THREE.AnimationAction>()
  private readonly weights: GaitWeights = { idle: 1, walk: 0, trot: 0, run: 0 }
  private readonly bones = new Map<string, THREE.Bone>()
  private readonly tail: THREE.Bone[] = []
  private readonly tailYaw = [0, 0, 0, 0, 0]
  private readonly tailYawV = [0, 0, 0, 0, 0]
  private readonly tailPitch = [0, 0, 0, 0, 0]
  private readonly tailPitchV = [0, 0, 0, 0, 0]
  private head: THREE.Bone | null = null
  private neck: THREE.Bone | null = null
  private cycle = 0
  private airWeight = 0
  private wasAir = false
  private overlay: Overlay | null = null
  private stepAccum = 0
  private pendingSteps = 0
  private time = 0

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root)
    for (const clip of clips) this.actions.set(clip.name, this.mixer.clipAction(clip))

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Bone)) return
      this.bones.set(obj.name, obj)
    })
    for (let i = 1; i <= 5; i++) {
      const bone =
        this.bones.get(`tail_0${i}`) ?? this.bones.get(`Tail_${i}`) ?? this.bones.get(`tail${i}`)
      if (bone) this.tail.push(bone)
    }
    this.head =
      this.bones.get('head') ??
      this.bones.get('Head') ??
      this.bones.get('Bone.004') ??
      this.bones.get('Bone004') ??
      null
    this.neck =
      this.bones.get('neck') ??
      this.bones.get('Neck') ??
      this.bones.get('Bone.002') ??
      this.bones.get('Bone002') ??
      null

    for (const name of GAITS) {
      const action = this.actions.get(name)
      if (!action) continue
      action.setLoop(THREE.LoopRepeat, Infinity)
      action.setEffectiveWeight(name === 'idle' ? 1 : 0)
      action.setEffectiveTimeScale(name === 'idle' ? 1 : 0)
      action.play()
    }
    const air = this.actions.get('jump_air')
    if (air) {
      air.setLoop(THREE.LoopOnce, 1)
      air.clampWhenFinished = true
      air.setEffectiveWeight(0)
      air.play()
    }
  }

  get hasClips(): boolean {
    return this.actions.size > 0
  }

  update(
    dt: number,
    motion: Locomotion,
    speed: number,
    yawRate = 0,
    bodyPitch = 0,
    bodyRoll = 0,
  ): void {
    this.mixer.update(dt)

    const airborne = motion === 'air'
    if (airborne && !this.wasAir) {
      const air = this.actions.get('jump_air')
      if (air) {
        air.reset()
        air.play()
      }
    }
    this.wasAir = airborne

    const overlayWeight = this.updateOverlay(dt)

    // plynulé váhy pochodů
    gaitWeights(speed, this.weights)

    // otočka na místě: jemné našlapování místo mrtvé pózy
    const turning =
      Math.min(0.5, Math.max(0, (Math.abs(yawRate) - 2) / 10)) * (1 - smooth01((speed - 0.3) / 0.9))
    const walkAdd = Math.min(this.weights.idle, turning * 0.8)
    this.weights.idle -= walkAdd
    this.weights.walk += walkAdd

    const base = 1 - overlayWeight
    const groundFactor = airborne ? 0 : base
    for (const name of GAITS) {
      const action = this.actions.get(name)
      if (!action) continue
      action.setEffectiveWeight(this.weights[name] * groundFactor)
    }

    const air = this.actions.get('jump_air')
    if (air) {
      const target = airborne ? 1 : 0
      this.airWeight += (target - this.airWeight) * Math.min(1, dt * 14)
      if (!airborne && this.airWeight < 0.01) this.airWeight = 0
      air.setEffectiveWeight(this.airWeight * base)
    }

    // jedna fáze pro všechny tři krokové klipy
    let rate = gaitRate(this.weights)
    if (rate < 0.75 && walkAdd > 0.01) rate = 0.75
    this.cycle = (this.cycle + rate * dt) % 1
    for (const name of PHASED) {
      const action = this.actions.get(name)
      if (!action) continue
      action.setEffectiveTimeScale(0)
      action.time = this.cycle * action.getClip().duration
    }

    this.trackFootsteps(dt, speed)
    this.time += dt
    this.applySecondary(dt, motion, speed, yawRate, bodyPitch, bodyRoll)
  }

  /**
   * Sekundární pohyb, který klipy neumí: ocas jako pružný řetěz reagující
   * na rychlost, zatáčení a vzduch, plus stabilizace hlavy proti náklonu těla.
   */
  private applySecondary(
    dt: number,
    motion: Locomotion,
    speed: number,
    yawRate: number,
    bodyPitch: number,
    bodyRoll: number,
  ): void {
    const airborne = motion === 'air'
    const freq = 0.5 + Math.min(speed, 7) * 0.18
    const ampYaw = 0.1 + Math.min(speed, 7) * 0.024
    const ampPitch = 0.05 + Math.min(speed, 7) * 0.012

    for (let i = 0; i < this.tail.length; i++) {
      const lag = i * 0.6
      const waveYaw = Math.sin(this.time * TAU * freq - lag)
      const wavePitch = Math.cos(this.time * TAU * freq * 0.85 - lag * 1.2)
      const turn = -yawRate * 0.012 * (0.4 + i * 0.22)
      const targetYaw = waveYaw * ampYaw * (0.55 + i * 0.16) + turn
      const targetPitch =
        wavePitch * ampPitch * (0.5 + i * 0.12) +
        (airborne ? -0.14 : 0) +
        Math.min(speed, 5) * 0.01

      this.tailYawV[i] += (targetYaw - this.tailYaw[i]) * 90 * dt
      this.tailYawV[i] *= Math.exp(-13 * dt)
      this.tailYaw[i] += this.tailYawV[i] * dt

      this.tailPitchV[i] += (targetPitch - this.tailPitch[i]) * 90 * dt
      this.tailPitchV[i] *= Math.exp(-13 * dt)
      this.tailPitch[i] += this.tailPitchV[i] * dt

      const bone = this.tail[i]
      bone.rotateZ(this.tailYaw[i])
      bone.rotateX(this.tailPitch[i])
    }

    // hlava zůstává vodorovně, i když se tělo naklání do zatáčky nebo skoku
    if (this.head) {
      this.head.rotateX(-bodyPitch * 0.5)
      this.head.rotateZ(-bodyRoll * 0.7)
    }
    if (this.neck) {
      this.neck.rotateX(-bodyPitch * 0.2)
      this.neck.rotateZ(-bodyRoll * 0.25)
    }
  }

  /** Počet kroků od posledního volání (0–3). */
  pollFootsteps(): number {
    const n = this.pendingSteps
    this.pendingSteps = 0
    return n
  }

  /** Jednorázová akce přes overlay (mňau, škrábání, skok). */
  playOnce(name: string, duration = 0): void {
    const action = this.actions.get(name)
    if (!action) return
    if (this.overlay) {
      this.overlay.action.stop()
      this.overlay = null
    }
    const clipDuration = action.getClip().duration
    const target = duration > 0 ? duration : clipDuration
    action.reset()
    action.setLoop(THREE.LoopOnce, 1)
    action.clampWhenFinished = true
    action.setEffectiveTimeScale(clipDuration / target)
    action.setEffectiveWeight(0)
    action.play()
    this.overlay = {
      action,
      time: 0,
      duration: target,
      fadeIn: Math.min(0.08, target * 0.25),
      fadeOut: Math.min(0.12, target * 0.35),
      strength: 1,
    }
  }

  /** Skok právě začal — krátká příprava, než se kočka odlepí. */
  jumpStarted(): void {
    if (this.overlay?.action.getClip().name === 'jump_start') return
    this.playOnce('jump_start', 0.16)
  }

  /** Dopad — měkké sbalení podle síly. */
  jumpLanded(impact: number): void {
    const strength = 0.65 + 0.35 * Math.min(1, Math.max(0, impact))
    this.playOnce('jump_land', 0.26)
    if (this.overlay) this.overlay.strength = strength
  }

  private updateOverlay(dt: number): number {
    const overlay = this.overlay
    if (!overlay) return 0
    overlay.time += dt
    const u = Math.min(1, overlay.time / overlay.duration)
    const fadeIn = overlay.fadeIn > 0 ? smooth01(u / overlay.fadeIn) : 1
    const fadeOut = overlay.fadeOut > 0 ? smooth01((1 - u) / overlay.fadeOut) : 1
    const weight = fadeIn * fadeOut * overlay.strength
    overlay.action.setEffectiveWeight(weight)
    if (u >= 1) {
      overlay.action.stop()
      this.overlay = null
      return 0
    }
    return weight
  }

  private trackFootsteps(dt: number, speed: number): void {
    if (speed < 0.2) {
      this.stepAccum = 0
      return
    }
    const stride = 0.4 + this.weights.trot * 0.25 + this.weights.run * 0.65
    this.stepAccum += speed * dt
    while (this.stepAccum >= stride) {
      this.stepAccum -= stride
      this.pendingSteps = Math.min(3, this.pendingSteps + 1)
    }
  }
}
