import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

interface FileBytes {
  buffer: ArrayBuffer
  byteOffset: number
  byteLength: number
}

/** Čtení GLB bez @types/node — vitest běží v Node, tsconfig types má jen vite. */
const readBytes = new Function(
  'p',
  'return process.getBuiltinModule("node:fs").readFileSync(p)',
) as (path: string) => FileBytes

const CLIPS = [
  'idle',
  'walk',
  'trot',
  'run',
  'jump_start',
  'jump_air',
  'jump_land',
  'meow',
  'sit',
  'scratch',
] as const

interface GltfScene {
  scene: THREE.Object3D
  animations: THREE.AnimationClip[]
}

function load(path: string): Promise<GltfScene> {
  const global = globalThis as { self?: unknown }
  global.self = globalThis
  const buf = readBytes(new URL(path, import.meta.url).pathname)
  const loader = new GLTFLoader()
  return new Promise((resolve, reject) => {
    loader.parse(
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
      '',
      (gltf) => resolve(gltf as unknown as GltfScene),
      (error) => reject(error instanceof Error ? error : new Error(String(error))),
    )
  })
}

function bone(root: THREE.Object3D, name: string): THREE.Object3D {
  let found: THREE.Object3D | undefined
  root.traverse((obj) => {
    if (obj.name === name) found = obj
  })
  if (!found) throw new Error(`chybí kost ${name}`)
  return found
}

function jointAngle(root: THREE.Object3D, a: string, b: string, c: string): number {
  const pa = bone(root, a).getWorldPosition(new THREE.Vector3())
  const pb = bone(root, b).getWorldPosition(new THREE.Vector3())
  const pc = bone(root, c).getWorldPosition(new THREE.Vector3())
  const u = pa.sub(pb).normalize()
  const v = pc.sub(pb).normalize()
  return Math.acos(Math.min(1, Math.max(-1, u.dot(v))))
}

describe('ginger IK klipy', () => {
  it('tlapky při chůzi dosedají, zvednou se a koleno se neláme naruby', async () => {
    const gltf = await load('../public/models/cat.glb')
    expect(gltf.animations.map((clip) => clip.name).sort()).toEqual([...CLIPS].sort())

    const mixer = new THREE.AnimationMixer(gltf.scene)
    const walk = gltf.animations.find((clip) => clip.name === 'walk')
    if (!walk) throw new Error('chybí walk')
    mixer.clipAction(walk).play()

    let minY = Infinity
    let maxY = -Infinity
    let minX = Infinity
    let maxX = -Infinity
    let minKnee = Math.PI
    let maxKnee = 0

    for (let i = 0; i < 12; i++) {
      mixer.setTime((i / 12) * walk.duration)
      gltf.scene.updateMatrixWorld(true)
      for (const name of ['paw_control_L', 'paw_control_R', 'leg3_control_L', 'leg3_control_R']) {
        const p = bone(gltf.scene, name).getWorldPosition(new THREE.Vector3())
        minY = Math.min(minY, p.y)
        maxY = Math.max(maxY, p.y)
        if (name === 'paw_control_L') {
          minX = Math.min(minX, p.x)
          maxX = Math.max(maxX, p.x)
        }
      }
      const knee = jointAngle(gltf.scene, 'leg1_L', 'leg2_L', 'leg3_L')
      minKnee = Math.min(minKnee, knee)
      maxKnee = Math.max(maxKnee, knee)
    }

    expect(minY).toBeLessThan(0.02)
    expect(minY).toBeGreaterThan(-0.025)
    expect(maxY).toBeGreaterThan(0.035)
    // delší krok po dřepu + protrakci lopatky
    expect(maxX - minX).toBeGreaterThan(0.12)
    expect(minKnee).toBeGreaterThan(0.9)
    expect(maxKnee).toBeLessThan(2.9)
  })
})

describe('alternativní kočky', () => {
  it('vuena i procedurální model mají stejných deset klipů', async () => {
    for (const path of ['../public/models/cat_vuena.glb', '../public/models/cat_procedural.glb']) {
      const gltf = await load(path)
      expect(gltf.animations.map((clip) => clip.name).sort()).toEqual([...CLIPS].sort())
    }
  })
})
