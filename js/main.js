// Scene, render loop and page controls.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildCharacter, countTriangles, toon, SLOTS } from './character.js?v=1';
import { buildBoard } from './board.js?v=1';
import { Animator, MOTION_NAMES, HP, BP, BQ, S_SCROLLX, S_SCROLLZ, S_SEAT, S_SMILE, S_BOARD } from './motions.js?v=1';
import { BONES } from './rig.js?v=1';
import { makeOrbit } from './orbit.js?v=1';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const canvas = $('gl');

function fail(msg) {
  const el = $('error');
  el.textContent = msg;
  el.hidden = false;
}

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const BG = 0xcfe3f1;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 7, 15);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 60);
  const orbit = makeOrbit(camera, canvas);

  // lights: hemisphere fill plus one shadow-casting key
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9c7ae, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(2.5, 5, 3.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  const sc = key.shadow.camera;
  sc.near = 1; sc.far = 12; sc.left = -1.8; sc.right = 1.8; sc.top = 1.8; sc.bottom = -1.8;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.01;
  scene.add(key);

  // studio floor: cream disc with a dot grid that scrolls when the character travels
  const TILE = 0.5, FLOOR_R = 15;
  const fc = document.createElement('canvas');
  fc.width = fc.height = 128;
  const cx = fc.getContext('2d');
  cx.fillStyle = '#f4ecdc'; cx.fillRect(0, 0, 128, 128);
  cx.fillStyle = '#e2d6bf'; cx.beginPath(); cx.arc(64, 64, 9, 0, Math.PI * 2); cx.fill();
  cx.fillStyle = '#ece2cf';
  for (const [x, y] of [[0, 0], [128, 0], [0, 128], [128, 128]]) { cx.beginPath(); cx.arc(x, y, 5, 0, Math.PI * 2); cx.fill(); }
  const ftex = new THREE.CanvasTexture(fc);
  ftex.colorSpace = THREE.SRGBColorSpace;
  ftex.wrapS = ftex.wrapT = THREE.RepeatWrapping;
  const REP = (FLOOR_R * 2) / TILE;
  ftex.repeat.set(REP, REP);
  ftex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const floor = new THREE.Mesh(new THREE.CircleGeometry(FLOOR_R, 48), new THREE.MeshLambertMaterial({ map: ftex }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // character, board, stool
  const ch = buildCharacter();
  scene.add(ch.root);
  const board = buildBoard();
  scene.add(board.root);
  const stool = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.25, 0.38, 3, 0.04), toon(0x8fb8de));
  stool.position.set(0, 0.125, -0.1);
  stool.castShadow = true;
  stool.visible = false;
  scene.add(stool);

  const anim = new Animator('idle');
  const boneList = BONES.map((n) => ch.bones[n]);

  // --- controls ---
  const outfit = $('outfit');
  const cycleBtns = {};
  const swatches = {};
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  function refresh() {
    for (const slot of Object.keys(SLOTS)) {
      const [v, c] = ch.state[slot];
      cycleBtns[slot].querySelector('b').textContent = SLOTS[slot].names[v];
      const [main, acc] = SLOTS[slot].colours[c];
      swatches[slot].style.background = `linear-gradient(135deg, ${hex(main)} 0 62%, ${hex(acc)} 62% 100%)`;
    }
    $('tris').textContent = `${countTriangles(ch.root).toLocaleString('en-US')} triangles + board ${countTriangles(board.root).toLocaleString('en-US')}`;
  }
  for (const slot of Object.keys(SLOTS)) {
    const row = document.createElement('div');
    row.className = 'slot';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cycle';
    b.innerHTML = `<small>${slot}</small><b></b>`;
    b.setAttribute('aria-label', `Next ${slot}`);
    b.addEventListener('click', () => { ch.setVariant(slot, ch.state[slot][0] + 1); refresh(); });
    const s = document.createElement('button');
    s.type = 'button';
    s.className = 'swatch';
    s.setAttribute('aria-label', `Next ${slot} colour`);
    s.addEventListener('click', () => { ch.setColour(slot, ch.state[slot][1] + 1); refresh(); });
    row.append(b, s);
    outfit.append(row);
    cycleBtns[slot] = b;
    swatches[slot] = s;
  }
  $('rand').addEventListener('click', () => {
    const r = (n) => Math.floor(Math.random() * n);
    for (const slot of Object.keys(SLOTS)) {
      ch.setVariant(slot, r(SLOTS[slot].names.length));
      ch.setColour(slot, r(SLOTS[slot].colours.length));
    }
    refresh();
  });
  const motionBtns = {};
  for (const name of MOTION_NAMES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name[0].toUpperCase() + name.slice(1);
    b.addEventListener('click', () => {
      anim.set(name);
      for (const k of MOTION_NAMES) motionBtns[k].classList.toggle('on', k === name);
    });
    $('motions').append(b);
    motionBtns[name] = b;
  }
  motionBtns.idle.classList.add('on');
  refresh();

  // --- sizing ---
  function resize() {
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    orbit.radius = 3.6 * Math.max(1, 0.8 / camera.aspect); // pull back on narrow screens
  }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);
  resize();

  // --- loop ---
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05);
    last = now;
    const p = anim.update(dt);
    for (let i = 0; i < boneList.length; i++) boneList[i].quaternion.fromArray(p, i * 4);
    ch.bones.hips.position.fromArray(p, HP);
    board.root.position.fromArray(p, BP);
    board.root.quaternion.fromArray(p, BQ);
    const bs = p[S_BOARD];
    board.root.visible = bs > 0.02;
    board.root.scale.setScalar(Math.max(0.001, bs));
    board.spin(p[S_SCROLLX], dt);
    const seat = p[S_SEAT];
    stool.visible = seat > 0.02;
    stool.scale.setScalar(Math.max(0.001, seat));
    stool.position.y = 0.125 * seat;
    // texture offset up = ground pattern slides toward -X (riding) or -Z (walking)
    ftex.offset.x = (ftex.offset.x + (p[S_SCROLLX] * dt) / TILE) % 1;
    ftex.offset.y = (ftex.offset.y - (p[S_SCROLLZ] * dt) / TILE) % 1;
    ch.update(dt, p[S_SMILE]);
    orbit.update();
    renderer.render(scene, camera);
  });

  Object.assign(window, { __app: { renderer, scene, camera, ch, board, anim } });
}

try {
  start();
} catch (err) {
  console.error(err);
  fail('This page needs WebGL, and it could not start here: ' + (err && err.message ? err.message : err));
}
