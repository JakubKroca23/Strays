/**
 * IK bake pro výchozí ginger kočku.
 *
 * Retarget rotací nechal tlapky (paw3 / feet) na místě — jsou děti IK ovladačů,
 * ne nohou — a nohy se k nim nenapojily. Tohle přepíše 10 klipů v
 * public/models/cat.glb: fáze kroků jsou kočičí (laterální sekvence, klus,
 * rotary cval), cíle tlapek jedou přes paw_control_* a leg3_control_*,
 * řetězce se dopočítají 2kostním IK. Mesh, textury a názvy kostí se nemění.
 *
 *   node tools/ginger_ik.mjs
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as THREE from 'three'

const GLB = new URL('../public/models/cat.glb', import.meta.url)
const TAU = Math.PI * 2
const FPS = 30

const CLIPS = [
  ['idle', 2.0],
  ['walk', 0.9],
  ['trot', 0.62],
  ['run', 0.44],
  ['jump_start', 0.16],
  ['jump_air', 0.45],
  ['jump_land', 0.28],
  ['meow', 0.8],
  ['sit', 1.6],
  ['scratch', 1.0],
]

function smoothstep(a, b, x) {
  if (a === b) return x < a ? 0 : 1
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

function frac(x) {
  return x - Math.floor(x)
}

/** s 0..1 → posun kroku −0.5..0.5 a zvednutí 0..1. Stejný tvar jako rig_cat. */
function gaitCycle(s, duty) {
  if (s < duty) return { off: s / duty - 0.5, lift: 0 }
  const v = (s - duty) / (1 - duty)
  const e = smoothstep(0, 1, v)
  return { off: 0.5 - e, lift: Math.sin(Math.PI * v) }
}

function loadGltf(buf) {
  globalThis.self = globalThis
  const loader = new GLTFLoader()
  return new Promise((resolve, reject) => {
    loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', resolve, reject)
  })
}

function parseGlb(buf) {
  const jsonLen = buf.readUInt32LE(12)
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  const binStart = 20 + jsonLen
  const binLen = buf.readUInt32LE(binStart)
  const bin = Buffer.from(buf.subarray(binStart + 8, binStart + 8 + binLen))
  return { json, bin }
}

function sanitize(name) {
  return name.replace(/\s/g, '_').replace(/[\[\].:/]/g, '')
}

function clampReach(origin, target, maxLen, minLen) {
  const delta = target.clone().sub(origin)
  const d = delta.length()
  if (d < 1e-6) return origin.clone().add(new THREE.Vector3(0, -minLen, 0))
  const c = Math.min(maxLen, Math.max(minLen, d))
  return origin.clone().add(delta.multiplyScalar(c / d))
}

function solve2(origin, target, l1, l2, pole) {
  const v = target.clone().sub(origin)
  let d = v.length()
  if (d < 1e-6) {
    v.set(0, -1, 0)
    d = 1
  }
  const maxD = (l1 + l2) * 0.999
  const minD = Math.abs(l1 - l2) + 0.001
  const dCl = Math.min(maxD, Math.max(minD, d))
  const vdir = v.multiplyScalar(1 / d)
  const cosA = (l1 * l1 + dCl * dCl - l2 * l2) / (2 * l1 * dCl)
  const a = Math.acos(Math.min(1, Math.max(-1, cosA)))
  const axis = new THREE.Vector3().crossVectors(vdir, pole)
  if (axis.lengthSq() < 1e-10) axis.set(0, 0, 1)
  else axis.normalize()
  const kdir = vdir.clone().applyAxisAngle(axis, a)
  return origin.clone().add(kdir.multiplyScalar(l1))
}

async function main() {
  const file = readFileSync(GLB)
  const { json, bin } = parseGlb(file)
  const gltf = await loadGltf(file)
  const scene = gltf.scene
  scene.updateMatrixWorld(true)

  const bones = new Map()
  scene.traverse((obj) => {
    if (obj.isBone) bones.set(obj.name, obj)
  })

  const nodeOf = new Map()
  json.nodes.forEach((node, index) => {
    if (node.name) nodeOf.set(sanitize(node.name), index)
  })

  const restPos = new Map()
  const restQuat = new Map()
  for (const [name, bone] of bones) {
    restPos.set(name, bone.position.clone())
    restQuat.set(name, bone.quaternion.clone())
  }

  const pelvis = bones.get('pelvis')
  const before = pelvis.getWorldPosition(new THREE.Vector3())
  pelvis.position.y += 0.02
  pelvis.updateWorldMatrix(true, false)
  const after = pelvis.getWorldPosition(new THREE.Vector3())
  pelvis.position.y -= 0.02
  pelvis.updateWorldMatrix(true, false)
  if (Math.abs(after.y - before.y - 0.02) > 1e-3) {
    throw new Error('pánev nemá lokální Y nahoru, IK bake by seděl mimo svět')
  }

  function worldOf(name) {
    return bones.get(name).getWorldPosition(new THREE.Vector3())
  }

  function dist(a, b) {
    return worldOf(a).distanceTo(worldOf(b))
  }

  const specs = [
    {
      id: 'FL',
      front: true,
      side: -1,
      chain: ['paw1_L', 'paw2_L'],
      control: 'paw_control_L',
      tip: 'paw3_L',
      lens: [dist('paw1_L', 'paw2_L'), dist('paw2_L', 'paw3_L')],
    },
    {
      id: 'FR',
      front: true,
      side: 1,
      chain: ['paw1_R', 'paw2_R'],
      control: 'paw_control_R',
      tip: 'paw3_R',
      lens: [dist('paw1_R', 'paw2_R'), dist('paw2_R', 'paw3_R')],
    },
    {
      id: 'HL',
      front: false,
      side: -1,
      chain: ['leg1_L', 'leg2_L', 'leg3_L'],
      control: 'leg3_control_L',
      tip: 'feet_L',
      lens: [dist('leg1_L', 'leg2_L'), dist('leg2_L', 'leg3_L'), dist('leg3_L', 'feet_L')],
    },
    {
      id: 'HR',
      front: false,
      side: 1,
      chain: ['leg1_R', 'leg2_R', 'leg3_R'],
      control: 'leg3_control_R',
      tip: 'feet_R',
      lens: [dist('leg1_R', 'leg2_R'), dist('leg3_R', 'leg2_R') ? dist('leg2_R', 'leg3_R') : 0, dist('leg3_R', 'feet_R')],
    },
  ]
  specs[3].lens = [dist('leg1_R', 'leg2_R'), dist('leg2_R', 'leg3_R'), dist('leg3_R', 'feet_R')]

  const PLANT = 0.007
  const qA = new THREE.Quaternion()
  const qB = new THREE.Quaternion()
  const qC = new THREE.Quaternion()
  const qD = new THREE.Quaternion()
  const euler = new THREE.Euler(0, 0, 0, 'XYZ')
  const head = new THREE.Vector3()
  const dir = new THREE.Vector3()

  function resetPose() {
    for (const [name, bone] of bones) {
      bone.position.copy(restPos.get(name))
      bone.quaternion.copy(restQuat.get(name))
    }
    scene.updateMatrixWorld(true)
  }

  function addWorldRot(bone, rx, ry, rz) {
    if (rx === 0 && ry === 0 && rz === 0) return
    bone.parent.updateWorldMatrix(true, false)
    const parentQ = bone.parent.getWorldQuaternion(qA)
    const restWorld = qB.copy(parentQ).multiply(restQuat.get(bone.name))
    euler.set(rx, ry, rz, 'XYZ')
    qC.setFromEuler(euler)
    const newWorld = qC.multiply(restWorld)
    const local = qD.copy(parentQ).invert().multiply(newWorld)
    bone.quaternion.copy(local)
    bone.updateWorldMatrix(false, false)
  }

  function aim(bone, target) {
    bone.parent.updateWorldMatrix(true, false)
    bone.updateWorldMatrix(false, false)
    bone.getWorldPosition(head)
    dir.copy(target).sub(head)
    if (dir.lengthSq() < 1e-10) return
    dir.normalize()
    const parentQ = bone.parent.getWorldQuaternion(qA)
    const restWorld = qB.copy(parentQ).multiply(restQuat.get(bone.name))
    const restY = dir.clone().set(0, 1, 0).applyQuaternion(restWorld)
    qC.setFromUnitVectors(restY, dir)
    const newWorld = qC.multiply(restWorld)
    bone.quaternion.copy(qD.copy(parentQ).invert().multiply(newWorld))
    bone.updateWorldMatrix(false, false)
  }

  function placeControl(name, world) {
    const bone = bones.get(name)
    bone.parent.updateWorldMatrix(true, false)
    bone.position.copy(bone.parent.worldToLocal(world.clone()))
    bone.quaternion.copy(restQuat.get(name))
    bone.updateWorldMatrix(false, false)
  }

  /**
   * @param {object} spec
   * @param {number} along posun vůči kloubu po +X (vpřed v modelu)
   * @param {number} y světová výška tlapky
   * @param {number} lift 0..1, ohne nárt při švihu
   */
  function plantLeg(spec, along, y, lift) {
    const joint = bones.get(spec.chain[0])
    joint.updateWorldMatrix(true, false)
    const origin = joint.getWorldPosition(new THREE.Vector3())
    const side = spec.side
    const paw = new THREE.Vector3(origin.x + along, y, origin.z + side * 0.0)
    // šířka postoje zůstává z klidové pózy (kloub už ji nese)
    const restTip = worldOfRest(spec.tip)
    const restJoint = worldOfRest(spec.chain[0])
    paw.z = origin.z + (restTip.z - restJoint.z)

    const pole = spec.front
      ? new THREE.Vector3(-1, 0.15, side * 0.35)
      : new THREE.Vector3(1, 0.2, side * 0.3)
    pole.normalize()

    if (spec.front) {
      const [l1, l2] = spec.lens
      const goal = clampReach(origin, paw, (l1 + l2) * 0.985, Math.max(0.078, Math.abs(l1 - l2) + 0.004))
      const knee = solve2(origin, goal, l1, l2, pole)
      aim(bones.get(spec.chain[0]), knee)
      aim(bones.get(spec.chain[1]), goal)
      placeControl(spec.control, goal)
      return { paw: goal, knee, origin }
    }

    const [l1, l2, l3] = spec.lens
    const ang = 0.28 + 0.32 * lift
    const footDir = new THREE.Vector3(Math.sin(ang), -Math.cos(ang), side * 0.02 * lift).normalize()
    const ankleWanted = paw.clone().sub(footDir.clone().multiplyScalar(l3))
    const ankle = clampReach(origin, ankleWanted, (l1 + l2) * 0.985, Math.max(0.07, Math.abs(l1 - l2) + 0.003))
    const goal = ankle.clone().add(footDir.clone().multiplyScalar(l3))
    const knee = solve2(origin, ankle, l1, l2, pole)
    aim(bones.get(spec.chain[0]), knee)
    aim(bones.get(spec.chain[1]), ankle)
    aim(bones.get(spec.chain[2]), goal)
    placeControl(spec.control, goal)
    return { paw: goal, knee, origin }
  }

  const restWorld = new Map()
  for (const [name] of bones) restWorld.set(name, worldOf(name).clone())
  function worldOfRest(name) {
    return restWorld.get(name)
  }

  const spine = {
    pelvis: bones.get('pelvis'),
    s1: bones.get('Bone001'),
    s2: bones.get('Bone002'),
    head: bones.get('Bone004'),
  }

  function body(dy, rx, ry, rz, s1, s2, hd) {
    const p = spine.pelvis
    p.position.copy(restPos.get('pelvis'))
    p.position.y += dy
    p.updateWorldMatrix(true, false)
    addWorldRot(p, rx, ry, rz)
    addWorldRot(spine.s1, s1[0], s1[1], s1[2])
    addWorldRot(spine.s2, s2[0], s2[1], s2[2])
    addWorldRot(spine.head, hd[0], hd[1], hd[2])
    scene.updateMatrixWorld(true)
  }

  const z = [0, 0, 0]

  function legs(step) {
    const out = {}
    for (const spec of specs) {
      const ph = step.phases[spec.id]
      const s = frac(step.t + ph)
      const cyc = gaitCycle(s, step.duty)
      const amp = spec.front ? step.strideF : step.strideH
      const liftAmp = spec.front ? step.liftF : step.liftH
      const along0 = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      // off −0.5..0.5: na začátku došlapu je tlapa vpředu a couvá pod tělo
      const along = along0 - cyc.off * amp * 2
      const y = step.plant + cyc.lift * liftAmp
      out[spec.id] = plantLeg(spec, along, y, cyc.lift)
    }
    return out
  }

  function pose(name, t) {
    resetPose()
    if (name === 'idle') poseIdle(t)
    else if (name === 'walk') poseGait(t, gaitWalk)
    else if (name === 'trot') poseGait(t, gaitTrot)
    else if (name === 'run') poseGait(t, gaitRun)
    else if (name === 'jump_start') poseJumpStart(t)
    else if (name === 'jump_air') poseJumpAir(t)
    else if (name === 'jump_land') poseJumpLand(t)
    else if (name === 'meow') poseMeow(t)
    else if (name === 'sit') poseSit(t)
    else if (name === 'scratch') poseScratch(t)
    else throw new Error(name)
    scene.updateMatrixWorld(true)
  }

  function poseIdle(t) {
    const breath = Math.sin(TAU * t)
    const look = Math.sin(TAU * t * 0.35)
    // rx náklon, ry otočení, rz předklon. Kočka míří k +X.
    body(
      0.004 * breath,
      0,
      0.06 * look,
      0.035 * breath,
      [0, -0.02 * look, 0.04 * breath],
      [0, -0.03 * look, 0.025 * breath],
      [0, 0.08 * look, -0.05 * breath],
    )
    for (const spec of specs) {
      const along = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      plantLeg(spec, along, PLANT, 0)
    }
  }

  const gaitWalk = {
    duty: 0.62,
    phases: { HL: 0, FL: 0.25, HR: 0.5, FR: 0.75 },
    strideF: 0.055,
    strideH: 0.046,
    liftF: 0.036,
    liftH: 0.028,
    plant: PLANT,
    crouch: 0.022,
  }
  const gaitTrot = {
    duty: 0.46,
    phases: { FL: 0, HR: 0, FR: 0.5, HL: 0.5 },
    strideF: 0.06,
    strideH: 0.05,
    liftF: 0.048,
    liftH: 0.038,
    plant: PLANT,
    crouch: 0.026,
  }
  const gaitRun = {
    duty: 0.34,
    phases: { HL: 0, HR: 0.08, FL: 0.5, FR: 0.58 },
    strideF: 0.064,
    strideH: 0.054,
    liftF: 0.06,
    liftH: 0.05,
    plant: PLANT,
    crouch: 0.03,
  }

  function poseGait(t, g) {
    const s1 = Math.sin(TAU * t)
    const s2 = Math.sin(TAU * 2 * t)
    const flight = flightAmount(t, g)
    const bob = g === gaitRun ? 0.012 * Math.cos(TAU * t) : 0.005 * s2
    const yaw = g === gaitRun ? 0.045 * s1 : g === gaitTrot ? 0.04 * s1 : 0.08 * s1
    const roll = g === gaitWalk ? 0.045 * s1 : 0.02 * s1
    const pitch = g === gaitRun ? -0.12 * s1 : 0.04 * s2
    const flex = g === gaitRun ? 0.18 * s1 : -0.05 * s2
    body(
      -g.crouch + bob + flight * 0.012,
      roll,
      yaw,
      pitch,
      [0, -yaw * 0.4, flex],
      [0, -yaw * 0.75, g === gaitRun ? 0.08 * s1 : 0.03 * s2],
      [0, -yaw * 0.2, g === gaitRun ? -0.05 * s1 : -0.045 * s2],
    )
    legs({ ...g, t })
  }

  function flightAmount(t, g) {
    let stance = 0
    for (const spec of specs) {
      const s = frac(t + g.phases[spec.id])
      if (s < g.duty) stance += 1
    }
    return stance === 0 ? 1 : 0
  }

  function poseJumpStart(t) {
    const load = Math.sin(Math.PI * Math.min(1, t / 0.62))
    const push = smoothstep(0.55, 1, t)
    body(
      -0.04 * load + 0.008 * push,
      0,
      0,
      -0.2 * load + 0.14 * push,
      [0, 0, -0.14 * load + 0.1 * push],
      [0, 0, -0.06 * load + 0.05 * push],
      [0, 0, 0.1 * load - 0.08 * push],
    )
    for (const spec of specs) {
      const along0 = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      const along = along0 + (spec.front ? -0.01 * load + 0.02 * push : 0.012 * load - 0.02 * push)
      const y = PLANT + (spec.front ? 0.02 * push : 0.008 * push)
      plantLeg(spec, along, y, push)
    }
  }

  function poseJumpAir(t) {
    const reach = smoothstep(0.2, 0.85, t)
    const tuck = 1 - reach
    body(
      0.01,
      0,
      0,
      0.16 * tuck + 0.02 * reach,
      [0, 0, 0.12 * tuck],
      [0, 0, 0.05 * tuck],
      [0, 0, -0.06 * tuck + 0.08 * reach],
    )
    for (const spec of specs) {
      const along = spec.front ? 0.01 + 0.045 * reach : -0.01 - 0.03 * tuck
      const y = spec.front ? 0.05 + 0.03 * tuck - 0.02 * reach : 0.04 + 0.05 * tuck
      plantLeg(spec, along, y, 0.4 + 0.4 * tuck)
    }
  }

  function poseJumpLand(t) {
    const hit = Math.sin(Math.PI * Math.min(1, t * 1.15))
    body(
      -0.032 * hit,
      0,
      0,
      -0.14 * hit,
      [0, 0, -0.1 * hit],
      [0, 0, -0.04 * hit],
      [0, 0, 0.1 * hit],
    )
    for (const spec of specs) {
      const along0 = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      const along = along0 + (spec.front ? 0.02 * hit : -0.005 * hit)
      plantLeg(spec, along, PLANT, 0)
    }
  }

  function poseMeow(t) {
    const u = Math.sin(Math.PI * Math.min(1, t * 1.05))
    body(0.006 * u, 0, 0, 0.06 * u, [0, 0, 0.04 * u], [0, 0, 0.05 * u], [0, 0, 0.26 * u])
    for (const spec of specs) {
      const along = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      plantLeg(spec, along, PLANT, 0)
    }
  }

  function poseSit(t) {
    const u = smoothstep(0, 0.6, t)
    const look = Math.sin(TAU * (t - 0.45) * 0.7) * smoothstep(0.5, 0.75, t)
    body(
      -0.04 * u,
      0,
      0.08 * look,
      0.3 * u,
      [0, 0, 0.12 * u],
      [0, -0.04 * look, 0.05 * u],
      [0, 0.1 * look, 0.04 * u],
    )
    for (const spec of specs) {
      const along0 = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      const along = spec.front ? along0 : along0 + 0.055 * u
      const y = spec.front ? PLANT : PLANT + 0.01 * u
      plantLeg(spec, along, y, 0)
    }
  }

  function poseScratch(t) {
    const hit = Math.sin(Math.PI * Math.min(1, t * 1.15))
    body(-0.006 * hit, 0.06 * hit, 0, -0.04 * hit, [0, 0, 0], [0, 0, 0], [0.05 * hit, 0.04 * hit, -0.1 * hit])
    for (const spec of specs) {
      const along0 = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      if (spec.id === 'FR') {
        const along = along0 + 0.04 * hit
        const y = PLANT + 0.045 * (1 - hit) * smoothstep(0, 0.25, t)
        plantLeg(spec, along, Math.max(PLANT, y), 1 - hit)
      } else {
        plantLeg(spec, along0, PLANT, 0)
      }
    }
  }

  const keyed = [
    'pelvis',
    'Bone001',
    'Bone002',
    'Bone004',
    'paw1_L',
    'paw2_L',
    'paw1_R',
    'paw2_R',
    'leg1_L',
    'leg2_L',
    'leg3_L',
    'leg1_R',
    'leg2_R',
    'leg3_R',
    'paw_control_L',
    'paw_control_R',
    'leg3_control_L',
    'leg3_control_R',
  ]

  const clipsOut = []
  const report = []

  for (const [name, duration] of CLIPS) {
    const n = Math.max(1, Math.round(duration * FPS))
    const times = new Float32Array(n + 1)
    const tracks = new Map()
    for (const boneName of keyed) {
      tracks.set(boneName, {
        q: new Float32Array((n + 1) * 4),
        p: new Float32Array((n + 1) * 3),
        prev: null,
      })
    }
    let minY = Infinity
    let maxY = -Infinity
    let minX = new Map(specs.map((s) => [s.id, Infinity]))
    let maxX = new Map(specs.map((s) => [s.id, -Infinity]))
    let kneeBack = 0
    let kneeFwd = 0
    let samples = 0

    for (let i = 0; i <= n; i++) {
      const t = i / n
      times[i] = t * duration
      pose(name, t)
      for (const boneName of keyed) {
        const bone = bones.get(boneName)
        const tr = tracks.get(boneName)
        const q = bone.quaternion.clone()
        if (q.lengthSq() < 1e-8) q.identity()
        else q.normalize()
        if (tr.prev && tr.prev.dot(q) < 0) q.negate()
        tr.prev = q.clone()
        tr.q.set([q.x, q.y, q.z, q.w], i * 4)
        tr.p.set([bone.position.x, bone.position.y, bone.position.z], i * 3)
      }
      if (name === 'walk' || name === 'trot' || name === 'run') {
        for (const spec of specs) {
          const p = worldOf(spec.control)
          minY = Math.min(minY, p.y)
          maxY = Math.max(maxY, p.y)
          minX.set(spec.id, Math.min(minX.get(spec.id), p.x))
          maxX.set(spec.id, Math.max(maxX.get(spec.id), p.x))
          const kneeName = spec.front ? spec.chain[1] : spec.chain[1]
          const knee = worldOf(kneeName)
          const origin = worldOf(spec.chain[0])
          if (spec.front) {
            if (knee.x < origin.x - 0.004) kneeBack += 1
          } else if (knee.x > origin.x + 0.002) kneeFwd += 1
          samples += 1
        }
      }
    }
    clipsOut.push({ name, duration, times, tracks })
    if (samples > 0) {
      const ranges = specs.map((s) => `${s.id}:${(maxX.get(s.id) - minX.get(s.id)).toFixed(3)}`).join(' ')
      report.push(
        `${name.padEnd(11)} y ${minY.toFixed(3)}..${maxY.toFixed(3)}  dx ${ranges}  kneeF-back ${kneeBack} kneeH-fwd ${kneeFwd}`,
      )
    } else {
      report.push(`${name.padEnd(11)} ${n + 1} snímků`)
    }
  }

  // zápis: staré animace se zahodí, mesh a textury zůstávají, nové stopy se připojí na konec BIN
  const views = json.bufferViews
  const accessors = json.accessors
  let cursor = bin.length
  const chunks = [bin]

  function align(n) {
    const pad = (4 - (cursor % 4)) % 4
    if (pad) {
      chunks.push(Buffer.alloc(pad))
      cursor += pad
    }
    return n
  }

  function pushFloats(data, type) {
    align(4)
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
    const viewIndex = views.length
    views.push({
      buffer: 0,
      byteOffset: cursor,
      byteLength: bytes.length,
    })
    const comps = type === 'SCALAR' ? 1 : type === 'VEC3' ? 3 : 4
    const count = data.length / comps
    const min = new Array(comps).fill(Infinity)
    const max = new Array(comps).fill(-Infinity)
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < comps; k++) {
        const v = data[i * comps + k]
        if (v < min[k]) min[k] = v
        if (v > max[k]) max[k] = v
      }
    }
    const accessorIndex = accessors.length
    accessors.push({
      bufferView: viewIndex,
      componentType: 5126,
      count,
      type,
      min,
      max,
    })
    chunks.push(bytes)
    cursor += bytes.length
    return accessorIndex
  }

  json.animations = clipsOut.map((clip) => {
    const samplers = []
    const channels = []
    const timeAcc = pushFloats(clip.times, 'SCALAR')
    for (const boneName of keyed) {
      const node = nodeOf.get(boneName)
      if (node === undefined) throw new Error(`chybí uzel ${boneName}`)
      const tr = clip.tracks.get(boneName)
      const rot = pushFloats(tr.q, 'VEC4')
      const pos = pushFloats(tr.p, 'VEC3')
      const rotSampler = samplers.length
      samplers.push({ input: timeAcc, output: rot, interpolation: 'LINEAR' })
      channels.push({ sampler: rotSampler, target: { node, path: 'rotation' } })
      const posSampler = samplers.length
      samplers.push({ input: timeAcc, output: pos, interpolation: 'LINEAR' })
      channels.push({ sampler: posSampler, target: { node, path: 'translation' } })
    }
    return { name: clip.name, channels, samplers }
  })

  const newBin = Buffer.concat(chunks)
  json.buffers[0].byteLength = newBin.length

  const jsonBuf = Buffer.from(JSON.stringify(json))
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4
  const jsonChunk = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)])
  const binPad = (4 - (newBin.length % 4)) % 4
  const binChunk = binPad ? Buffer.concat([newBin, Buffer.alloc(binPad)]) : newBin
  const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length
  const out = Buffer.alloc(total)
  out.writeUInt32LE(0x46546c67, 0)
  out.writeUInt32LE(2, 4)
  out.writeUInt32LE(total, 8)
  out.writeUInt32LE(jsonChunk.length, 12)
  out.writeUInt32LE(0x4e4f534a, 16)
  jsonChunk.copy(out, 20)
  const binHeader = 20 + jsonChunk.length
  out.writeUInt32LE(binChunk.length, binHeader)
  out.writeUInt32LE(0x004e4942, binHeader + 4)
  binChunk.copy(out, binHeader + 8)
  writeFileSync(GLB, out)

  console.log(report.join('\n'))
  console.log('[ik] zapsáno', GLB.pathname, out.length)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
