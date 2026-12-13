import './style.css'
import * as THREE from 'three'
import * as RAPIER from '@dimforge/rapier3d-compat'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CAT, CRATE, PHYSICS, TITLE } from './core/config'
import { clamp, damp } from './core/math'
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
import { PauseMenu } from './ui/menu'
import { applyStaticText, t, type TextKey } from './ui/i18n/cs'
import { loadSettings, saveSettings } from './core/settings'
import { PostFX } from './core/post'
import { createTwilightCube, createTwilightEnv } from './core/env'
import { InteractSystem } from './game/interact/system'
import { TarpGate } from './game/interact/tarp'
import { Vendor } from './game/npc/vendor'
import { CoatTextureCache } from './game/npc/coat'
import { StrayCat } from './game/npc/stray-cat'

const CAT_MODEL_URL = 'models/cat.glb'
const CAT_MODEL_VUENA = 'models/cat_vuena.glb'
const CAT_MODEL_PROCEDURAL = 'models/cat_procedural.glb'
const LEVEL_URL = 'levels/city-edge.json'

const OBJECTIVES: Record<string, TextKey> = {
  none: 'objective.none',
  road: 'objective.road',
  lot: 'objective.lot',
  rise: 'objective.rise',
}

function distance2D(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx
  const dz = az - bz
  return Math.sqrt(dx * dx + dz * dz)
}

function isSoftwareRenderer(renderer: THREE.WebGLRenderer): boolean {
  const gl = renderer.getContext()
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  if (!ext) return false
  const name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
  return /swiftshader|software|llvmpipe|basic render/i.test(name)
}

async function main(): Promise<void> {
  const canvas = document.getElementById('game')
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Chybí canvas #game')

  applyStaticText()
  await RAPIER.init()

  const params = new URLSearchParams(window.location.search)
  const catKind = params.get('cat')
  const proceduralCat = catKind === 'procedural'
  const vuenaCat = catKind === 'vuena'
  const catModelUrl = proceduralCat ? CAT_MODEL_PROCEDURAL : vuenaCat ? CAT_MODEL_VUENA : CAT_MODEL_URL
  const catScale = proceduralCat ? 1 : vuenaCat ? 0.8 : 1.3
  const catYaw = vuenaCat || proceduralCat ? Math.PI : Math.PI / 2
  const settings = loadSettings()

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  const quality = detectQuality(renderer, settings.quality)
  renderer.setPixelRatio(quality === 'low' ? Math.min(window.devicePixelRatio, 1.5) : Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const physics = new RAPIER.World({ x: 0, y: PHYSICS.gravity, z: 0 })
  const data = await loadLevel(LEVEL_URL)
  const level = new Level(data, physics, quality)

  // Soumrakové IBL na high: PMREM na reálném GPU, cube mapa na softwarovém GL.
  if (quality === 'high') {
    try {
      if (isSoftwareRenderer(renderer)) {
        level.scene.environment = createTwilightCube(data.sky)
        level.scene.environmentIntensity = 0.3
      } else {
        level.scene.environment = createTwilightEnv(renderer, data.sky)
        level.scene.environmentIntensity = 0.26
      }
    } catch {
      level.scene.environment = null
      level.scene.environmentIntensity = 1
    }
  }

  const cat = new CatController(physics, level.spawn, level.spawn.yaw)
  const rig = new CameraRig(window.innerWidth / window.innerHeight)
  rig.setCollisionGeometry(level.bvh)
  rig.reset(cat.x, cat.y, cat.z, level.spawn.yaw)
  rig.sensitivity = settings.sensitivity

  const post = new PostFX(
    renderer,
    level.scene,
    rig.camera,
    params.has('nopost') ? 'low' : quality,
  )

  const catRoot = new THREE.Group()
  catRoot.rotation.order = 'YXZ'
  level.scene.add(catRoot)

  // jemná výplň, ať je kočka čitelná v soumraku a nepřepálí se o nebe
  const heroLight = new THREE.PointLight(0xffe8c8, 0.42, 3.8, 2)
  heroLight.position.set(0, 0.75, 0.25)
  catRoot.add(heroLight)

  const input = new Input()
  input.attach(canvas)
  const touch = isTouchDevice()
    ? new TouchControls({
        jump: t('touch.jump'),
        sprint: t('touch.sprint'),
        interact: t('touch.interact'),
        meow: t('touch.meow'),
      })
    : null
  if (touch) {
    input.attachTouch(touch)
    document.body.classList.add('touch-mode')
  }

  const audio = new AudioEngine()
  audio.setVolume(settings.volume)
  const dust = new DustFX(level.scene)
  const progress = loadProgress()

  let playing = false
  let finished = false
  let elapsed = progress.elapsed
  let squash = 0
  let leanRoll = 0
  let leanPitch = 0
  let prevSpeed = 0
  let crateQuiet = CRATE.pushQuiet
  let animator: CatAnimator | null = null
  let catHolder: THREE.Group | null = null
  let modelOffsetY = proceduralCat ? -CAT.height / 2 : -CAT.pivotHeight

  const restart = (): void => {
    clearProgress()
    window.location.reload()
  }

  const hud = new Hud(
    () => startGame(),
    restart,
    () => pauseGame(),
  )

  const menu = new PauseMenu(settings, {
    onResume: () => resumeGame(),
    onRestart: restart,
    onVolume: (value) => {
      audio.setVolume(value)
      settings.volume = value
      saveSettings(settings)
    },
    onSensitivity: (value) => {
      rig.sensitivity = value
      settings.sensitivity = value
      saveSettings(settings)
    },
    onQuality: (value) => {
      settings.quality = value
      saveSettings(settings)
    },
    onClick: () => audio.click(),
  })

  function startGame(): void {
    menu.hide()
    hud.hideTitle()
    hud.setHudVisible(true)
    playing = true
    document.body.classList.add('playing')
    try {
      input.requestLock()
    } catch {
      /* bez pointer locku se hraje taky */
    }
    void audio.start()
  }

  function pauseGame(): void {
    if (!playing || finished) return
    playing = false
    document.body.classList.remove('playing')
    hud.setPrompt(null)
    hud.setHudVisible(false)
    menu.show()
    if (input.isLocked) input.releaseLock()
  }

  function resumeGame(): void {
    if (!menu.visible) return
    menu.hide()
    hud.setHudVisible(true)
    playing = true
    document.body.classList.add('playing')
    try {
      input.requestLock()
    } catch {
      /* mobil pointer lock nemá */
    }
    void audio.start()
  }

  // --- načtení kočky (+ klony pro NPC srsti) ---
  const loader = new GLTFLoader()
  const strayCats: StrayCat[] = []
  const coatCache = new CoatTextureCache()
  try {
    const gltf = await loader.loadAsync(catModelUrl)
    const model = gltf.scene
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true
        obj.receiveShadow = true
        obj.frustumCulled = false
      }
    })
    const holder = new THREE.Group()
    holder.rotation.y = catYaw + TITLE.faceCameraYaw
    holder.scale.setScalar(catScale)
    holder.add(model)
    catRoot.add(holder)
    catHolder = holder
    animator = new CatAnimator(model, gltf.animations)

    // NPC kočky jen u výchozího ginger modelu — stejný mesh, jiné albedo.
    if (!proceduralCat && !vuenaCat) {
      for (const def of data.cats ?? []) {
        const stray = StrayCat.create(def, model, gltf.animations, coatCache, catScale, catYaw)
        level.scene.add(stray.root)
        strayCats.push(stray)
      }
    }
  } catch (error) {
    if (!import.meta.env.DEV) throw error
    catRoot.add(createDebugCat())
    modelOffsetY = 0
  }

  // --- interakce: plachta a robotí prodavač ---
  const interact = new InteractSystem()
  const vendors: Vendor[] = []

  let tarp: TarpGate | null = null
  if (data.tarp) {
    const tarpDef = data.tarp
    tarp = new TarpGate(physics, level.scene, tarpDef, {
      prompt: t(touch ? 'prompt.tarp.touch' : 'prompt.tarp'),
      onScratch: () => {
        audio.scratch()
        animator?.playOnce('scratch', 0.7)
      },
      onTorn: () => {
        audio.land(0.5)
        rig.addShake(0.25)
        dust.burst(tarpDef.x, 0.35, tarpDef.z, 0.6, 1.5)
        progress.tarpTorn = true
        saveProgress(progress)
        updateObjective()
      },
    })
    interact.add(tarp.item)
    if (progress.tarpTorn) tarp.openSilently()
  }

  for (const def of data.npcs ?? []) {
    const vendor = new Vendor(def, {
      lines: [t('dialog.vendor.0'), t('dialog.vendor.1'), t('dialog.vendor.2')],
      hearLine: t('dialog.vendor.hear'),
      prompt: t(touch ? 'prompt.vendor.touch' : 'prompt.vendor'),
      onLine: (text) => hud.showDialog(text),
    })
    level.scene.add(vendor.root)
    interact.add(vendor.item)
    vendors.push(vendor)
  }

  // --- checkpointy ---
  let checkpoint: TriggerDef | null =
    level.checkpoints.find((c) => c.id === progress.checkpoint) ?? null
  let objectiveKey = checkpoint?.id ?? 'none'

  /** Dokud visí plachta přes cestu, cíl je rozškrábat ji. */
  function updateObjective(): void {
    const tarpActive = tarp !== null && tarp.item.enabled
    const pastTarp = checkpoint !== null && tarp !== null && checkpoint.z < tarp.item.z
    const key = tarpActive && !pastTarp ? 'none' : objectiveKey
    hud.setObjective(t(OBJECTIVES[key] ?? 'objective.none'))
  }
  updateObjective()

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
    saveProgress({
      checkpoint: checkpoint?.id ?? null,
      elapsed,
      completed: true,
      tarpTorn: progress.tarpTorn,
    })
    const total = Math.round(elapsed)
    const mm = Math.floor(total / 60)
    const ss = String(total % 60).padStart(2, '0')
    hud.showWin(t('win.time', { time: `${mm}:${ss}` }))
    audio.meow()
  }

  const scratchPos = { x: 0, y: 0, z: 0 }
  const lobbyCam = new THREE.Vector3()
  const lobbyLook = new THREE.Vector3()
  const debug = params.has('debug') ? new DebugOverlay() : null

  let fps = 60
  let lastJumpCount = 0

  const loop = new Loop(
    () => {
      input.poll()
      if (input.pausePressed) {
        if (menu.visible) resumeGame()
        else pauseGame()
      }
    },
    (dt) => {
      if (!playing) return
      cat.fixedUpdate(dt, input, rig.yaw, input.walk)
      physics.step()

      if (cat.jumpCount !== lastJumpCount) {
        lastJumpCount = cat.jumpCount
        animator?.jumpStarted()
      }

      interact.update(cat.x, cat.y, cat.z)
      if (input.consumeInteract()) interact.tryInteract()

      if (input.consumeMeow()) {
        audio.meow()
        animator?.playOnce('meow', 0.8)
        interact.meow(cat.x, cat.y, cat.z)
      }

      const impact = cat.consumeLanding()
      if (impact > 0.05) {
        rig.addShake(impact)
        audio.land(impact)
        dust.burst(cat.x, cat.y - CAT.height / 2, cat.z, impact, 0.55 + impact * 0.9)
        squash = Math.max(squash, impact)
        animator?.jumpLanded(impact)
      }

      if (cat.y < -2) respawn()
    },
    (alpha, dt) => {
      cat.renderPosition(alpha, scratchPos)
      const yaw = cat.renderYaw(alpha)
      catRoot.position.set(scratchPos.x, scratchPos.y + modelOffsetY, scratchPos.z)

      const accel = (cat.speed - prevSpeed) / Math.max(dt, 1e-3)
      prevSpeed = cat.speed
      const targetRoll = clamp(-cat.yawRate * Math.min(cat.speed, 6) * 0.016, -0.32, 0.32)
      const targetPitch = cat.grounded
        ? clamp(accel * 0.006, -0.07, 0.07)
        : clamp(-cat.velY * 0.018, -0.16, 0.16)
      leanRoll = damp(leanRoll, targetRoll, 9, dt)
      leanPitch = damp(leanPitch, targetPitch, 8, dt)
      catRoot.rotation.set(leanPitch, yaw, leanRoll)
      // Titulka otáčí jen držák modelu. Světlo, spawn yaw i směr ve hře zůstávají.
      if (catHolder) {
        catHolder.rotation.y = hud.isTitleOpen() ? catYaw + TITLE.faceCameraYaw : catYaw
      }

      squash = Math.max(0, squash - dt * 4.2)
      const s = squash * squash
      catRoot.scale.set(1 + 0.11 * s, 1 - 0.17 * s, 1 + 0.11 * s)

      level.updateSun(scratchPos.x, scratchPos.z)
      rig.update(dt, input, scratchPos.x, scratchPos.y, scratchPos.z, cat.speed, yaw)
      animator?.update(dt, cat.motion, cat.speed, cat.yawRate, leanPitch, leanRoll)

      hud.tick(dt)
      hud.setPrompt(playing && !finished ? interact.prompt : null)
      level.updateDynamics(dt)
      const pushes = level.consumeCratePushes()
      if (playing && !finished && crateQuiet <= 0) {
        for (let i = 0; i < pushes; i++) audio.pushBox()
      } else if (crateQuiet > 0 && playing) {
        crateQuiet -= dt
      }
      tarp?.update(dt)
      for (const vendor of vendors) vendor.update(dt, scratchPos.x, scratchPos.z)
      for (const stray of strayCats) stray.update(dt)

      const steps = animator?.pollFootsteps() ?? 0
      // max 1 krok za frame — stack z lag frameů zněl jako smyčka
      if (steps > 0) audio.footstep(clamp(cat.speed / CAT.speed.sprint, 0, 1))

      dust.update(dt)

      if (hud.isTitleOpen()) {
        const face = yaw + TITLE.faceCameraYaw
        lobbyCam.set(
          scratchPos.x - Math.sin(face) * TITLE.cameraDistance,
          scratchPos.y + TITLE.cameraHeight,
          scratchPos.z - Math.cos(face) * TITLE.cameraDistance,
        )
        lobbyLook.set(scratchPos.x, scratchPos.y + TITLE.lookHeight, scratchPos.z)
        rig.camera.position.copy(lobbyCam)
        rig.camera.lookAt(lobbyLook)
      }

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
            updateObjective()
            audio.footstep(0.4, 'metal')
          }
        }

        if (near(level.goal, scratchPos.x, scratchPos.y, scratchPos.z)) finish()
      }

      post.render()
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
    post.setSize(window.innerWidth, window.innerHeight)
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
      pauseGame()
    }
  })

  // vývojové přepínače pro screenshoty a testování
  if (params.has('autoplay')) {
    hud.hideTitle()
    hud.setHudVisible(true)
    playing = true
    document.body.classList.add('playing')
  }
  const posParam = params.get('pos')
  if (posParam) {
    const [xs, zs, ys] = posParam.split(',')
    const x = Number.parseFloat(xs ?? '')
    const z = Number.parseFloat(zs ?? '')
    const y = ys === undefined ? 0.6 : Number.parseFloat(ys)
    if (Number.isFinite(x) && Number.isFinite(z) && Number.isFinite(y)) {
      cat.teleport(x, y, z)
      rig.reset(x, y, z, cat.yaw)
    }
  }
  if (params.has('cam')) rig.yaw = Number.parseFloat(params.get('cam') ?? '0') || 0
  if (params.has('pitch')) {
    const p = Number.parseFloat(params.get('pitch') ?? '0.22')
    rig.pitch = Number.isFinite(p) ? p : rig.pitch
  }
  if (params.has('fwd')) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))
  if (params.has('walk')) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ControlLeft' }))
  if (params.has('sprint')) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }))

  hud.setHint(t(touch ? 'hint.touch' : 'hint.keyboard'))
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
    Object.assign(window, {
      __strays: {
        renderer,
        level,
        cat,
        rig,
        physics,
        audio,
        dust,
        touch,
        input,
        interact,
        tarp,
        vendors,
        strayCats,
        post,
        menu,
        settings,
        animator,
      },
    })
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
