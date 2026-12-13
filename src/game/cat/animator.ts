import * as THREE from 'three'
import { gaitRate, gaitWeights, type GaitWeights } from './gait'

export type Locomotion = 'idle' | 'walk' | 'trot' | 'run' | 'air'

const GAITS = ['idle', 'walk', 'trot', 'run'] as const
const PHASED = ['walk', 'trot', 'run'] as const
const TAU = Math.PI * 2
const TAIL_STEP = 1 / 60
/** Klidové prohnutí ocasu ginger rigu (lokální X = nahoru). Otazník, ne tyč. */
const GINGER_TAIL_PITCH = [0.38, 0.28, 0.08, -0.1, -0.26] as const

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
  private readonly tailRest: THREE.Quaternion[] = []
  private readonly tailYaw = [0, 0, 0, 0, 0]
  private readonly tailYawV = [0, 0, 0, 0, 0]
  private readonly tailPitch = [0, 0, 0, 0, 0]
  private readonly tailPitchV = [0, 0, 0, 0, 0]
  private head: THREE.Bone | null = null
  private neck: THREE.Bone | null = null
  /** Ginger: hlava/hrudník je jedna kost — follow-through jen jemný. */
  private headYaw = 0
  private headYawV = 0
  private headPitch = 0
  private headPitchV = 0
  /** Ginger rig: tlapky jsou na IK ovladačích a ocas potřebuje větší oblouk. */
  private readonly ginger: boolean
  private readonly qSpin = new THREE.Quaternion()
  private readonly axisX = new THREE.Vector3(1, 0, 0)
  private readonly axisZ = new THREE.Vector3(0, 0, 1)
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
      if (bone) {
        this.tail.push(bone)
        this.tailRest.push(bone.quaternion.clone())
      }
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
    this.ginger = this.bones.has('paw1_L') && this.tail.length >= 5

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

    // jedna fáze pro všechny tři krokové klipy; frekvence sleduje světovou rychlost
    let rate = gaitRate(this.weights, speed)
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
   * na rychlost, zatáčení a vzduch, plus stabilizace hlavy proti náklonu těla
   * a jemné dobíhání (follow-through) při zatáčce.
   * Žádné alokace — rotace jdou přes předalokovaný kvaternion.
   */
  private applySecondary(
    dt: number,
    motion: Locomotion,
    speed: number,
    yawRate: number,
    bodyPitch: number,
    bodyRoll: number,
  ): void {
    if (this.ginger) this.applyGingerTail(dt, motion, speed, yawRate)
    else this.applySoftTail(dt, motion, speed, yawRate)

    this.applyHeadFollow(dt, motion, speed, yawRate, bodyPitch, bodyRoll)
  }

  /** Hlava dobíhá za tělem (yaw) a kompenzuje pitch/roll. */
  private applyHeadFollow(
    dt: number,
    motion: Locomotion,
    speed: number,
    yawRate: number,
    bodyPitch: number,
    bodyRoll: number,
  ): void {
    const airborne = motion === 'air'
    const speedU = Math.min(speed, 7) / 7
    // při zatáčce hlava mírně zpožďuje yaw; ginger má menší amplitudu (Bone004 = hrudník)
    const turnLag = this.ginger ? 0.012 : 0.02
    const targetYaw = -yawRate * turnLag * (0.55 + speedU * 0.45)
    const bob = Math.sin(this.cycle * TAU) * (0.02 + speedU * 0.03) * (airborne ? 0 : 1)
    const targetPitch = -bodyPitch * (this.ginger ? 0.35 : 0.5) + bob + (airborne ? 0.06 : 0)

    const omega = this.ginger ? 14 : 18
    const zeta = 0.78
    this.springScalar('yaw', targetYaw, omega, zeta, dt)
    this.springScalar('pitch', targetPitch, omega * 1.1, zeta, dt)

    if (this.head) {
      this.spin(this.head, this.axisZ, this.headYaw)
      this.spin(this.head, this.axisX, this.headPitch)
      this.spin(this.head, this.axisZ, -bodyRoll * (this.ginger ? 0.45 : 0.7))
    }
    if (this.neck && !this.ginger) {
      this.spin(this.neck, this.axisZ, this.headYaw * 0.45)
      this.spin(this.neck, this.axisX, this.headPitch * 0.4)
      this.spin(this.neck, this.axisZ, -bodyRoll * 0.25)
    } else if (this.neck && this.ginger) {
      // ginger „krk“ (Bone002) jemně předbíhá hlavu proti náklonu
      this.spin(this.neck, this.axisZ, this.headYaw * 0.25)
      this.spin(this.neck, this.axisX, this.headPitch * 0.2)
      this.spin(this.neck, this.axisZ, -bodyRoll * 0.2)
    }
  }

  private springScalar(
    which: 'yaw' | 'pitch',
    target: number,
    omega: number,
    zeta: number,
    dt: number,
  ): void {
    let left = dt
    const w2 = omega * omega
    const damp = 2 * zeta * omega
    while (left > 1e-6) {
      const h = left > TAIL_STEP ? TAIL_STEP : left
      left -= h
      if (which === 'yaw') {
        const a = (target - this.headYaw) * w2 - this.headYawV * damp
        this.headYawV += a * h
        this.headYaw += this.headYawV * h
      } else {
        const a = (target - this.headPitch) * w2 - this.headPitchV * damp
        this.headPitchV += a * h
        this.headPitch += this.headPitchV * h
      }
    }
    if (this.headYaw > 0.45) this.headYaw = 0.45
    else if (this.headYaw < -0.45) this.headYaw = -0.45
    if (this.headPitch > 0.35) this.headPitch = 0.35
    else if (this.headPitch < -0.4) this.headPitch = -0.4
  }

  /** Vuena a procedurální kočka: jemná vlna, ocas už má klidový oblouk v meshi. */
  private applySoftTail(
    dt: number,
    motion: Locomotion,
    speed: number,
    yawRate: number,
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
        wavePitch * ampPitch * (0.5 + i * 0.12) + (airborne ? -0.14 : 0) + Math.min(speed, 5) * 0.01
      this.trackTail(i, targetYaw, targetPitch, 90, 13, dt)
      this.spin(this.tail[i], this.axisZ, this.tailYaw[i])
      this.spin(this.tail[i], this.axisX, this.tailPitch[i])
    }
  }

  /**
   * Ginger ocas je v klidu rovná tyč. Runtime ho nese v oblouku a špička
   * dobíhá za kyčlemi (měkčí pružina, větší zpoždění po kosti).
   */
  private applyGingerTail(dt: number, motion: Locomotion, speed: number, yawRate: number): void {
    const airborne = motion === 'air'
    const speedU = Math.min(speed, 7) / 7
    const curl = airborne ? 0.32 : 1 - speedU * 0.35
    const wag = airborne ? 0.07 : 0.12 + speedU * 0.38
    const phaseBase = speed > 0.25 ? this.cycle : this.time * 0.35
    // zrychlení / brždění: špička se zvedne nebo klesne se zpožděním
    const accelCue = Math.sin(this.cycle * TAU) * speedU * 0.06

    for (let i = 0; i < this.tail.length; i++) {
      const lag = i * 0.22
      const phase = (phaseBase - lag) * TAU
      const turn = -yawRate * 0.024 * (0.4 + i * 0.3)
      const targetYaw = Math.sin(phase) * wag * (0.3 + i * 0.24) + turn
      const base = GINGER_TAIL_PITCH[i] ?? 0
      const targetPitch =
        base * curl +
        Math.cos(phase * 0.55) * wag * (0.1 + i * 0.055) +
        accelCue * (0.3 + i * 0.2) +
        (airborne ? -0.24 - i * 0.045 : 0)
      // špička měkčí a pomalejší → viditelné dobíhání
      const omega = 16 - i * 2.4
      const zeta = 0.82 - i * 0.1
      this.springTail(i, targetYaw, targetPitch, omega, zeta, dt)
      // klipy ocas neklíčují, mixer ho neresetuje — bez klidové báze by se rotace sčítala
      const rest = this.tailRest[i]
      if (rest) this.tail[i].quaternion.copy(rest)
      this.spin(this.tail[i], this.axisZ, this.tailYaw[i])
      this.spin(this.tail[i], this.axisX, this.tailPitch[i])
    }
  }

  private trackTail(i: number, targetYaw: number, targetPitch: number, k: number, damp: number, dt: number): void {
    this.tailYawV[i] += (targetYaw - this.tailYaw[i]) * k * dt
    this.tailYawV[i] *= Math.exp(-damp * dt)
    this.tailYaw[i] += this.tailYawV[i] * dt
    this.tailPitchV[i] += (targetPitch - this.tailPitch[i]) * k * dt
    this.tailPitchV[i] *= Math.exp(-damp * dt)
    this.tailPitch[i] += this.tailPitchV[i] * dt
  }

  /** Podkroky 1/60, ať měkká špička při velkém dt nepřestřelí. */
  private springTail(
    i: number,
    targetYaw: number,
    targetPitch: number,
    omega: number,
    zeta: number,
    dt: number,
  ): void {
    let left = dt
    const w2 = omega * omega
    const damp = 2 * zeta * omega
    while (left > 1e-6) {
      const h = left > TAIL_STEP ? TAIL_STEP : left
      left -= h
      const ay = (targetYaw - this.tailYaw[i]) * w2 - this.tailYawV[i] * damp
      this.tailYawV[i] += ay * h
      this.tailYaw[i] += this.tailYawV[i] * h
      const ap = (targetPitch - this.tailPitch[i]) * w2 - this.tailPitchV[i] * damp
      this.tailPitchV[i] += ap * h
      this.tailPitch[i] += this.tailPitchV[i] * h
    }
    if (this.tailYaw[i] > 1.1) this.tailYaw[i] = 1.1
    else if (this.tailYaw[i] < -1.1) this.tailYaw[i] = -1.1
    if (this.tailPitch[i] > 1.2) this.tailPitch[i] = 1.2
    else if (this.tailPitch[i] < -1.1) this.tailPitch[i] = -1.1
  }

  private spin(bone: THREE.Bone, axis: THREE.Vector3, angle: number): void {
    if (angle === 0) return
    this.qSpin.setFromAxisAngle(axis, angle)
    bone.quaternion.multiply(this.qSpin)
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
    // vzdálenost mezi kroky ~ půlcyklus při čtyřnohé chůzi
    const stride = 0.32 + this.weights.trot * 0.2 + this.weights.run * 0.45
    this.stepAccum += speed * dt
    while (this.stepAccum >= stride) {
      this.stepAccum -= stride
      this.pendingSteps = Math.min(3, this.pendingSteps + 1)
    }
  }
}
