import * as THREE from 'three'

type Locomotion = 'idle' | 'walk' | 'trot' | 'run' | 'air'

const LOCOMOTION_CLIP: Record<Locomotion, string> = {
  idle: 'idle',
  walk: 'walk',
  trot: 'trot',
  run: 'run',
  air: 'jump_air',
}

/** Referenční rychlosti, na kterých jsou klipy nastříhané (m/s). */
const CLIP_SPEED: Record<Locomotion, number> = {
  idle: 1,
  walk: 1.2,
  trot: 2.8,
  run: 5.5,
  air: 1,
}

/**
 * Blend strom pro kočku. Přepíná klipy podle rychlosti, řeší jednorázové
 * animace (dopad) a sladění tempa kroku s rychlostí.
 */
export class CatAnimator {
  private readonly mixer: THREE.AnimationMixer
  private readonly actions = new Map<string, THREE.AnimationAction>()
  private current: string | null = null
  private oneShot: string | null = null
  private oneShotTime = 0
  private stepAccum = 0
  private pendingSteps = 0

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root)
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip)
      this.actions.set(clip.name, action)
    }
    const idle = this.actions.get('idle') ?? this.actions.values().next().value
    if (idle) {
      idle.play()
      this.current = 'idle'
    }
  }

  get hasClips(): boolean {
    return this.actions.size > 0
  }

  update(dt: number, motion: Locomotion, speed: number): void {
    this.mixer.update(dt)

    if (this.oneShot) {
      this.oneShotTime -= dt
      if (this.oneShotTime <= 0) {
        this.oneShot = null
        this.play(LOCOMOTION_CLIP[motion], 0.12)
      }
      return
    }

    this.play(LOCOMOTION_CLIP[motion], 0.18)

    const action = this.current ? this.actions.get(this.current) : undefined
    if (!action) return
    const ref = CLIP_SPEED[motion]
    const rate = motion === 'idle' || motion === 'air' ? 1 : THREE.MathUtils.clamp(speed / ref, 0.55, 1.9)
    action.setEffectiveTimeScale(rate)

    this.trackFootsteps(dt, motion, speed)
  }

  /** Počet kroků, které proběhly od posledního volání (0–3). */
  pollFootsteps(): number {
    const n = this.pendingSteps
    this.pendingSteps = 0
    return n
  }

  /**
   * Kroky se nepočítají z fáze klipu, ale z ušlé vzdálenosti — díky tomu
   * sedí tempo zvuku i při jiné timeScale a nezávisí na tom, jak je klip dlouhý.
   */
  private trackFootsteps(dt: number, motion: Locomotion, speed: number): void {
    if (motion === 'idle' || motion === 'air' || speed < 0.2) {
      this.stepAccum = 0
      return
    }
    const stride = motion === 'walk' ? 0.42 : motion === 'trot' ? 0.64 : 1.05
    this.stepAccum += speed * dt
    while (this.stepAccum >= stride) {
      this.stepAccum -= stride
      this.pendingSteps = Math.min(3, this.pendingSteps + 1)
    }
  }

  /** Jednorázová animace (dopad, mňau, škrábání). */
  playOnce(name: string, duration: number): void {
    const action = this.actions.get(name)
    if (!action) return
    this.oneShot = name
    this.oneShotTime = duration
    const prev = this.current ? this.actions.get(this.current) : undefined
    if (prev && prev !== action) prev.fadeOut(0.1)
    action.reset()
    action.setEffectiveWeight(1)
    action.setEffectiveTimeScale(1)
    action.setLoop(THREE.LoopOnce, 1)
    action.clampWhenFinished = true
    action.fadeIn(0.1).play()
    this.current = name
  }

  private play(next: string, fade: number): void {
    if (this.current === next) return
    const nextAction = this.actions.get(next)
    if (!nextAction) return
    const prevAction = this.current ? this.actions.get(this.current) : undefined

    nextAction
      .reset()
      .setLoop(THREE.LoopRepeat, Infinity)
      .setEffectiveTimeScale(1)
      .setEffectiveWeight(1)
      .fadeIn(fade)
      .play()
    if (prevAction) prevAction.fadeOut(fade)
    this.current = next
    this.stepAccum = 0
  }
}
