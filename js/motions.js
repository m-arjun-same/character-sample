// Hand-made motions. Each motion writes a full pose (bone rotations, hips
// position, board placement, a few extras) for a given time; the Animator
// cross-fades from the pose on screen to the new motion.
import * as THREE from 'three';
import { BONES, DIM } from './rig.js?v=1';

const NB = BONES.length;
const IX = Object.fromEntries(BONES.map((b, i) => [b, i]));

// pose layout
export const HP = NB * 4;      // hips position (3)
export const BP = HP + 3;      // board position (3)
export const BQ = BP + 3;      // board quaternion (4)
const SC = BQ + 4;
export const S_SCROLLX = SC;       // ground speed along +X travel (m/s)
export const S_SCROLLZ = SC + 1;   // ground speed along +Z travel (m/s)
export const S_SEAT = SC + 2;      // stool shown 0..1
export const S_SMILE = SC + 3;     // 0..1
export const S_BOARD = SC + 4;     // board shown 0..1
export const SIZE = SC + 5;

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const frac = (x) => x - Math.floor(x);
const lerp = (a, b, t) => a + (b - a) * t;

const e = new THREE.Euler();
const q = new THREE.Quaternion();
const qh = new THREE.Quaternion();
const qhi = new THREE.Quaternion();
const qu = new THREE.Quaternion();
const ql = new THREE.Quaternion();
const qc = new THREE.Quaternion();
const qf = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const vj = new THREE.Vector3();
const vt = new THREE.Vector3();
const vb = new THREE.Vector3();

function setQ(p, off, x, y, z, order = 'XYZ') {
  e.set(x, y, z, order);
  q.setFromEuler(e);
  p[off] = q.x; p[off + 1] = q.y; p[off + 2] = q.z; p[off + 3] = q.w;
}
const rot = (p, name, x, y, z, order) => setQ(p, IX[name] * 4, x, y, z, order);
const hipsPos = (p, x, y, z) => { p[HP] = x; p[HP + 1] = y; p[HP + 2] = z; };

function boardAt(p, x, y, z, roll, yaw, pitch) {
  p[BP] = x; p[BP + 1] = y; p[BP + 2] = z;
  e.set(roll, yaw, pitch, 'YXZ');
  qb.setFromEuler(e);
  p[BQ] = qb.x; p[BQ + 1] = qb.y; p[BQ + 2] = qb.z; p[BQ + 3] = qb.w;
  return qb;
}

export function resetPose(p) {
  for (let i = 0; i < NB; i++) { p[i * 4] = 0; p[i * 4 + 1] = 0; p[i * 4 + 2] = 0; p[i * 4 + 3] = 1; }
  hipsPos(p, 0, DIM.STAND, 0);
  boardAt(p, -0.62, 0, -0.3, 0, 0.6, 0); // parked beside the character
  p[S_SCROLLX] = 0; p[S_SCROLLZ] = 0; p[S_SEAT] = 0; p[S_SMILE] = 0; p[S_BOARD] = 1;
}

// Foot orientation in character space: yaw outermost, then pitch (toe down = +).
function footQ(yaw, pitch = 0, base = null) {
  e.set(pitch, yaw, 0, 'YXZ');
  qf.setFromEuler(e);
  if (base) qf.premultiply(base);
  return qf;
}

// Two-bone leg IK. (tx, ty, tz) is where the sole under the ankle should be,
// in character space. The hips rotation and position must already be in p.
// Knees always bend forward. Exact unless the target is out of reach.
function legIK(p, side, tx, ty, tz, fq) {
  const sx = side === 'L' ? 1 : -1;
  qh.fromArray(p, IX.hips * 4);
  vj.set(sx * DIM.HIPX, -DIM.HIPDROP, 0).applyQuaternion(qh);
  vj.x += p[HP]; vj.y += p[HP + 1]; vj.z += p[HP + 2];
  vt.set(tx - vj.x, ty + DIM.ANKLE - vj.y, tz - vj.z);
  qhi.copy(qh).invert();
  vt.applyQuaternion(qhi);
  const a = DIM.THIGH, b = DIM.SHIN;
  let d = vt.length();
  const dmax = a + b - 0.003, dmin = 0.1;
  if (d > dmax) { vt.multiplyScalar(dmax / d); d = dmax; }
  else if (d < dmin) { if (d < 1e-5) vt.set(0, -dmin, 0); else vt.multiplyScalar(dmin / d); d = dmin; }
  const kap = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)); // knee bend
  const m = a + b * Math.cos(kap), n = b * Math.sin(kap);
  const phi = Math.asin(clamp(vt.x / m, -1, 1));
  let th = Math.atan2(vt.z, vt.y) - Math.atan2(-n, -Math.cos(phi) * m);
  if (th > Math.PI) th -= TAU; else if (th < -Math.PI) th += TAU;
  e.set(th, 0, phi, 'XYZ'); qu.setFromEuler(e);
  e.set(kap, 0, 0, 'XYZ'); ql.setFromEuler(e);
  qu.toArray(p, IX['upperLeg' + side] * 4);
  ql.toArray(p, IX['lowerLeg' + side] * 4);
  qc.copy(qh).multiply(qu).multiply(ql).invert().multiply(fq);
  qc.toArray(p, IX['foot' + side] * 4);
}

// One leg of a walk or run cycle. ph 0..1, stance for ph < st.
// Returns forward position f, height y and foot pitch.
const G = { f: 0, y: 0, pitch: 0 };
function gait(ph, st, front, back, lift, up, down) {
  let pitch;
  if (ph < st) {
    const u = ph / st;
    G.f = lerp(front, back, u);
    G.y = 0;
    pitch = u < 0.25 ? -up * (1 - u / 0.25) : u > 0.7 ? down * ((u - 0.7) / 0.3) : 0;
  } else {
    const u = (ph - st) / (1 - st);
    const k = 0.5 - 0.5 * Math.cos(Math.PI * u);
    G.f = lerp(back, front, k);
    G.y = lift * Math.sin(Math.PI * u);
    pitch = lerp(down, -up, k);
  }
  // pitching about the ankle would push toe or heel through the floor; lift the ankle instead
  G.y += pitch > 0 ? 0.13 * Math.sin(pitch) : 0.06 * Math.sin(-pitch);
  G.pitch = pitch;
  return G;
}

function restArms(p, t, amt = 1) {
  const br = Math.sin(t * 1.7);
  rot(p, 'upperArmL', 0.04 * Math.sin(t * 0.9) * amt, 0, 0.2 + br * 0.012);
  rot(p, 'lowerArmL', -0.2, 0, 0);
  rot(p, 'upperArmR', -0.04 * Math.sin(t * 0.9) * amt, 0, -0.2 - br * 0.012);
  rot(p, 'lowerArmR', -0.2, 0, 0);
}

function idle(p, t) {
  const br = Math.sin(t * 1.7), sway = Math.sin(t * 0.7);
  hipsPos(p, sway * 0.014, DIM.STAND - 0.008 + br * 0.003, 0);
  rot(p, 'hips', 0, 0, sway * 0.025, 'YXZ');
  rot(p, 'spine', 0.02 + br * 0.012, 0, -sway * 0.03);
  rot(p, 'chest', br * 0.018, 0, -sway * 0.012);
  rot(p, 'neck', 0, Math.sin(t * 0.45) * 0.2, 0);
  rot(p, 'head', Math.sin(t * 0.6) * 0.04, Math.sin(t * 0.45) * 0.14, 0);
  restArms(p, t);
  legIK(p, 'L', 0.1, 0, 0, footQ(0.15));
  legIK(p, 'R', -0.1, 0, 0, footQ(-0.15));
}

function walk(p, t) {
  const T = 0.95, st = 0.62, front = 0.15, back = -0.15;
  const pl = frac(t / T), pr = frac(t / T + 0.5);
  const c = Math.cos(TAU * pl);
  hipsPos(p, 0.02 * Math.sin(TAU * pl), 0.6 - 0.012 * Math.cos(2 * TAU * pl), 0);
  rot(p, 'hips', 0.04, -0.12 * c, 0.03 * Math.sin(TAU * pl), 'YXZ');
  rot(p, 'spine', 0.02, 0.1 * c, -0.02 * Math.sin(TAU * pl));
  rot(p, 'chest', 0, 0.1 * c, 0);
  rot(p, 'neck', 0, -0.06 * c, 0);
  rot(p, 'head', -0.03, 0, 0);
  rot(p, 'upperArmL', 0.5 * c, 0, 0.16);
  rot(p, 'lowerArmL', -0.3 + 0.15 * c, 0, 0);
  rot(p, 'upperArmR', -0.5 * c, 0, -0.16);
  rot(p, 'lowerArmR', -0.3 - 0.15 * c, 0, 0);
  let g = gait(pl, st, front, back, 0.07, 0.25, 0.5);
  legIK(p, 'L', 0.085, g.y, g.f, footQ(0.08, g.pitch));
  g = gait(pr, st, front, back, 0.07, 0.25, 0.5);
  legIK(p, 'R', -0.085, g.y, g.f, footQ(-0.08, g.pitch));
  p[S_SCROLLZ] = (front - back) / (st * T);
  p[S_BOARD] = 0;
}

function run(p, t) {
  const T = 0.64, st = 0.36, front = 0.16, back = -0.24;
  const pl = frac(t / T), pr = frac(t / T + 0.5);
  const c = Math.cos(TAU * pl);
  hipsPos(p, 0.012 * Math.sin(TAU * pl), 0.565 + 0.03 * Math.sin(2 * TAU * pl + 2.45), 0);
  rot(p, 'hips', 0.12, -0.2 * c, 0, 'YXZ');
  rot(p, 'spine', 0.1, 0.18 * c, 0);
  rot(p, 'chest', 0.06, 0.16 * c, 0);
  rot(p, 'neck', -0.08, -0.12 * c, 0);
  rot(p, 'head', -0.08, 0, 0);
  rot(p, 'upperArmL', 0.9 * c, 0, 0.14);
  rot(p, 'lowerArmL', -1.45, 0, 0);
  rot(p, 'upperArmR', -0.9 * c, 0, -0.14);
  rot(p, 'lowerArmR', -1.45, 0, 0);
  let g = gait(pl, st, front, back, 0.14, 0.15, 0.9);
  legIK(p, 'L', 0.075, g.y, g.f, footQ(0.04, g.pitch));
  g = gait(pr, st, front, back, 0.14, 0.15, 0.9);
  legIK(p, 'R', -0.075, g.y, g.f, footQ(-0.04, g.pitch));
  p[S_SCROLLZ] = (front - back) / (st * T);
  p[S_BOARD] = 0;
}

function wave(p, t) {
  const br = Math.sin(t * 1.7), w = Math.sin(t * 8);
  hipsPos(p, 0.02, DIM.STAND - 0.008 + br * 0.003, 0);
  rot(p, 'hips', 0, 0, 0.03, 'YXZ');
  rot(p, 'spine', 0.02, 0, -0.05);
  rot(p, 'chest', br * 0.015, 0, -0.04);
  rot(p, 'neck', 0, 0, 0.05);
  rot(p, 'head', -0.05, 0, 0.1 + 0.03 * w);
  restArms(p, t, 0);
  rot(p, 'upperArmR', 0, 0, -1.9);
  rot(p, 'lowerArmR', 0, 0, -0.95 + 0.4 * w);
  rot(p, 'handR', 0, 0, 0.3 * Math.sin(t * 8 - 0.6));
  legIK(p, 'L', 0.1, 0, 0, footQ(0.15));
  legIK(p, 'R', -0.1, 0, 0, footQ(-0.15));
  p[S_SMILE] = 1;
}

function sit(p, t) {
  const br = Math.sin(t * 1.7);
  hipsPos(p, 0, 0.365 + br * 0.002, -0.06);
  rot(p, 'hips', -0.08, 0, 0, 'YXZ');
  rot(p, 'spine', 0.06 + br * 0.012, 0, 0);
  rot(p, 'chest', 0.04 + br * 0.015, 0, 0);
  rot(p, 'neck', 0, Math.sin(t * 0.5) * 0.25, 0);
  rot(p, 'head', -0.04, Math.sin(t * 0.5) * 0.15, 0);
  rot(p, 'upperArmL', -0.5, 0, -0.1);
  rot(p, 'lowerArmL', -0.6, 0, 0);
  rot(p, 'upperArmR', -0.5, 0, 0.1);
  rot(p, 'lowerArmR', -0.6, 0, 0);
  const tap = 0.22 * Math.max(0, Math.sin(t * 5));
  legIK(p, 'L', 0.11, 0.06 * Math.sin(tap), 0.26, footQ(0.1, -tap));
  legIK(p, 'R', -0.11, 0, 0.26, footQ(-0.1));
  p[S_SEAT] = 1;
}

// Feet follow the deck: local deck point -> character space.
function footOnBoard(p, side, lx, yaw, bq) {
  vb.set(lx, DIM.DECK, 0).applyQuaternion(bq);
  legIK(p, side, vb.x + p[BP], vb.y + p[BP + 1], vb.z + p[BP + 2], footQ(yaw, 0, bq));
}

// The board lies along X and travels toward +X. The left foot leads.
function ride(p, t) {
  const carve = Math.sin(t * 1.3), bob = Math.sin(t * 2.6);
  const bq = boardAt(p, 0, 0, 0, 0.05 * carve, 0, 0);
  hipsPos(p, 0.01 * carve, DIM.DECK + 0.52 + 0.008 * bob, -0.02 * carve);
  rot(p, 'hips', 0.04, 0.3, 0, 'YXZ');
  rot(p, 'spine', 0.12, -0.05, 0.03 * carve);
  rot(p, 'chest', 0.04, -0.05, 0);
  rot(p, 'neck', 0, 0.5, 0);
  rot(p, 'head', -0.05, 0.4, 0);
  rot(p, 'upperArmL', -0.1, 0, 0.55 + 0.06 * carve);
  rot(p, 'lowerArmL', -0.35, 0, 0);
  rot(p, 'upperArmR', 0.15, 0, -0.5 + 0.06 * carve);
  rot(p, 'lowerArmR', -0.4, 0, 0);
  footOnBoard(p, 'L', 0.2, 0.45, bq);
  footOnBoard(p, 'R', -0.2, 0.15, bq);
  p[S_SCROLLX] = 1.5;
}

function push(p, t) {
  const T = 1.15, st = 0.42, front = 0.14, back = -0.28;
  const ph = frac(t / T);
  const g = gait(ph, st, front, back, 0.1, 0.1, 0.55);
  const down = ss(0, 0.12, ph) * (1 - ss(st - 0.06, st + 0.1, ph)); // body dips while the foot is on the ground
  const c = Math.cos(TAU * (ph - st * 0.5));
  const bq = boardAt(p, 0, 0, 0, 0, 0, 0);
  hipsPos(p, 0.08, DIM.DECK + 0.5 - 0.05 * down, 0.03);
  rot(p, 'hips', 0.1 + 0.08 * down, 0.95, 0, 'YXZ');
  rot(p, 'spine', 0.14, 0, 0);
  rot(p, 'chest', 0.06, -0.1 * c, 0);
  rot(p, 'neck', -0.1, 0.1, 0);
  rot(p, 'head', -0.08, 0, 0);
  rot(p, 'upperArmL', 0.45 * c, 0, 0.25);
  rot(p, 'lowerArmL', -0.5, 0, 0);
  rot(p, 'upperArmR', -0.45 * c, 0, -0.25);
  rot(p, 'lowerArmR', -0.5, 0, 0);
  footOnBoard(p, 'L', 0.16, 1.15, bq);
  legIK(p, 'R', g.f, g.y, 0.17, footQ(1.2, g.pitch));
  p[S_SCROLLX] = (front - back) / (st * T);
}

function ollie(p, t) {
  const T = 1.9, x = t % T;
  const crouch = ss(0, 0.4, x) * (1 - ss(0.45, 0.58, x)) + 0.8 * ss(1.12, 1.2, x) * (1 - ss(1.22, 1.5, x));
  const pitch = 0.5 * ss(0.45, 0.56, x) * (1 - ss(0.62, 0.85, x)) - 0.1 * ss(0.85, 1.0, x) * (1 - ss(1.05, 1.15, x));
  const u = clamp((x - 0.55) / 0.6, 0, 1);
  const air = 4 * u * (1 - u);
  const by = 0.32 * air + 0.33 * Math.sin(Math.abs(pitch));
  const bq = boardAt(p, 0, by, 0, 0, 0, pitch);
  hipsPos(p, 0, by + DIM.DECK + 0.52 - 0.13 * crouch - 0.15 * air + 0.05 * ss(0.45, 0.6, x) * (1 - u), 0);
  rot(p, 'hips', 0.04 + 0.1 * crouch, 0.3, 0, 'YXZ');
  rot(p, 'spine', 0.12 + 0.25 * crouch + 0.1 * air, -0.05, 0);
  rot(p, 'chest', 0.04 + 0.1 * crouch, -0.05, 0);
  rot(p, 'neck', -0.1 * crouch, 0.5, 0);
  rot(p, 'head', -0.05 - 0.1 * crouch, 0.4, 0);
  rot(p, 'upperArmL', -0.1 - 0.2 * crouch, 0, 0.5 + 0.7 * air - 0.2 * crouch);
  rot(p, 'lowerArmL', -0.35 - 0.3 * crouch, 0, 0);
  rot(p, 'upperArmR', 0.15 - 0.2 * crouch, 0, -0.5 - 0.7 * air + 0.2 * crouch);
  rot(p, 'lowerArmR', -0.4 - 0.3 * crouch, 0, 0);
  footOnBoard(p, 'L', 0.2, 0.45, bq);
  footOnBoard(p, 'R', -0.2, 0.15, bq);
  p[S_SCROLLX] = 1.5;
  p[S_SMILE] = air;
}

export const MOTIONS = { idle, walk, run, wave, sit, push, ride, ollie };
export const MOTION_NAMES = Object.keys(MOTIONS);

export class Animator {
  constructor(start = 'idle') {
    this.from = new Float32Array(SIZE);
    this.tgt = new Float32Array(SIZE);
    this.out = new Float32Array(SIZE);
    this.motion = start;
    this.t = 0;
    this.fade = 1;
    this.fadeTime = 0.4;
    resetPose(this.out);
    this.update(0);
  }

  set(name) {
    if (!MOTIONS[name] || name === this.motion) return;
    this.from.set(this.out); // blend from whatever is on screen right now
    this.motion = name;
    this.t = 0;
    this.fade = 0;
  }

  update(dt) {
    this.t += dt;
    this.fade = Math.min(1, this.fade + dt / this.fadeTime);
    const { from, tgt, out } = this;
    resetPose(tgt);
    MOTIONS[this.motion](tgt, this.t);
    if (this.fade >= 1) { out.set(tgt); return out; }
    const w = this.fade * this.fade * (3 - 2 * this.fade);
    for (let i = 0; i < NB; i++) THREE.Quaternion.slerpFlat(out, i * 4, from, i * 4, tgt, i * 4, w);
    THREE.Quaternion.slerpFlat(out, BQ, from, BQ, tgt, BQ, w);
    for (let i = HP; i < BQ; i++) out[i] = lerp(from[i], tgt[i], w);
    for (let i = SC; i < SIZE; i++) out[i] = lerp(from[i], tgt[i], w);
    return out;
  }
}
