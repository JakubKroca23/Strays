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

  const PLANT = 0.006
  const qA = new THREE.Quaternion()
  const qB = new THREE.Quaternion()
  const qC = new THREE.Quaternion()
  const qD = new THREE.Quaternion()
  const euler = new THREE.Euler(0, 0, 0, 'XYZ')
  const head = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const tmp = new THREE.Vector3()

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
   * Posune kořen nohy ve světě po +X (protrakce / retrakce), aby krok
   * přesáhl čistý IK dosah téměř natažené končetiny.
   */
  function slideRoot(spec, worldDx) {
    const bone = bones.get(spec.chain[0])
    bone.position.copy(restPos.get(bone.name))
    if (Math.abs(worldDx) < 1e-6) {
      bone.updateWorldMatrix(true, false)
      return
    }
    bone.parent.updateWorldMatrix(true, false)
    bone.updateWorldMatrix(false, false)
    bone.getWorldPosition(tmp)
    tmp.x += worldDx
    bone.position.copy(bone.parent.worldToLocal(tmp.clone()))
    bone.updateWorldMatrix(false, false)
  }

  /**
   * @param {object} spec
   * @param {number} along posun vůči kloubu po +X (vpřed v modelu)
   * @param {number} y světová výška tlapky
   * @param {number} lift 0..1, ohne nárt při švihu
   * @param {number} [plantHold] 1 = pevný došlap (tlapka rovně), 0 = švih
   */
  function plantLeg(spec, along, y, lift, plantHold = 1 - lift) {
    const joint = bones.get(spec.chain[0])
    joint.updateWorldMatrix(true, false)
    const origin = joint.getWorldPosition(new THREE.Vector3())
    const side = spec.side
    const paw = new THREE.Vector3(origin.x + along, y, origin.z)
    // šířka postoje zůstává z klidové pózy (kloub už ji nese)
    const restTip = worldOfRest(spec.tip)
    const restJoint = worldOfRest(spec.chain[0])
    paw.z = origin.z + (restTip.z - restJoint.z)

    const pole = spec.front
      ? new THREE.Vector3(-1, 0.2, side * 0.4)
      : new THREE.Vector3(1, 0.25, side * 0.35)
    pole.normalize()

    if (spec.front) {
      const [l1, l2] = spec.lens
      const maxLen = (l1 + l2) * 0.992
      const minLen = Math.max(0.06, Math.abs(l1 - l2) + 0.004)
      const goal = clampReach(origin, paw, maxLen, minLen)
      const knee = solve2(origin, goal, l1, l2, pole)
      aim(bones.get(spec.chain[0]), knee)
      aim(bones.get(spec.chain[1]), goal)
      placeControl(spec.control, goal)
      return { paw: goal, knee, origin }
    }

    const [l1, l2, l3] = spec.lens
    // došlap: plochá tlapka; švih: nárt se ohne a zvedne
    const ang = 0.12 * plantHold + (0.38 + 0.4 * lift) * (1 - plantHold)
    const footDir = new THREE.Vector3(Math.sin(ang), -Math.cos(ang), side * 0.025 * lift).normalize()
    const ankleWanted = paw.clone().sub(footDir.clone().multiplyScalar(l3))
    const ankle = clampReach(
      origin,
      ankleWanted,
      (l1 + l2) * 0.992,
      Math.max(0.055, Math.abs(l1 - l2) + 0.003),
    )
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
      const rootAmp = spec.front ? step.rootF : step.rootH
      // protrakce kořene ve směru kroku: kloub jede s tlapkou, dosah se zvětší
      const rootDx = -cyc.off * rootAmp * 2
      slideRoot(spec, rootDx)
      const along0 = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      // off −0.5..0.5: na začátku došlapu je tlapa vpředu a couvá pod tělo
      const along = along0 - cyc.off * amp * 2
      const y = step.plant + cyc.lift * liftAmp
      const hold = cyc.lift < 0.02 ? 1 : 1 - cyc.lift
      out[spec.id] = plantLeg(spec, along, y, cyc.lift, hold)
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
    const glance = Math.sin(TAU * t * 0.17)
    // rx náklon, ry otočení, rz předklon. Kočka míří k +X.
    body(
      0.005 * breath,
      0.012 * glance,
      0.07 * look,
      0.04 * breath,
      [0.008 * glance, -0.025 * look, 0.045 * breath],
      [0.01 * glance, -0.035 * look, 0.03 * breath],
      [-0.015 * glance, 0.1 * look, -0.06 * breath],
    )
    for (const spec of specs) {
      slideRoot(spec, 0)
      const along = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      plantLeg(spec, along, PLANT, 0, 1)
    }
  }

  // Krok (stride*) je půlamplituda relativního posunu tlapky; root* posouvá kyčel/lopatku.
  // Hlubší dřep uvolní horizontální dosah (~14 cm noha je v klidu skoro natažená).
  const gaitWalk = {
    duty: 0.64,
    phases: { HL: 0, FL: 0.28, HR: 0.5, FR: 0.78 },
    strideF: 0.078,
    strideH: 0.07,
    rootF: 0.022,
    rootH: 0.018,
    liftF: 0.042,
    liftH: 0.034,
    plant: PLANT,
    crouch: 0.048,
  }
  const gaitTrot = {
    duty: 0.44,
    phases: { FL: 0, HR: 0, FR: 0.5, HL: 0.5 },
    strideF: 0.086,
    strideH: 0.078,
    rootF: 0.026,
    rootH: 0.022,
    liftF: 0.055,
    liftH: 0.045,
    plant: PLANT,
    crouch: 0.052,
  }
  const gaitRun = {
    duty: 0.3,
    phases: { HL: 0, HR: 0.1, FL: 0.48, FR: 0.58 },
    strideF: 0.095,
    strideH: 0.088,
    rootF: 0.03,
    rootH: 0.028,
    liftF: 0.07,
    liftH: 0.06,
    plant: PLANT,
    crouch: 0.058,
  }

  function poseGait(t, g) {
    const s1 = Math.sin(TAU * t)
    const s2 = Math.sin(TAU * 2 * t)
    const flight = flightAmount(t, g)
    const bob =
      g === gaitRun
        ? 0.016 * Math.cos(TAU * t) + flight * 0.02
        : g === gaitTrot
          ? 0.008 * s2
          : 0.006 * s2
    const yaw = g === gaitRun ? 0.055 * s1 : g === gaitTrot ? 0.05 * s1 : 0.095 * s1
    const roll = g === gaitWalk ? 0.055 * s1 : g === gaitTrot ? 0.03 * s1 : 0.025 * s1
    // cval: hrudník a pánev se ohýbají proti sobě (flex/extend)
    const pitch = g === gaitRun ? -0.16 * s1 + flight * 0.04 : 0.05 * s2
    const flex = g === gaitRun ? 0.24 * s1 : g === gaitTrot ? -0.06 * s2 : -0.045 * s2
    const headPitch = g === gaitRun ? -0.08 * s1 + 0.04 * flight : -0.055 * s2
    const headYaw = -yaw * (g === gaitWalk ? 0.35 : 0.25)
    body(
      -g.crouch + bob,
      roll,
      yaw,
      pitch,
      [0, -yaw * 0.45, flex],
      [0, -yaw * 0.85, g === gaitRun ? 0.12 * s1 : 0.04 * s2],
      [0, headYaw, headPitch],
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
      -0.05 * load + 0.01 * push,
      0,
      0,
      -0.22 * load + 0.16 * push,
      [0, 0, -0.16 * load + 0.12 * push],
      [0, 0, -0.07 * load + 0.06 * push],
      [0, 0, 0.12 * load - 0.1 * push],
    )
    for (const spec of specs) {
      slideRoot(spec, spec.front ? -0.012 * load + 0.018 * push : 0.014 * load - 0.016 * push)
      const along0 = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      const along = along0 + (spec.front ? -0.012 * load + 0.024 * push : 0.014 * load - 0.022 * push)
      const y = PLANT + (spec.front ? 0.024 * push : 0.01 * push)
      plantLeg(spec, along, y, push, 1 - push)
    }
  }

  function poseJumpAir(t) {
    const reach = smoothstep(0.2, 0.85, t)
    const tuck = 1 - reach
    body(
      0.012,
      0,
      0,
      0.18 * tuck + 0.03 * reach,
      [0, 0, 0.14 * tuck],
      [0, 0, 0.06 * tuck],
      [0, 0, -0.08 * tuck + 0.1 * reach],
    )
    for (const spec of specs) {
      slideRoot(spec, spec.front ? 0.02 * reach : -0.015 * tuck)
      const along = spec.front ? 0.012 + 0.05 * reach : -0.012 - 0.035 * tuck
      const y = spec.front ? 0.055 + 0.035 * tuck - 0.022 * reach : 0.045 + 0.055 * tuck
      plantLeg(spec, along, y, 0.45 + 0.45 * tuck, 0)
    }
  }

  function poseJumpLand(t) {
    const hit = Math.sin(Math.PI * Math.min(1, t * 1.15))
    body(
      -0.04 * hit,
      0,
      0,
      -0.16 * hit,
      [0, 0, -0.12 * hit],
      [0, 0, -0.05 * hit],
      [0, 0, 0.12 * hit],
    )
    for (const spec of specs) {
      slideRoot(spec, spec.front ? 0.016 * hit : -0.008 * hit)
      const along0 = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      const along = along0 + (spec.front ? 0.022 * hit : -0.006 * hit)
      plantLeg(spec, along, PLANT, 0, 1)
    }
  }

  function poseMeow(t) {
    const u = Math.sin(Math.PI * Math.min(1, t * 1.05))
    body(0.006 * u, 0, 0.02 * u, 0.07 * u, [0, 0, 0.05 * u], [0, 0, 0.06 * u], [0, 0.04 * u, 0.3 * u])
    for (const spec of specs) {
      slideRoot(spec, 0)
      const along = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      plantLeg(spec, along, PLANT, 0, 1)
    }
  }

  function poseSit(t) {
    const u = smoothstep(0, 0.6, t)
    const look = Math.sin(TAU * (t - 0.45) * 0.7) * smoothstep(0.5, 0.75, t)
    body(
      -0.045 * u,
      0,
      0.09 * look,
      0.32 * u,
      [0, 0, 0.14 * u],
      [0, -0.045 * look, 0.055 * u],
      [0, 0.12 * look, 0.05 * u],
    )
    for (const spec of specs) {
      slideRoot(spec, spec.front ? 0 : 0.03 * u)
      const along0 = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      const along = spec.front ? along0 : along0 + 0.06 * u
      const y = spec.front ? PLANT : PLANT + 0.012 * u
      plantLeg(spec, along, y, 0, 1)
    }
  }

  function poseScratch(t) {
    const hit = Math.sin(Math.PI * Math.min(1, t * 1.15))
    body(-0.008 * hit, 0.07 * hit, 0, -0.05 * hit, [0, 0, 0], [0, 0, 0], [0.06 * hit, 0.05 * hit, -0.12 * hit])
    for (const spec of specs) {
      const along0 = worldOfRest(spec.tip).x - worldOfRest(spec.chain[0]).x
      if (spec.id === 'FR') {
        slideRoot(spec, 0.02 * hit)
        const along = along0 + 0.045 * hit
        const y = PLANT + 0.05 * (1 - hit) * smoothstep(0, 0.25, t)
        plantLeg(spec, along, Math.max(PLANT, y), 1 - hit, hit)
      } else {
        slideRoot(spec, 0)
        plantLeg(spec, along0, PLANT, 0, 1)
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
        if (tr.prev && tr.prev.dot(q) < 0) {
          // Three r187: Quaternion.negate() už není
          q.x = -q.x
          q.y = -q.y
          q.z = -q.z
          q.w = -q.w
        }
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
