#!/usr/bin/env node
/**
 * validate_glb.mjs — validace exportovaného cat.glb bez závislostí.
 *
 *   node tools/blender/validate_glb.mjs [cesta.glb]
 *
 * Kontroluje:
 *  - rig contract: všechny kosti (nody) existují
 *  - skin: existuje skin, mesh má JOINTS_0/WEIGHTS_0, jointy sedí na kosti
 *  - animace: všech 10 klipů, nenulová délka, kanály na kosti
 *  - rozměry: nejdelší osa 0,4–1,2 m, Y-up (výška na Y, délka na Z)
 */

import { readFileSync } from "node:fs";

const CONTRACT = [
  "root", "hips",
  "spine_01", "spine_02", "chest",
  "neck", "head", "jaw",
  "ear_L", "ear_R",
  "FL_upper", "FL_lower", "FL_foot",
  "FR_upper", "FR_lower", "FR_foot",
  "HL_upper", "HL_lower", "HL_foot",
  "HR_upper", "HR_lower", "HR_foot",
  "tail_01", "tail_02", "tail_03", "tail_04", "tail_05",
];

const CLIPS = [
  "idle", "walk", "trot", "run", "jump_start",
  "jump_air", "jump_land", "meow", "sit", "scratch",
];

const EXPECTED = { idle: 2.0, walk: 0.9, trot: 0.62, run: 0.44, sit: 1.6, scratch: 1.0, meow: 0.8 };

const path = process.argv[2] ?? "public/models/cat_procedural.glb";
const buf = readFileSync(path);

// --- rozbalení GLB ---------------------------------------------------------
if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("není GLB (magic)");
const version = buf.readUInt32LE(4);
const total = buf.readUInt32LE(8);
let offset = 12;
let json = null;
let bin = null;
while (offset < total) {
  const len = buf.readUInt32LE(offset);
  const type = buf.readUInt32LE(offset + 4);
  const data = buf.subarray(offset + 8, offset + 8 + len);
  if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(data));
  if (type === 0x004e4942) bin = data;
  offset += 8 + len + ((4 - (len % 4)) % 4);
}
if (!json) throw new Error("chybí JSON chunk");

const problems = [];
const notes = [];
const fail = (m) => problems.push(m);
const ok = (m) => notes.push(m);

ok(`GLB v${version}, ${(buf.length / 1048576).toFixed(2)} MB, ${json.nodes?.length ?? 0} nodů, ${json.meshes?.length ?? 0} meshů`);

// --- matice nodů -----------------------------------------------------------
const nodes = json.nodes ?? [];
const nodeName = nodes.map((n, i) => n.name ?? `#${i}`);
const parentOf = new Int32Array(nodes.length).fill(-1);
nodes.forEach((n, i) => (n.children ?? []).forEach((c) => (parentOf[c] = i)));

function mat4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
function mul(a, b) { // a*b, column-major
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  return out;
}
function localMatrix(n) {
  if (n.matrix) return n.matrix.slice();
  const t = n.translation ?? [0, 0, 0];
  const q = n.rotation ?? [0, 0, 0, 1];
  const s = n.scale ?? [1, 1, 1];
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}
const worldCache = new Map();
function worldMatrix(i, seen = new Set()) {
  if (worldCache.has(i)) return worldCache.get(i);
  if (seen.has(i)) return mat4Identity();
  seen.add(i);
  const local = localMatrix(nodes[i]);
  const p = parentOf[i];
  const m = p >= 0 ? mul(worldMatrix(p, seen), local) : local;
  worldCache.set(i, m);
  return m;
}
function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

// --- 1) kosti z rig contractu ---------------------------------------------
const names = new Set(nodeName);
const missingBones = CONTRACT.filter((b) => !names.has(b));
if (missingBones.length) fail(`chybí kosti: ${missingBones.join(", ")}`);
else ok(`všech ${CONTRACT.length} kostí rig contractu je v souboru`);

// --- 2) skin ---------------------------------------------------------------
const skins = json.skins ?? [];
if (!skins.length) fail("žádný skin v souboru");
else {
  const skin = skins[0];
  const joints = skin.joints ?? [];
  ok(`skin '${skin.name ?? ""}' s ${joints.length} jointy`);
  const jointNames = joints.map((j) => nodeName[j]);
  const missingJoints = CONTRACT.filter((b) => !jointNames.includes(b));
  if (missingJoints.length) fail(`skin neobsahuje kosti: ${missingJoints.join(", ")}`);

  let skinned = 0;
  let badPrim = 0;
  let maxJoint = 0;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const a = prim.attributes ?? {};
      if (a.JOINTS_0 === undefined || a.WEIGHTS_0 === undefined) {
        badPrim++;
        continue;
      }
      skinned++;
      const acc = json.accessors[a.JOINTS_0];
      maxJoint = Math.max(maxJoint, acc.count);
    }
  }
  if (!skinned) fail("žádný primitiv nemá JOINTS_0/WEIGHTS_0");
  else ok(`skinovaných primitiv: ${skinned}${badPrim ? ` (neskinovaných: ${badPrim})` : ""}`);
  if (badPrim) fail(`${badPrim} primitiv bez JOINTS_0/WEIGHTS_0`);

  // každý vertex má aspoň jeden nenulový joint
  const prim = json.meshes.flatMap((m) => m.primitives)[0];
  if (prim && prim.attributes.JOINTS_0 !== undefined) {
    const wa = json.accessors[prim.attributes.WEIGHTS_0];
    const wv = readAccessor(wa);
    let unweighted = 0;
    const n = wa.count;
    const comps = wa.type === "VEC4" ? 4 : 3;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = 0; k < comps; k++) s += wv[i * comps + k];
      if (s < 0.5) unweighted++;
    }
    if (unweighted) fail(`${unweighted} vertexů s nulovou vahou v prvním primitivu`);
    else ok(`váhy: 0 vertexů bez váhy (${n} kontrolováno)`);
  }
}

// --- 3) animace ------------------------------------------------------------
const anims = json.animations ?? [];
const animNames = anims.map((a) => a.name ?? "");
const missing = CLIPS.filter((c) => !animNames.includes(c));
if (missing.length) fail(`chybí animace: ${missing.join(", ")}`);

function readAccessor(acc) {
  const bv = json.bufferViews[acc.bufferView];
  const compSize = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type];
  const numComp = compSize;
  const count = acc.count;
  const stride = bv.byteStride ?? numComp * 4;
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Float32Array(count * numComp);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < numComp; c++) {
      out[i * numComp + c] = bin.readFloatLE(base + i * stride + c * 4);
    }
  }
  return out;
}

for (const a of anims) {
  const name = a.name ?? "";
  let dur = 0;
  let keys = 0;
  for (const s of a.samplers ?? []) {
    const acc = json.accessors[s.input];
    dur = Math.max(dur, acc.max?.[0] ?? 0);
    keys += acc.count;
  }
  const targets = (a.channels ?? []).map((c) => nodeName[c.target.node]);
  const boneTargets = targets.filter((t) => CONTRACT.includes(t));
  if (dur <= 0.01) fail(`animace ${name}: nulová délka`);
  if (!boneTargets.length) fail(`animace ${name}: neanimuje žádnou kost`);
  const want = EXPECTED[name];
  const durStr = dur.toFixed(3);
  const wantStr = want ? ` (čekáno ${want.toFixed(2)})` : "";
  const off = want ? Math.abs(dur - want) : 0;
  if (want && off > 0.051) fail(`animace ${name}: délka ${durStr}s${wantStr}`);
  ok(`animace ${name.padEnd(11)} ${durStr}s${wantStr}  klíčů ${keys}, kostí ${boneTargets.length}`);
}

// --- 4) rozměry / orientace ----------------------------------------------
let lo = [Infinity, Infinity, Infinity];
let hi = [-Infinity, -Infinity, -Infinity];
nodes.forEach((n, i) => {
  if (n.mesh === undefined) return;
  const m = worldMatrix(i);
  for (const prim of json.meshes[n.mesh].primitives ?? []) {
    const acc = json.accessors[prim.attributes.POSITION];
    if (!acc?.min || !acc?.max) continue;
    for (let bx = 0; bx < 2; bx++)
      for (let by = 0; by < 2; by++)
        for (let bz = 0; bz < 2; bz++) {
          const p = transformPoint(m, [
            bx ? acc.max[0] : acc.min[0],
            by ? acc.max[1] : acc.min[1],
            bz ? acc.max[2] : acc.min[2],
          ]);
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], p[k]);
            hi[k] = Math.max(hi[k], p[k]);
          }
        }
  }
});
const size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
const longest = Math.max(...size);
ok(`rozměry X=${size[0].toFixed(3)} Y=${size[1].toFixed(3)} Z=${size[2].toFixed(3)} m`);
if (longest < 0.4 || longest > 1.2) fail(`nejdelší osa ${longest.toFixed(3)} m mimo rozsah 0,4–1,2 m`);
if (Math.abs(lo[1]) > 0.12) fail(`model nezačíná na zemi (min Y = ${lo[1].toFixed(3)})`);
// Y-up: výška (Y) musí být větší než šířka (X) a kratší než délka (Z)
if (!(size[1] > size[0] * 1.1)) fail(`Y nevypadá jako výška (Y=${size[1].toFixed(3)}, X=${size[0].toFixed(3)})`);
if (!(size[2] > size[1])) fail(`Z nevypadá jako délka (Z=${size[2].toFixed(3)}, Y=${size[1].toFixed(3)})`);
if (problems.length === 0) ok("orientace Y-up ✓ (výška na Y, délka na Z)");

// --- výstup ----------------------------------------------------------------
console.log(`\n=== ${path} ===`);
for (const n of notes) console.log("  ✓ " + n);
if (problems.length) {
  console.log("");
  for (const p of problems) console.log("  ✗ " + p);
  console.log(`\nFAIL: ${problems.length} problémů`);
  process.exit(1);
}
console.log("\nOK: vše v pořádku");
