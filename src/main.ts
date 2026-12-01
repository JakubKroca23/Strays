import './style.css'
import * as THREE from 'three'
import * as RAPIER from '@dimforge/rapier3d-compat'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CAT, PHYSICS } from './core/config'
import { clamp } from './core/math'
import { detectQuality } from './core/quality'
import { AudioEngine } from './core/audio'
import { Input } from './core/input'
import { Loop } from './core/loop'
import { isTouchDevice, TouchControls } from './core/touch'
import { Diag, installErrorOverlay } from './core/diag'
import { DebugOverlay } from './core/debug'
import { loadProgress, saveProgress, clearProgress } from './core/save'
import { DustFX } from './game/fx'
import { Level, loadLevel, type TriggerDef } from './game/level'
import { CatController } from './game/cat/controller'
import { CatAnimator } from './game/cat/animator'
import { createDebugCat } from './game/cat/placeholder'
import { CameraRig } from './game/camera/rig'
import { Hud } from './ui/hud'

const CAT_MODEL_URL = 'models/cat.glb'
const LEVEL_URL = 'levels/night-market.json'

const OBJECTIVES: Record<string, string> = {
  none: 'Najdi cestu z uličky',
  alley: 'Přejdi trh a najdi schody na střechu',
  market: 'Vylez po schodech nahoru',
  stairs: 'Skoč na poslední střechu',
}

function distance2D(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx
  const dz = az - bz
  return Math.sqrt(dx * dx + dz * dz)
}

async function main(): Promise<void> {
  const canvas = document.getElementById('game')
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Chybí canvas #game')

  await RAPIER.init()

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  const quality = detectQuality(renderer)
  renderer.setPixelRatio(quality === 'low' ? Math.min(window.devicePixelRatio, 1.5) : Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.25
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const physics = new RAPIER.World({ x: 0, y: PHYSICS.gravity, z: 0 })
  const data = await loadLevel(LEVEL_URL)
  const level = new Level(data, physics, quality)

  const cat = new CatController(physics, level.spawn, level.spawn.yaw)
  const rig = new CameraRig(window.innerWidth / window.innerHeight)
  rig.setCollisionGeometry(level.bvh)
  rig.reset(cat.x, cat.y, cat.z, level.spawn.yaw)

  const catRoot = new THREE.Group()
  catRoot.rotation.order = 'YXZ'
  level.scene.add(catRoot)

  // jemná lampa nad kočkou — postava musí být čitelná i v tmavé uličce
  const heroLight = new THREE.PointLight(0xffd9b0, 2.4, 3.6, 2)
  heroLight.position.set(0, 0.85, 0.25)
  catRoot.add(heroLight)

  const input = new Input()
  input.attach(canvas)
  const touch = isTouchDevice() ? new TouchControls() : null
  if (touch) {
    input.attachTouch(touch)
    document.body.classList.add('touch-mode')
  }

  const audio = new AudioEngine()
  const dust = new DustFX(level.scene)
  const progress = loadProgress()

  let playing = false
  let finished = false
  let elapsed = progress.elapsed
  let squash = 0
  let animator: CatAnimator | null = null
  let modelOffsetY = -CAT.height / 2

  const hud = new Hud(
    () => startGame(),
    () => {
      clearProgress()
      window.location.reload()
    },
  )

  function startGame(): void {
    hud.hideTitle()
    playing = true
    document.body.classList.add('playing')
    try {
      input.requestLock()
    } catch {
      /* bez pointer locku se hraje taky */
    }
    void audio.start()
  }

  // --- načtení kočky ---
  const loader = new GLTFLoader()
  try {
    const gltf = await loader.loadAsync(CAT_MODEL_URL)
    const model = gltf.scene
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true
        obj.receiveShadow = true
        obj.frustumCulled = false
      }
    })
    const holder = new THREE.Group()
    holder.rotation.y = Math.PI
    holder.add(model)
    catRoot.add(holder)
    animator = new CatAnimator(model, gltf.animations)
  } catch (error) {
    if (!import.meta.env.DEV) throw error
    catRoot.add(createDebugCat())
    modelOffsetY = 0
  }

  // --- checkpointy ---
  let checkpoint: TriggerDef | null =
    level.checkpoints.find((c) => c.id === progress.checkpoint) ?? null
  let objectiveKey = checkpoint?.id ?? 'none'
  hud.setObjective(OBJECTIVES[objectiveKey] ?? OBJECTIVES.none)

  function respawn(): void {
    const cp = checkpoint
    const x = cp ? cp.x : level.spawn.x
    const z = cp ? cp.z : level.spawn.z
    cat.teleport(x, (cp ? cp.y : level.spawn.y) + 0.25, z)
    rig.reset(x, cat.y, z, cat.yaw)
    rig.addShake(0.4)
  }

  if (checkpoint) respawn()

  function near(t: TriggerDef, x: number, y: number, z: number): boolean {
    return distance2D(x, z, t.x, t.z) < t.radius && Math.abs(y - t.y) < 2.2
  }

  function finish(): void {
    finished = true
    playing = false
    document.body.classList.remove('playing')
    input.releaseLock()
    saveProgress({ checkpoint: checkpoint?.id ?? null, elapsed, completed: true })
    const total = Math.round(elapsed)
    const mm = Math.floor(total / 60)
    const ss = String(total % 60).padStart(2, '0')
    hud.showWin(`Cesta domů trvala ${mm}:${ss}`)
    audio.meow()
  }

  const scratchPos = { x: 0, y: 0, z: 0 }
  const params = new URLSearchParams(window.location.search)
  const debug = params.has('debug') ? new DebugOverlay() : null

  let fps = 60

  const loop = new Loop(
    () => input.poll(),
    (dt) => {
      if (!playing) return
      cat.fixedUpdate(dt, input, rig.yaw, input.walk)
      physics.step()

      if (input.consumeMeow()) {
        audio.meow()
        animator?.playOnce('meow', 0.8)
      }

      const impact = cat.consumeLanding()
      if (impact > 0.05) {
        rig.addShake(impact)
        audio.land(impact)
        dust.burst(cat.x, cat.y - CAT.height / 2, cat.z, impact, 0.55 + impact * 0.9)
        squash = Math.max(squash, impact)
      }

      if (cat.y < -2) respawn()
    },
    (alpha, dt) => {
      cat.renderPosition(alpha, scratchPos)
      const yaw = cat.renderYaw(alpha)
      catRoot.position.set(scratchPos.x, scratchPos.y + modelOffsetY, scratchPos.z)

      const roll = clamp(-cat.yawRate * Math.min(cat.speed, 6) * 0.016, -0.32, 0.32)
      const pitch = cat.grounded ? 0 : clamp(-cat.velY * 0.018, -0.16, 0.16)
      catRoot.rotation.set(pitch, yaw, roll)

      squash = Math.max(0, squash - dt * 4.2)
      const s = squash * squash
      catRoot.scale.set(1 + 0.11 * s, 1 - 0.17 * s, 1 + 0.11 * s)

      level.updateSun(scratchPos.x, scratchPos.z)
      rig.update(dt, input, scratchPos.x, scratchPos.y, scratchPos.z, cat.speed, yaw)
      animator?.update(dt, cat.motion, cat.speed)

      const steps = animator?.pollFootsteps() ?? 0
      for (let i = 0; i < steps; i++) audio.footstep(clamp(cat.speed / 7, 0.3, 1))

      dust.update(dt)

      if (playing && !finished) {
        elapsed += dt

        for (const cp of level.checkpoints) {
          if (cp.id === checkpoint?.id) continue
          if (near(cp, scratchPos.x, scratchPos.y, scratchPos.z)) {
            checkpoint = cp
            progress.checkpoint = cp.id
            progress.elapsed = elapsed
            saveProgress(progress)
            objectiveKey = cp.id
            hud.setObjective(OBJECTIVES[objectiveKey] ?? OBJECTIVES.none)
            audio.footstep(0.4, 'metal')
          }
        }

        if (near(level.goal, scratchPos.x, scratchPos.y, scratchPos.z)) finish()
      }

      renderer.render(level.scene, rig.camera)
      fps = fps * 0.9 + (1 / Math.max(dt, 1e-4)) * 0.1

      debug?.update(dt, renderer, [
        `pos ${cat.x.toFixed(2)} ${cat.y.toFixed(2)} ${cat.z.toFixed(2)}`,
        `speed ${cat.speed.toFixed(2)}  ${cat.motion}  grounded ${cat.grounded ? 'y' : 'n'}`,
        `checkpoint ${checkpoint?.id ?? '—'}  cíl ${distance2D(scratchPos.x, scratchPos.z, level.goal.x, level.goal.z).toFixed(1)} m`,
      ])
    },
  )

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false)
    rig.resize(window.innerWidth / window.innerHeight)
  })

  let hadLock = false
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement !== null
    if (locked) {
      hadLock = true
      return
    }
    if (hadLock && playing) {
      hadLock = false
      playing = false
      document.body.classList.remove('playing')
      hud.showTitle()
      hud.setPlayLabel('Pokračovat')
    }
  })

  // vývojové přepínače pro screenshoty a testování
  if (params.has('autoplay')) {
    hud.hideTitle()
    playing = true
    document.body.classList.add('playing')
  }
  if (params.has('cam')) rig.yaw = Number.parseFloat(params.get('cam') ?? '0') || 0
  if (params.has('pitch')) {
    const p = Number.parseFloat(params.get('pitch') ?? '0.22')
    rig.pitch = Number.isFinite(p) ? p : rig.pitch
  }
  if (params.has('fwd')) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))

  hud.setHint(
    touch
      ? 'joystick vlevo · kamerou táhni vpravo · Skok / Běh / Mňau'
      : 'WASD pohyb · myš kamera · Space skok · Shift běh · Q mňau',
  )
  loop.start()

  if (params.has('diag')) {
    const gl = renderer.getContext()
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'n/a'
    new Diag(() => ({
      fps: fps.toFixed(0),
      playing,
      finished,
      quality,
      gpu,
      dotyk: touch ? `${touch.forward.toFixed(2)} / ${touch.strafe.toFixed(2)}` : 'žádný',
      vstup: `${input.forward.toFixed(2)} / ${input.strafe.toFixed(2)}`,
      kocka: `${cat.motion} ${cat.speed.toFixed(1)} m/s`,
      pozice: `${cat.x.toFixed(1)} ${cat.y.toFixed(2)} ${cat.z.toFixed(1)}`,
      checkpoint: checkpoint?.id ?? '—',
      level: data.name,
      viewport: `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}`,
    }))
  }

  if (import.meta.env.DEV) {
    Object.assign(window, { __strays: { renderer, level, cat, rig, physics, audio, dust, touch, input } })
  }
}

installErrorOverlay()

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  const el = document.createElement('pre')
  el.style.cssText = 'position:fixed;inset:auto 1rem 1rem;color:#ff6b6b;font:12px monospace;white-space:pre-wrap'
  el.textContent = `Chyba při startu hry:\n${message}`
  document.body.appendChild(el)
  throw error
})
