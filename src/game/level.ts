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

/** Materiály s clearcoatem (mokrá silnice) — MeshPhysicalMaterial. */
const WET_PHYSICAL = new Set(['asphalt', 'wetStone'])

const MATERIALS: Record<string, MaterialDef> = {
  stone: { color: 0x5f5b55, roughness: 0.88, metalness: 0.04 },
  asphalt: { color: 0x4a505a, roughness: 0.42, metalness: 0.14 },
  dirt: { color: 0x6e5e48, roughness: 0.94, metalness: 0.02 },
  grass: { color: 0x4f5e3c, roughness: 0.96, metalness: 0.02 },
  concrete: { color: 0x7e786e, roughness: 0.86, metalness: 0.06 },
  wetStone: { color: 0x343a42, roughness: 0.28, metalness: 0.22 },
  brick: { color: 0x6f4f42, roughness: 0.9, metalness: 0.04 },
  plaster: { color: 0x968b7f, roughness: 0.87, metalness: 0.03 },
  metal: { color: 0x555d66, roughness: 0.38, metalness: 0.72 },
  darkMetal: { color: 0x2c3238, roughness: 0.5, metalness: 0.58 },
  wood: { color: 0x5f4634, roughness: 0.86, metalness: 0.02 },
  fabric: { color: 0x624038, roughness: 0.92, metalness: 0.0 },
  bush: { color: 0x364c2e, roughness: 0.98, metalness: 0.0 },
  weed: { color: 0x455836, roughness: 0.98, metalness: 0.0 },
  weedDry: { color: 0x6e6540, roughness: 0.98, metalness: 0.0 },
  sign: { color: 0xc4b67e, roughness: 0.68, metalness: 0.08 },
  city: { color: 0x343230, roughness: 0.9, metalness: 0.08 },
  windowWarm: { color: 0x1c100a, roughness: 0.18, emissive: 0xffb060, emissiveIntensity: 1.05 },
  windowCool: { color: 0x0e141c, roughness: 0.16, emissive: 0xa8c0dc, emissiveIntensity: 0.55 },
  cityGlow: { color: 0x16100a, roughness: 0.32, emissive: 0xff7a3c, emissiveIntensity: 1.25 },
  goal: { color: 0x241810, roughness: 0.35, emissive: 0xffc890, emissiveIntensity: 1.7 },
  puddle: { color: 0x1a2228, roughness: 0.04, metalness: 0.15, opacity: 0.72 },
  bulb: { color: 0x2a1c10, emissive: 0xffc890, emissiveIntensity: 2.8 },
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
  private puddleMaterial: THREE.ShaderMaterial | null = null
  private readonly skyDef: SkyDef | undefined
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
    this.skyDef = data.sky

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
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.035
    sun.shadow.radius = quality === 'low' ? 1.5 : 2.5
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
    const common = {
      color: def.color,
      roughness: def.roughness ?? 0.85,
      metalness: def.metalness ?? 0.05,
      emissive: def.emissive ?? 0x000000,
      emissiveIntensity: def.emissiveIntensity ?? 1,
      transparent: def.opacity !== undefined && def.opacity < 1,
      opacity: def.opacity ?? 1,
    }
    const mat = WET_PHYSICAL.has(name)
      ? new THREE.MeshPhysicalMaterial({
          ...common,
          clearcoat: name === 'asphalt' ? 0.42 : 0.55,
          clearcoatRoughness: name === 'asphalt' ? 0.28 : 0.18,
          reflectivity: 0.45,
        })
      : new THREE.MeshStandardMaterial(common)
    if (name === 'weed' || name === 'weedDry') mat.side = THREE.DoubleSide
    this.materials.set(name, mat)
    return mat
  }

  /**
   * Louže: proceduralní odraz nebe + fresnel. Levnější než Reflector
   * (žádný druhý render scény), pořád čitelné mokré zrcadlení.
   */
  private createPuddleMaterial(sky: SkyDef | undefined): THREE.ShaderMaterial {
    const zenith = sky?.zenith ?? 0x1a2740
    const horizon = sky?.horizon ?? 0x9a7d6a
    const glow = sky?.glow ?? 0xff6b32
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(zenith) },
        uHorizon: { value: new THREE.Color(horizon) },
        uGlow: { value: new THREE.Color(glow) },
        uGlowDir: {
          value: new THREE.Vector3(sky?.glowX ?? -0.28, 0.04, sky?.glowZ ?? -1).normalize(),
        },
        uTint: { value: new THREE.Color(0x1a2228) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorldPos = world.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying vec2 vUv;
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGlow;
        uniform vec3 uGlowDir;
        uniform vec3 uTint;

        vec3 skyColor(vec3 dir) {
          vec3 d = normalize(dir);
          float elev = pow(clamp(d.y * 0.5 + 0.5, 0.0, 1.0), 1.05);
          vec3 col = mix(uHorizon, uZenith, elev);
          float ground = clamp(-d.y, 0.0, 1.0);
          col = mix(col, uTint * 0.55, ground);
          vec3 along = normalize(vec3(d.x, 0.0, d.z) + 1e-4);
          vec3 aim = normalize(vec3(uGlowDir.x, 0.0, uGlowDir.z) + 1e-4);
          float lobe = pow(max(dot(along, aim), 0.0), 4.5);
          float band = exp(-pow((d.y - 0.03) * 7.5, 2.0));
          col += uGlow * lobe * band * 0.95;
          return col;
        }

        void main() {
          vec3 N = normalize(vNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 R = reflect(-V, N);
          vec3 refl = skyColor(R);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);
          float edge = 1.0 - smoothstep(0.5, 1.0, length(vUv - 0.5) * 2.0);
          float alpha = mix(0.45, 0.88, fresnel) * edge;
          vec3 col = mix(uTint, refl, 0.62 + fresnel * 0.35);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
  }

  /**
   * Otevřené nebe. Koule jede s hráčem, takže obzor zůstane v záběru,
   * a mlha scény se na ni neaplikuje — barva obzoru se s mlhou schoduje v JSON.
   */
  private addSky(sky: SkyDef | undefined): void {
    const zenith = sky?.zenith ?? 0x1a2740
    const horizon = sky?.horizon ?? 0x9a7d6a
    const glow = sky?.glow ?? 0xff6b32
    const geo = new THREE.SphereGeometry(140, 36, 22)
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
          float elev = pow(clamp(dir.y * 0.5 + 0.5, 0.0, 1.0), 1.15);
          vec3 col = mix(uHorizon, uZenith, elev);
          // jemná atmosférická mlha u obzoru
          float haze = exp(-pow(dir.y * 6.0, 2.0));
          col = mix(col, uHorizon * 1.05, haze * 0.35);
          float below = clamp(-dir.y * 2.2, 0.0, 1.0);
          col = mix(col, uHorizon * 0.55, below);
          vec3 along = normalize(vec3(dir.x, 0.0, dir.z) + 1e-4);
          vec3 aim = normalize(vec3(uGlowDir.x, 0.0, uGlowDir.z) + 1e-4);
          float lobe = pow(max(dot(along, aim), 0.0), 4.2);
          float band = exp(-pow((dir.y - 0.035) * 8.5, 2.0));
          col += uGlow * lobe * band * 1.05;
          // jemný zenithový scatter
          col += uZenith * 0.04 * elev;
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
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), this.material('bulb'))
        bulb.position.set(def.x, y + 3.15, def.z)
        this.scene.add(bulb)
        // sodíková lucerna — teplý kužel, krátký dosah
        const light = new THREE.PointLight(0xffb060, 11, 14, 2)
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
        if (!this.puddleMaterial) this.puddleMaterial = this.createPuddleMaterial(this.skyDef)
        const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 28), this.puddleMaterial)
        puddle.rotation.x = -Math.PI / 2
        puddle.rotation.z = rot
        // asfaltový box má horní hranu ~0,04 m — louže musí být nad ní
        puddle.position.set(def.x, y + 0.055, def.z)
        puddle.scale.set(size * 1.45, size * 1.1, 1)
        puddle.receiveShadow = true
        puddle.castShadow = false
        puddle.renderOrder = 2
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
      renderOrder: number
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
      const key = `${material.uuid}|${child.castShadow ? 1 : 0}|${child.renderOrder}`
      const group = groups.get(key)
      if (group) group.geometries.push(cloned)
      else
        groups.set(key, {
          material,
          castShadow: child.castShadow,
          renderOrder: child.renderOrder,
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
      mesh.renderOrder = group.renderOrder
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
