import * as THREE from 'three'
import * as RAPIER from '@dimforge/rapier3d-compat'
import { MeshBVH } from 'three-mesh-bvh'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CRATE } from '../core/config'
import type { CatNpcDef } from './npc/stray-cat'

/** Deklarativní level: JSON popisuje krabice, props, světla a triggery. */

export interface MaterialDef {
  color: number
  roughness?: number
  metalness?: number
  emissive?: number
  emissiveIntensity?: number
  opacity?: number
}

export interface BoxDef {
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  mat: string
  rotY?: number
}

export type PropKind =
  | 'crate'
  | 'barrel'
  | 'dumpster'
  | 'stall'
  | 'lamp'
  | 'sign'
  | 'pipe'
  | 'planter'
  | 'bench'
  | 'puddle'
  | 'weed'
  | 'fence'
  | 'window'

export interface PropDef {
  kind: PropKind
  x: number
  y?: number
  z: number
  rotY?: number
  mat?: string
  /** dynamická bedna, kterou kočka odtlačí (jen `crate`) */
  dynamic?: boolean
  /** měřítko pro louži (jen `puddle`) */
  size?: number
}

export interface TarpDef {
  x: number
  z: number
  w: number
  h: number
}

export interface NpcDef {
  id: string
  x: number
  y?: number
  z: number
  yaw: number
}

export interface LightDef {
  x: number
  y: number
  z: number
  color: number
  intensity: number
  distance: number
}

export interface TriggerDef {
  id: string
  label: string
  x: number
  y: number
  z: number
  radius: number
}

export interface SunDef {
  color: number
  intensity: number
  x: number
  y: number
  z: number
}

/** Otevřené nebe: gradient a záře města na obzoru. Všechno procedurální. */
export interface SkyDef {
  zenith: number
  horizon: number
  glow: number
  glowX?: number
  glowZ?: number
}

export interface LevelData {
  name: string
  title: string
  spawn: { x: number; z: number; yaw: number }
  fog: { color: number; density: number }
  background: number
  hemi: { sky: number; ground: number; intensity: number }
  sun: SunDef
  /** volitelné — bez něj zůstane jen barva pozadí */
  sky?: SkyDef
  ambient: { color: number; intensity: number }
  boxes: BoxDef[]
  props: PropDef[]
  lights: LightDef[]
  checkpoints: TriggerDef[]
  goal: TriggerDef
  /** plachta přes průchod (volitelné) */
  tarp?: TarpDef
  /** NPC s dialogem (volitelné) */
  npcs?: NpcDef[]
  /** toulavé kočky se srstí (volitelné) — bez fyziky a dialogu */
  cats?: CatNpcDef[]
}

const MATERIALS: Record<string, MaterialDef> = {
  stone: { color: 0x6e6a64, roughness: 0.92 },
  asphalt: { color: 0x525860, roughness: 0.92 },
  dirt: { color: 0x7a6a52, roughness: 0.97 },
  grass: { color: 0x5c6b45, roughness: 1 },
  concrete: { color: 0x8b847a, roughness: 0.9 },
  wetStone: { color: 0x2e3338, roughness: 0.42, metalness: 0.2 },
  brick: { color: 0x7d5a4a, roughness: 0.93 },
  plaster: { color: 0xa3988c, roughness: 0.9 },
  metal: { color: 0x5e666e, roughness: 0.48, metalness: 0.62 },
  darkMetal: { color: 0x343a40, roughness: 0.62, metalness: 0.5 },
  wood: { color: 0x6b4f3a, roughness: 0.9 },
  fabric: { color: 0x6d453c, roughness: 0.95 },
  bush: { color: 0x3e5634, roughness: 1 },
  weed: { color: 0x4e6138, roughness: 1 },
  weedDry: { color: 0x7a7044, roughness: 1 },
  sign: { color: 0xd2c48a, roughness: 0.72 },
  city: { color: 0x3c3a38, roughness: 0.92 },
  windowWarm: { color: 0x2a160e, roughness: 0.25, emissive: 0xffb060, emissiveIntensity: 0.85 },
  windowCool: { color: 0x121820, roughness: 0.2, emissive: 0xa8c0dc, emissiveIntensity: 0.4 },
  cityGlow: { color: 0x1a120c, roughness: 0.4, emissive: 0xff7a3c, emissiveIntensity: 1.05 },
  goal: { color: 0x2a1c12, roughness: 0.45, emissive: 0xffc890, emissiveIntensity: 1.5 },
  puddle: { color: 0x2a3138, roughness: 0.06, metalness: 0.12, opacity: 0.62 },
  bulb: { color: 0x2a1c10, emissive: 0xffc890, emissiveIntensity: 2.4 },
}

interface DynamicProp {
  mesh: THREE.Mesh
  body: RAPIER.RigidBody
  px: number
  py: number
  pz: number
  seen: boolean
  moving: boolean
  cooldown: number
}

/**
 * Bedna právě přešla z klidu do pohybu. Čistá funkce kvůli testu bez fyziky.
 * `movedSq` je čtverec posunu za snímek, `stepSq` práh z `CRATE.pushStep`.
 */
export function crateStartedMoving(
  wasMoving: boolean,
  movedSq: number,
  cooldown: number,
  stepSq: number,
): boolean {
  return !wasMoving && cooldown <= 0 && movedSq > stepSq
}

export class Level {
  readonly scene: THREE.Scene
  spawn: { x: number; y: number; z: number; yaw: number }
  checkpoints: TriggerDef[]
  goal: TriggerDef
  bvh: MeshBVH | null = null

  private sun: THREE.DirectionalLight | null = null
  private sky: THREE.Mesh | null = null
  private readonly colliderGeoms: THREE.BufferGeometry[] = []
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>()
  private readonly dynamics: DynamicProp[] = []
  private pushEvents = 0
  private readonly pushStepSq = CRATE.pushStep * CRATE.pushStep

  constructor(data: LevelData, private readonly world: RAPIER.World, quality: 'low' | 'high') {
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(data.background)
    this.scene.fog = new THREE.FogExp2(data.fog.color, data.fog.density)
    this.spawn = { x: data.spawn.x, y: 0.6, z: data.spawn.z, yaw: data.spawn.yaw }
    this.checkpoints = data.checkpoints
    this.goal = data.goal

    this.setupLights(data, quality)
    for (const b of data.boxes) this.addBox(b)
    for (const p of data.props) this.addProp(p)
    for (const l of data.lights) this.addLight(l)
    this.buildCollisionMesh()
    this.mergeStaticMeshes()
    this.addSky(data.sky)
  }

  private setupLights(data: LevelData, quality: 'low' | 'high'): void {
    this.scene.add(new THREE.AmbientLight(data.ambient.color, data.ambient.intensity))
    this.scene.add(new THREE.HemisphereLight(data.hemi.sky, data.hemi.ground, data.hemi.intensity))

    const sun = new THREE.DirectionalLight(data.sun.color, data.sun.intensity)
    sun.position.set(data.sun.x, data.sun.y, data.sun.z)
    sun.castShadow = true
    const size = quality === 'low' ? 1024 : 2048
    const extent = quality === 'low' ? 12 : 17
    sun.shadow.mapSize.set(size, size)
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 45
    sun.shadow.camera.left = -extent
    sun.shadow.camera.right = extent
    sun.shadow.camera.top = extent
    sun.shadow.camera.bottom = -extent
    sun.shadow.bias = -0.0008
    sun.shadow.normalBias = 0.03
    this.scene.add(sun)
    this.scene.add(sun.target)
    this.sun = sun
  }

  /** Světlo se posouvá s hráčem, aby stíny zůstaly ostré. */
  updateSun(x: number, z: number): void {
    const sun = this.sun
    if (!sun) return
    sun.position.set(x - 9, 17, z + 11)
    sun.target.position.set(x, 0, z)
    sun.target.updateMatrixWorld()
    if (this.sky) this.sky.position.set(x, 0, z)
  }

  private material(name: string): THREE.MeshStandardMaterial {
    const cached = this.materials.get(name)
    if (cached) return cached
    const def = MATERIALS[name] ?? MATERIALS.stone
    const mat = new THREE.MeshStandardMaterial({
      color: def.color,
      roughness: def.roughness ?? 0.85,
      metalness: def.metalness ?? 0.05,
      emissive: def.emissive ?? 0x000000,
      emissiveIntensity: def.emissiveIntensity ?? 1,
      transparent: def.opacity !== undefined && def.opacity < 1,
      opacity: def.opacity ?? 1,
    })
    if (name === 'weed' || name === 'weedDry') mat.side = THREE.DoubleSide
    this.materials.set(name, mat)
    return mat
  }

  /**
   * Otevřené nebe. Koule jede s hráčem, takže obzor zůstane v záběru,
   * a mlha scény se na ni neaplikuje — barva obzoru se s mlhou schoduje v JSON.
   */
  private addSky(sky: SkyDef | undefined): void {
    const zenith = sky?.zenith ?? 0x16304f
    const horizon = sky?.horizon ?? 0xb5a08c
    const glow = sky?.glow ?? 0xff6b32
    const geo = new THREE.SphereGeometry(120, 28, 18)
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(zenith) },
        uHorizon: { value: new THREE.Color(horizon) },
        uGlow: { value: new THREE.Color(glow) },
        uGlowDir: {
          value: new THREE.Vector3(sky?.glowX ?? -0.25, 0.04, sky?.glowZ ?? -1).normalize(),
        },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGlow;
        uniform vec3 uGlowDir;
        void main() {
          vec3 dir = normalize(vDir);
          float elev = pow(clamp(dir.y, 0.0, 1.0), 0.55);
          vec3 col = mix(uHorizon, uZenith, elev);
          float below = clamp(-dir.y * 2.5, 0.0, 1.0);
          col = mix(col, uHorizon * 0.85, below);
          vec3 along = vec3(dir.x, 0.0, dir.z);
          vec3 aim = vec3(uGlowDir.x, 0.0, uGlowDir.z);
          float lobe = pow(max(dot(normalize(along), normalize(aim)), 0.0), 4.0);
          float band = exp(-pow((dir.y - 0.04) * 9.0, 2.0));
          col += uGlow * lobe * band * 0.9;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.renderOrder = -1
    this.scene.add(mesh)
    this.sky = mesh
  }

  private addBox(def: BoxDef): void {
    const geo = new THREE.BoxGeometry(def.w, def.h, def.d)
    const mesh = new THREE.Mesh(geo, this.material(def.mat))
    mesh.position.set(def.x, def.y, def.z)
    if (def.rotY) mesh.rotation.y = def.rotY
    mesh.castShadow = true
    mesh.receiveShadow = true
    this.scene.add(mesh)

    mesh.updateMatrix()
    this.colliderGeoms.push(geo.clone().applyMatrix4(mesh.matrix))

    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(def.x, def.y, def.z)
    if (def.rotY) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), def.rotY)
      bodyDesc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
    }
    const body = this.world.createRigidBody(bodyDesc)
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(def.w / 2, def.h / 2, def.d / 2), body)
  }

  /** Zjednodušený box pro props: mesh + volitelný collider. */
  private propBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: string,
    rotY = 0,
    solid = true,
  ): THREE.Mesh {
    const geo = new THREE.BoxGeometry(w, h, d)
    const mesh = new THREE.Mesh(geo, this.material(mat))
    mesh.position.set(x, y, z)
    mesh.rotation.y = rotY
    mesh.castShadow = true
    mesh.receiveShadow = true
    this.scene.add(mesh)

    mesh.updateMatrix()
    this.colliderGeoms.push(geo.clone().applyMatrix4(mesh.matrix))

    if (solid) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(x, y, z)
          .setRotation(
            (() => {
              const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY)
              return { x: q.x, y: q.y, z: q.z, w: q.w }
            })(),
          ),
      )
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2), body)
    }
    return mesh
  }

  /** Jen vizuál — žádný collider, kamera jím projde (plevel, okna). */
  private visualBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: string,
    rotY = 0,
  ): void {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.material(mat))
    mesh.position.set(x, y, z)
    mesh.rotation.y = rotY
    mesh.castShadow = true
    mesh.receiveShadow = true
    this.scene.add(mesh)
  }

  private visualPlane(x: number, y: number, z: number, w: number, h: number, mat: string, rotY: number): void {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.material(mat))
    mesh.position.set(x, y, z)
    mesh.rotation.y = rotY
    mesh.castShadow = true
    mesh.receiveShadow = true
    this.scene.add(mesh)
  }

  /** Neviditelná pevná překážka (plot má vizuál zvlášť, ať nejde projít mezerami). */
  private addSolid(x: number, y: number, z: number, w: number, h: number, d: number, rotY: number): void {
    const geo = new THREE.BoxGeometry(w, h, d)
    geo.applyMatrix4(new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z))
    this.colliderGeoms.push(geo)

    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z)
    if (rotY !== 0) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY)
      bodyDesc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
    }
    const body = this.world.createRigidBody(bodyDesc)
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2), body)
  }

  private addProp(def: PropDef): void {
    const y = def.y ?? 0
    const rot = def.rotY ?? 0
    switch (def.kind) {
      case 'crate':
        if (def.dynamic) {
          this.addDynamicCrate(def)
          break
        }
        this.propBox(def.x, y + 0.3, def.z, 0.6, 0.6, 0.6, def.mat ?? 'wood', rot)
        this.propBox(def.x, y + 0.3, def.z, 0.64, 0.08, 0.64, 'darkMetal', rot, false)
        break
      case 'barrel':
        this.propBox(def.x, y + 0.42, def.z, 0.52, 0.84, 0.52, def.mat ?? 'metal', rot)
        break
      case 'dumpster':
        this.propBox(def.x, y + 0.55, def.z, 1.7, 1.1, 1.1, 'metal', rot)
        this.propBox(def.x, y + 1.14, def.z, 1.75, 0.1, 1.15, 'darkMetal', rot, false)
        break
      case 'stall': {
        const w = 1.8
        const d = 0.9
        this.propBox(def.x, y + 0.45, def.z, w, 0.9, d, 'wood', rot)
        this.propBox(def.x, y + 2.1, def.z, w + 0.3, 0.08, d + 0.5, 'fabric', rot, false)
        for (const sx of [-1, 1]) {
          const ox = Math.cos(rot) * sx * (w / 2 - 0.08)
          const oz = -Math.sin(rot) * sx * (w / 2 - 0.08)
          this.propBox(def.x + ox, y + 1.05, def.z + oz, 0.08, 2.1, 0.08, 'darkMetal', rot, false)
        }
        break
      }
      case 'lamp': {
        this.propBox(def.x, y + 1.6, def.z, 0.08, 3.2, 0.08, 'darkMetal', 0, false)
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), this.material('bulb'))
        bulb.position.set(def.x, y + 3.15, def.z)
        this.scene.add(bulb)
        const light = new THREE.PointLight(0xffc48a, 14, 16, 2)
        light.position.set(def.x, y + 3.1, def.z)
        this.scene.add(light)
        break
      }
      case 'sign': {
        this.propBox(def.x, y + 1.7, def.z, 0.06, 1.5, 0.06, 'darkMetal', rot, false)
        this.propBox(def.x, y + 2.35, def.z, 0.9, 0.55, 0.05, def.mat ?? 'sign', rot, false)
        break
      }
      case 'pipe': {
        this.propBox(def.x, y + 1.9, def.z, 0.14, 0.14, 4.0, 'darkMetal', rot, false)
        break
      }
      case 'planter':
        this.propBox(def.x, y + 0.3, def.z, 0.8, 0.6, 0.8, 'concrete', rot)
        this.propBox(def.x, y + 0.85, def.z, 0.7, 0.55, 0.7, 'bush', rot, false)
        break
      case 'bench':
        this.propBox(def.x, y + 0.22, def.z, 1.6, 0.12, 0.45, 'wood', rot)
        this.propBox(def.x, y + 0.12, def.z, 1.4, 0.24, 0.35, 'darkMetal', rot, false)
        break
      case 'puddle': {
        const size = def.size ?? 1
        const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 24), this.material('puddle'))
        puddle.rotation.x = -Math.PI / 2
        puddle.rotation.z = rot
        puddle.position.set(def.x, y + 0.03, def.z)
        puddle.scale.set(size * 1.35, size, 1)
        puddle.receiveShadow = true
        puddle.castShadow = false
        this.scene.add(puddle)
        break
      }
      case 'weed': {
        const scale = def.size ?? 1
        const height = 0.22 + scale * 0.28
        const width = 0.16 + scale * 0.22
        const matName = def.mat ?? 'weed'
        this.visualPlane(def.x, y + height * 0.5, def.z, width, height, matName, rot)
        this.visualPlane(def.x, y + height * 0.5, def.z, width, height, matName, rot + Math.PI / 2)
        break
      }
      case 'fence': {
        const len = Math.max(2, def.size ?? 4)
        this.addSolid(def.x, y + 0.85, def.z, len, 1.7, 0.1, rot)
        const posts = Math.max(2, Math.round(len / 2.2) + 1)
        const c = Math.cos(rot)
        const s = Math.sin(rot)
        for (let i = 0; i < posts; i++) {
          const along = posts === 1 ? 0 : (i / (posts - 1) - 0.5) * len
          this.visualBox(def.x + along * c, y + 0.85, def.z - along * s, 0.07, 1.7, 0.07, 'darkMetal', rot)
        }
        this.visualBox(def.x, y + 1.22, def.z, len, 0.04, 0.035, 'metal', rot)
        this.visualBox(def.x, y + 0.74, def.z, len, 0.04, 0.035, 'metal', rot)
        this.visualBox(def.x, y + 0.3, def.z, len, 0.04, 0.035, 'metal', rot)
        break
      }
      case 'window': {
        const width = def.size ?? 0.75
        this.visualBox(def.x, def.y ?? 1.7, def.z, width, width * 0.7, 0.05, def.mat ?? 'windowWarm', rot)
        break
      }
    }
  }

  private addLight(def: LightDef): void {
    const light = new THREE.PointLight(def.color, def.intensity, def.distance, 2)
    light.position.set(def.x, def.y, def.z)
    this.scene.add(light)
  }

  /**
   * Dynamická bedna: kočka ji odtlačí přes character controller
   * (applyImpulsesToDynamicBodies). Není součástí statického BVH.
   */
  private addDynamicCrate(def: PropDef): void {
    const size = 0.6
    const y = (def.y ?? 0) + size / 2
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size, size, size),
      this.material(def.mat ?? 'wood'),
    )
    mesh.position.set(def.x, y, def.z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.dynamic = true
    this.scene.add(mesh)

    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(def.x, y, def.z)
        .setLinearDamping(0.7)
        .setAngularDamping(3),
    )
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(size / 2, size / 2, size / 2)
        .setDensity(40)
        .setFriction(0.9)
        .setRestitution(0.02),
      body,
    )
    this.dynamics.push({
      mesh,
      body,
      px: def.x,
      py: y,
      pz: def.z,
      seen: false,
      moving: false,
      cooldown: 0,
    })
  }

  /**
   * Srovná vizuál dynamických beden s fyzikou. Spící tělesa se přeskakují.
   * Rozjezd bedny započítá `consumeCratePushes` — bez nových objektů ve smyčce.
   */
  updateDynamics(dt: number): void {
    const stepSq = this.pushStepSq
    for (const item of this.dynamics) {
      if (item.cooldown > 0) item.cooldown -= dt
      if (item.body.isSleeping()) {
        item.seen = true
        item.moving = false
        continue
      }
      const t = item.body.translation()
      const dx = t.x - item.px
      const dy = t.y - item.py
      const dz = t.z - item.pz
      item.mesh.position.set(t.x, t.y, t.z)
      const r = item.body.rotation()
      item.mesh.quaternion.set(r.x, r.y, r.z, r.w)
      const movedSq = dx * dx + dy * dy + dz * dz
      item.px = t.x
      item.py = t.y
      item.pz = t.z
      if (!item.seen) {
        item.seen = true
        item.moving = movedSq > stepSq
        continue
      }
      if (crateStartedMoving(item.moving, movedSq, item.cooldown, stepSq)) {
        this.pushEvents += 1
        item.cooldown = CRATE.pushCooldown
      }
      item.moving = movedSq > stepSq
    }
  }

  /** Počet beden, které se od minula rozjely. Vynuluje čítač. */
  consumeCratePushes(): number {
    const n = this.pushEvents
    this.pushEvents = 0
    return n
  }

  /**
   * Statické props a boxy sdílejí materiály, takže je sloučíme do jednoho
   * meshe na materiál. Draw callů je pak řádově méně (SPEC: < 150).
   * Dynamické bedny a světla zůstávají stranou.
   */
  private mergeStaticMeshes(): void {
    interface Group {
      material: THREE.Material
      castShadow: boolean
      geometries: THREE.BufferGeometry[]
    }
    const groups = new Map<string, Group>()
    const originals: THREE.Mesh[] = []

    for (const child of this.scene.children) {
      if (!(child instanceof THREE.Mesh)) continue
      if (child.userData.dynamic === true) continue
      const material = Array.isArray(child.material) ? null : child.material
      if (!material) continue
      child.updateMatrix()
      const cloned = child.geometry.clone().applyMatrix4(child.matrix)
      const key = `${material.uuid}|${child.castShadow ? 1 : 0}`
      const group = groups.get(key)
      if (group) group.geometries.push(cloned)
      else
        groups.set(key, {
          material,
          castShadow: child.castShadow,
          geometries: [cloned],
        })
      originals.push(child)
    }

    for (const mesh of originals) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
    }

    for (const group of groups.values()) {
      const merged =
        group.geometries.length === 1
          ? group.geometries[0]
          : mergeGeometries(group.geometries, false)
      if (!merged) continue
      const mesh = new THREE.Mesh(merged, group.material)
      mesh.castShadow = group.castShadow
      mesh.receiveShadow = true
      this.scene.add(mesh)
      if (group.geometries.length > 1) {
        for (const geometry of group.geometries) geometry.dispose()
      }
    }
  }

  private buildCollisionMesh(): void {
    const merged = mergeGeometries(this.colliderGeoms, false)
    for (const g of this.colliderGeoms) g.dispose()
    this.colliderGeoms.length = 0
    if (!merged) return
    merged.computeBoundingBox()
    this.bvh = new MeshBVH(merged)
  }
}

export async function loadLevel(url: string): Promise<LevelData> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Level se nepodařilo načíst: ${url} (${res.status})`)
  return (await res.json()) as LevelData
}
