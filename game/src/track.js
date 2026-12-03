// track.js — the Teluk Senja circuit: a closed coastal loop with a beach
// straight, Ombak S-curves, a mountain climb, the Kail hairpin and a lagoon
// bridge. Builds the road ribbon, kerbs, dashes, start gantry and boost
// pads, and answers "where is arc-length s?" for the cars, AI and HUD.
import * as THREE from 'three';
import { clamp } from './seeded.js';

export const ROAD_HALF = 7; // road is 14 m wide
export const SAMPLES = 720; // samples around the loop (~3.3 m apart)

// Control points (x, height, z). The loop runs counter-clockwise:
// beach straight -> Ombak S-curves -> mountain climb -> Kail hairpin
// -> lagoon bridge -> sweeping return -> home straight.
const POINTS = [
  [60, 0, 30],
  [200, 1, -10],
  [340, 2, -60],
  [400, 6, -180],
  [330, 10, -280],
  [200, 18, -300],
  [80, 30, -260],
  [-20, 22, -180],
  [-120, 14, -330],
  [-40, 8, -380],
  [60, 6, -340],
  [200, 8, -360],
  [340, 4, -320],
  [420, 2, -200],
  [380, 1, -80],
  [280, 0, 45],
  [120, 0, 50],
  [-80, 0, 42],
];

export function buildTrack() {
  const curve = new THREE.CatmullRomCurve3(
    POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    true,
    'centripetal',
    0.5,
  );
  const length = curve.getLength();
  const step = length / SAMPLES;

  const samples = [];
  let prevAngle = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const u = i / SAMPLES;
    const pos = curve.getPointAt(u);
    const tan = curve.getTangentAt(u);
    tan.y = 0;
    tan.normalize();
    const angle = Math.atan2(tan.x, tan.z);
    let dAngle = angle - prevAngle;
    while (dAngle > Math.PI) dAngle -= Math.PI * 2;
    while (dAngle < -Math.PI) dAngle += Math.PI * 2;
    prevAngle = angle;
    // lateral direction (left of travel), flattened to the ground plane
    const normal = new THREE.Vector3(-tan.z, 0, tan.x);
    samples.push({
      s: i * step,
      pos,
      tangent: tan.clone(),
      normal,
      curvature: dAngle / step, // 1/m, +ve = turning left
      angle,
    });
  }
  // Smooth curvature so AI speed targets don't jitter.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < SAMPLES; i++) {
      const a = samples[(i - 1 + SAMPLES) % SAMPLES].curvature;
      const b = samples[i].curvature;
      const c = samples[(i + 1) % SAMPLES].curvature;
      samples[i].curvature = (a + b * 2 + c) / 4;
    }
  }

  return { curve, samples, length, step };
}

// Position / heading / curvature at arc length s (wraps around the loop).
export function trackAt(track, s) {
  const { samples, length, step } = track;
  let w = ((s % length) + length) % length;
  const i0 = Math.floor(w / step) % SAMPLES;
  const i1 = (i0 + 1) % SAMPLES;
  const t = (w - i0 * step) / step;
  const a = samples[i0];
  const b = samples[i1];
  const pos = a.pos.clone().lerp(b.pos, t);
  const tangent = a.tangent.clone().lerp(b.tangent, t).normalize();
  const normal = a.normal.clone().lerp(b.normal, t).normalize();
  const curvature = a.curvature + (b.curvature - a.curvature) * t;
  return { pos, tangent, normal, curvature, s: w };
}

// Max speed (m/s) a car can carry through curvature k: grip-limited.
export function cornerSpeed(k) {
  const aLat = 30; // m/s^2 of lateral grip before the car slides wide
  const kk = Math.abs(k);
  if (kk < 0.0004) return 78;
  return clamp(Math.sqrt(aLat / kk), 24, 78);
}

// A small canvas texture: dark asphalt with noise and tyre-wear bands.
export function asphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#232830';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const v = 26 + Math.random() * 30;
    g.fillStyle = `rgb(${v | 0},${(v + 2) | 0},${(v + 6) | 0})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1.6, 1.6);
  }
  // Tyre-wear bands where the racing line runs (left and right lanes).
  for (const x of [58, 198]) {
    const grad = g.createLinearGradient(x - 26, 0, x + 26, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.34)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - 26, 0, 52, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.anisotropy = 4;
  return tex;
}

// Checkered canvas texture for the start line and gantry banner.
export function checkerTexture(squares = 8) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const g = c.getContext('2d');
  const w = 128 / squares;
  const h = 32 / 2;
  for (let i = 0; i < squares; i++) {
    for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 === 0 ? '#111' : '#f8fafc';
      g.fillRect(i * w, j * h, w, h);
    }
  }
  return new THREE.CanvasTexture(c);
}

// Text banner texture (gantry, billboards).
export function textTexture(lines, opts = {}) {
  const c = document.createElement('canvas');
  c.width = opts.w || 1024;
  c.height = opts.h || 256;
  const g = c.getContext('2d');
  g.fillStyle = opts.bg || '#0b1e3a';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = opts.fg || '#fde68a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `900 ${opts.size || 110}px Arial, sans-serif`;
  const mid = c.height / 2 - (lines.length - 1) * (opts.size || 110) * 0.55;
  lines.forEach((line, i) => {
    g.fillText(line, c.width / 2, mid + i * (opts.size || 110) * 1.1);
  });
  if (opts.stripe) {
    g.fillStyle = '#ef4444';
    g.fillRect(0, 0, c.width, 14);
    g.fillRect(0, c.height - 14, c.width, 14);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

// Road ribbon + kerbs + centre dashes + start line, as meshes.
export function buildRoadMeshes(track) {
  const { samples, length } = track;
  const group = new THREE.Group();

  // --- asphalt ribbon -------------------------------------------------
  const posArr = new Float32Array(SAMPLES * 2 * 3);
  const uvArr = new Float32Array(SAMPLES * 2 * 2);
  const idx = [];
  samples.forEach((sm, i) => {
    const l = sm.pos.clone().addScaledVector(sm.normal, -ROAD_HALF);
    const r = sm.pos.clone().addScaledVector(sm.normal, ROAD_HALF);
    posArr.set([l.x, l.y + 0.02, l.z, r.x, r.y + 0.02, r.z], i * 6);
    uvArr.set([0, sm.s / 24, 1, sm.s / 24], i * 4);
    const a = i * 2;
    const b = (i * 2 + 2) % (SAMPLES * 2);
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  });
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  roadGeo.setIndex(idx);
  roadGeo.computeVertexNormals();
  const road = new THREE.Mesh(
    roadGeo,
    new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.92, metalness: 0.04 }),
  );
  road.receiveShadow = true;
  group.add(road);

  // --- kerbs on the outside of corners --------------------------------
  const kPos = [];
  const kCol = [];
  const kIdx = [];
  let vi = 0;
  const red = [0.85, 0.12, 0.12];
  const white = [0.94, 0.94, 0.9];
  for (let i = 0; i < SAMPLES; i++) {
    const sm = samples[i];
    if (Math.abs(sm.curvature) < 0.0045) continue;
    const side = sm.curvature > 0 ? 1 : -1; // kerb on the outside
    const inner = sm.pos.clone().addScaledVector(sm.normal, side * ROAD_HALF);
    const outer = sm.pos.clone().addScaledVector(sm.normal, side * (ROAD_HALF + 1.1));
    const next = samples[(i + 1) % SAMPLES];
    const nInner = next.pos.clone().addScaledVector(next.normal, side * ROAD_HALF);
    const nOuter = next.pos.clone().addScaledVector(next.normal, side * (ROAD_HALF + 1.1));
    const col = Math.floor(sm.s / 6) % 2 === 0 ? red : white;
    for (const p of [inner, outer, nInner, nOuter]) kPos.push(p.x, p.y + 0.05, p.z);
    for (let k = 0; k < 4; k++) kCol.push(...col);
    kIdx.push(vi, vi + 1, vi + 2, vi + 2, vi + 1, vi + 3);
    vi += 4;
  }
  if (vi > 0) {
    const kGeo = new THREE.BufferGeometry();
    kGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(kPos), 3));
    kGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(kCol), 3));
    kGeo.setIndex(kIdx);
    kGeo.computeVertexNormals();
    group.add(
      new THREE.Mesh(
        kGeo,
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
      ),
    );
  }

  // --- centre dashes ---------------------------------------------------
  const dPos = [];
  const dIdx = [];
  let dv = 0;
  for (let s = 0; s < length; s += 14) {
    const a = trackAt(track, s);
    const b = trackAt(track, s + 5);
    const w = 0.28;
    const pts = [
      a.pos.clone().addScaledVector(a.normal, -w),
      a.pos.clone().addScaledVector(a.normal, w),
      b.pos.clone().addScaledVector(b.normal, -w),
      b.pos.clone().addScaledVector(b.normal, w),
    ];
    for (const p of pts) dPos.push(p.x, p.y + 0.06, p.z);
    dIdx.push(dv, dv + 1, dv + 2, dv + 2, dv + 1, dv + 3);
    dv += 4;
  }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dPos), 3));
  dGeo.setIndex(dIdx);
  dGeo.computeVertexNormals();
  group.add(
    new THREE.Mesh(
      dGeo,
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 }),
    ),
  );

  // --- checkered start line -------------------------------------------
  const start = trackAt(track, 0);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_HALF * 2, 2.4),
    new THREE.MeshStandardMaterial({ map: checkerTexture(14), roughness: 0.7 }),
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = Math.atan2(start.tangent.x, start.tangent.z) + Math.PI / 2;
  line.position.copy(start.pos).setY(start.pos.y + 0.08);
  group.add(line);

  return group;
}

// Start gantry: two poles, a checkered banner and a TELUK SENJA board.
export function buildGantry(track) {
  const start = trackAt(track, 0);
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 });
  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 7.5, 10), poleMat);
    pole.position.copy(start.pos).addScaledVector(start.normal, side * (ROAD_HALF + 1.2));
    pole.position.y = start.pos.y + 3.75;
    g.add(pole);
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(ROAD_HALF * 2 + 3.4, 1.7, 0.5),
    new THREE.MeshStandardMaterial({
      map: textTexture(['TELUK SENJA'], { bg: '#0b1e3a', fg: '#fde68a', size: 92, stripe: true }),
      roughness: 0.6,
    }),
  );
  banner.position.copy(start.pos);
  banner.position.y = start.pos.y + 6.6;
  banner.rotation.y = Math.atan2(start.tangent.x, start.tangent.z);
  g.add(banner);
  const checker = new THREE.Mesh(
    new THREE.BoxGeometry(ROAD_HALF * 2 + 3.4, 0.5, 0.55),
    new THREE.MeshStandardMaterial({ map: checkerTexture(16), roughness: 0.6 }),
  );
  checker.position.copy(banner.position);
  checker.position.y = start.pos.y + 5.5;
  checker.rotation.y = banner.rotation.y;
  g.add(checker);
  return g;
}

// Boost pads: glowing strips on three straights. {s, lat, mesh}
export const BOOST_PADS = [
  { sFrac: 0.16, lat: -2.5 },
  { sFrac: 0.16, lat: 2.5 },
  { sFrac: 0.52, lat: 0 },
  { sFrac: 0.8, lat: -2.5 },
  { sFrac: 0.8, lat: 2.5 },
];

export function buildBoostPads(track) {
  const group = new THREE.Group();
  const pads = [];
  const geo = new THREE.PlaneGeometry(4.4, 9);
  for (const def of BOOST_PADS) {
    const s = def.sFrac * track.length;
    const at = trackAt(track, s);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 1.6,
      transparent: true,
      opacity: 0.9,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.atan2(at.tangent.x, at.tangent.z) + Math.PI / 2;
    mesh.position.copy(at.pos).addScaledVector(at.normal, def.lat);
    mesh.position.y = at.pos.y + 0.09;
    group.add(mesh);
    pads.push({ s, lat: def.lat, mesh, mat });
  }
  return { group, pads };
}

// Grid slots: s behind the line, alternating lanes.
export function gridSlots(track, count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -1 : 1;
    out.push({ s: -8 - row * 9, lat: side * 3.2 });
  }
  return out;
}

// Minimap polyline (x, z) for the HUD canvas.
export function minimapPoints(track) {
  return track.samples.filter((_, i) => i % 6 === 0).map((sm) => [sm.pos.x, sm.pos.z]);
}
