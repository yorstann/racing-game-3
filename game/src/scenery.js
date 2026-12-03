// scenery.js — everything that makes Teluk Senja feel alive: sunset sky,
// sea and lagoon, beach, mountains, palms, the hotel row, grandstands with
// a bobbing crowd, waving flags, drifting clouds, birds, floodlights and
// billboards. Animated pieces update through update(dt, time).
import * as THREE from 'three';
import { trackAt } from './track.js';
import { textTexture } from './track.js';

function isWater(x, z) {
  if (z > 60) return true; // the southern sea
  if (x > -160 && x < 340 && z > -430 && z < -285) return true; // lagoon
  return false;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

export function buildScenery(track, rng) {
  const group = new THREE.Group();
  const animated = { clouds: [], birds: [], flags: [], crowd: null, foam: [] };

  // --- sunset sky dome -------------------------------------------------
  const skyTex = canvasTex(16, 512, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#1e1b4b');
    grad.addColorStop(0.35, '#7c2d5e');
    grad.addColorStop(0.55, '#c2410c');
    grad.addColorStop(0.72, '#fb923c');
    grad.addColorStop(0.85, '#fdba74');
    grad.addColorStop(1.0, '#fde68a');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1600, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
  );
  group.add(sky);

  // --- sun disc + glow over the southern sea ---------------------------
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(46, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff7cc, fog: false }),
  );
  sun.position.set(-260, 95, 900);
  sun.lookAt(0, 40, 0);
  group.add(sun);
  const glowTex = canvasTex(256, 256, (g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(255,220,140,0.85)');
    grad.addColorStop(0.5, 'rgba(255,150,80,0.28)');
    grad.addColorStop(1, 'rgba(255,150,80,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, fog: false, depthWrite: false, transparent: true }),
  );
  glow.scale.set(520, 520, 1);
  glow.position.copy(sun.position);
  group.add(glow);

  // --- ground, sea, lagoon ----------------------------------------------
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400),
    new THREE.MeshStandardMaterial({ color: 0x9c8a5e, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2;
  group.add(ground);

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0e7490,
    roughness: 0.25,
    metalness: 0.35,
    transparent: true,
    opacity: 0.92,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2400, 900), waterMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -1.2, 60 + 450);
  group.add(sea);
  const lagoon = new THREE.Mesh(new THREE.PlaneGeometry(520, 160), waterMat.clone());
  lagoon.rotation.x = -Math.PI / 2;
  lagoon.position.set(90, -1.2, -357);
  group.add(lagoon);
  // Sun glitter path on the sea.
  const glitter = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 900),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  glitter.rotation.x = -Math.PI / 2;
  glitter.position.set(-260, -1.0, 500);
  group.add(glitter);
  // Foam strips sliding along the beach.
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  for (let i = 0; i < 7; i++) {
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(rng.range(60, 150), 2.2), foamMat);
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(rng.range(-300, 500), -0.9, 62 + rng.range(0, 26));
    foam.userData.speed = rng.range(1.5, 4);
    group.add(foam);
    animated.foam.push(foam);
  }

  // --- mountains: unlit hazy ridges (lit materials go black on the
  // shadow side at sunset; basic material + fog keeps them soft) --------
  const mtnMat = new THREE.MeshBasicMaterial({ color: 0x7a5570, fog: true });
  const mtnMat2 = new THREE.MeshBasicMaterial({ color: 0x8a5f74, fog: true });
  const mtnSpots = [
    [-700, -570, 230, 210],
    [-510, -760, 290, 240],
    [-160, -860, 260, 260],
    [240, -840, 320, 290],
    [650, -700, 240, 220],
    [860, -400, 210, 190],
    [-860, -110, 190, 180],
    [-830, 350, 210, 200],
  ];
  for (const [x, z, h, r] of mtnSpots) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), rng.chance(0.5) ? mtnMat : mtnMat2);
    m.position.set(x, h / 2 - 4, z);
    m.scale.y = 0.6;
    m.rotation.y = rng.range(0, Math.PI);
    group.add(m);
  }

  // --- palm trees (instanced) -------------------------------------------
  const palmSpots = [];
  for (let i = 0; i < 700; i++) {
    const s = rng.range(0, track.length);
    const at = trackAt(track, s);
    const side = rng.chance(0.5) ? -1 : 1;
    const lat = side * rng.range(14, 48);
    const p = at.pos.clone().addScaledVector(at.normal, lat);
    if (isWater(p.x, p.z)) continue;
    if (Math.abs(p.y - at.pos.y) > 3) continue;
    palmSpots.push(p);
    if (palmSpots.length >= 110) break;
  }
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 6.5, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 1 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);
  const frondGeo = new THREE.ConeGeometry(2.3, 1.5, 7);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.9 });
  const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmSpots.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  palmSpots.forEach((p, i) => {
    const lean = rng.range(-0.12, 0.12);
    q.setFromEuler(new THREE.Euler(lean, rng.range(0, Math.PI * 2), lean * 0.6));
    sc.setScalar(rng.range(0.8, 1.5));
    m4.compose(new THREE.Vector3(p.x, p.y + 3.1, p.z), q, sc);
    trunks.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(p.x, p.y + 6.6, p.z), q, sc);
    fronds.setMatrixAt(i, m4);
  });
  trunks.instanceMatrix.needsUpdate = true;
  fronds.instanceMatrix.needsUpdate = true;
  group.add(trunks, fronds);

  // --- hotel row on the east straight ------------------------------------
  const winTex = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#1e3a5f';
    g.fillRect(0, 0, w, h);
    for (let y = 14; y < h - 10; y += 22) {
      for (let x = 10; x < w - 8; x += 18) {
        g.fillStyle = rng.chance(0.55) ? '#fde68a' : '#334155';
        g.fillRect(x, y, 11, 13);
      }
    }
  });
  const hotelSpots = [];
  for (let i = 0; i < 12; i++) {
    const x = 452 + rng.range(-14, 14);
    const z = -40 - i * 16 + rng.range(-4, 4);
    if (isWater(x, z)) continue;
    hotelSpots.push([x, z, rng.range(9, 26), rng.range(10, 16)]);
  }
  for (const [x, z, h, w] of hotelSpots) {
    const b = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, w),
      new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.8 }),
    );
    b.position.set(x, h / 2 - 2, z);
    group.add(b);
  }
  // Tall hotel tower with a sign.
  const tower = new THREE.Mesh(
    new THREE.BoxGeometry(20, 46, 20),
    new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.8 }),
  );
  tower.position.set(470, 21, -210);
  group.add(tower);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 6),
    new THREE.MeshStandardMaterial({
      map: textTexture(['HOTEL SENJA'], { bg: '#7c2d12', fg: '#fef3c7', size: 90 }),
      emissive: 0xffffff,
      emissiveIntensity: 0.25,
    }),
  );
  sign.position.set(470, 48, -199);
  sign.rotation.y = Math.PI;
  group.add(sign);

  // --- grandstands + bobbing crowd near the start ------------------------
  const standMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 });
  for (let r = 0; r < 3; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(60, 2.2, 6), standMat);
    const at = trackAt(track, 70);
    // North side (negative lateral, the infield): the south side stays
    // open to the beach, the sea and the menu/grid cameras.
    step.position.copy(at.pos).addScaledVector(at.normal, -24 - r * 5.5);
    step.position.y = at.pos.y + 1.2 + r * 2.2;
    step.rotation.y = Math.atan2(at.tangent.x, at.tangent.z);
    group.add(step);
  }
  const crowdGeo = new THREE.SphereGeometry(0.42, 6, 5);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, 240);
  const crowdBase = [];
  const crowdColors = [0xef4444, 0x3b82f6, 0xf59e0b, 0x22c55e, 0xec4899, 0xf8fafc, 0xa855f7];
  const startAt = trackAt(track, 70);
  const col = new THREE.Color();
  for (let i = 0; i < 240; i++) {
    const row = i % 3;
    const along = rng.range(-42, 42);
    const base = startAt.pos
      .clone()
      .addScaledVector(startAt.normal, -24 - row * 5.5)
      .addScaledVector(startAt.tangent, along);
    base.y = startAt.pos.y + 2.6 + row * 2.2;
    crowdBase.push(base);
    col.setHex(crowdColors[i % crowdColors.length]);
    crowd.setColorAt(i, col);
  }
  crowd.instanceMatrix.needsUpdate = true;
  if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  group.add(crowd);
  animated.crowd = { mesh: crowd, base: crowdBase };

  // --- flags along the start straight and bridge -------------------------
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.7 });
  const flagCols = [0xef4444, 0xf59e0b, 0x22c55e, 0x3b82f6, 0xec4899];
  for (let i = 0; i < 26; i++) {
    const s = (i / 26) * track.length * 0.98;
    const at = trackAt(track, s);
    if (Math.abs(at.curvature) > 0.01) continue;
    const side = i % 2 === 0 ? -1 : 1;
    const base = at.pos.clone().addScaledVector(at.normal, side * 9.5);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 5.4, 6), flagPoleMat);
    pole.position.set(base.x, base.y + 2.7, base.z);
    group.add(pole);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.1, 4, 1),
      new THREE.MeshStandardMaterial({ color: flagCols[i % flagCols.length], side: THREE.DoubleSide, roughness: 0.8 }),
    );
    flag.position.set(base.x, base.y + 4.8, base.z);
    flag.userData.phase = rng.range(0, Math.PI * 2);
    group.add(flag);
    animated.flags.push(flag);
  }

  // --- floodlights --------------------------------------------------------
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 });
  const lampGlow = new THREE.MeshStandardMaterial({ color: 0xfff7cc, emissive: 0xfde68a, emissiveIntensity: 2.2 });
  for (const s of [4, 60, 420, 900, 1500]) {
    const at = trackAt(track, s % track.length);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 13, 8), lampMat);
    pole.position.copy(at.pos).addScaledVector(at.normal, 12);
    pole.position.y = at.pos.y + 6.5;
    group.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 0.6), lampGlow);
    lamp.position.copy(pole.position);
    lamp.position.y = at.pos.y + 13;
    lamp.lookAt(at.pos.x, at.pos.y + 1, at.pos.z);
    group.add(lamp);
  }

  // --- billboards ---------------------------------------------------------
  const boards = [
    ['TELUK SENJA GP', 300],
    ['MAKE.FUN', 700],
    ['KILAU #7', 1150],
    ['BOOST!', 1450],
    ['SENJA BAY 3D', 1900],
  ];
  for (const [text, s] of boards) {
    const at = trackAt(track, s % track.length);
    const side = s % 2 === 0 ? 1 : -1;
    const base = at.pos.clone().addScaledVector(at.normal, side * 12);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4, 0.4), lampMat);
    legs.position.set(base.x, base.y + 2, base.z);
    group.add(legs);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(13, 3.2),
      new THREE.MeshStandardMaterial({
        map: textTexture([text], { bg: '#0b1e3a', fg: '#fde68a', size: 100, stripe: true }),
        roughness: 0.6,
      }),
    );
    board.position.set(base.x, base.y + 5.4, base.z);
    board.rotation.y = Math.atan2(at.tangent.x, at.tangent.z) + (side > 0 ? 0 : Math.PI);
    group.add(board);
  }

  // --- clouds -------------------------------------------------------------
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xfed7aa, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 14; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + rng.int(0, 2);
    for (let j = 0; j < puffs; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(rng.range(7, 15), 8, 6), cloudMat);
      puff.scale.y = 0.42;
      puff.position.set(j * rng.range(9, 14) - puffs * 6, rng.range(-2, 2), rng.range(-5, 5));
      cloud.add(puff);
    }
    cloud.position.set(rng.range(-700, 700), rng.range(120, 220), rng.range(-650, 650));
    cloud.userData.speed = rng.range(1.2, 3.2);
    group.add(cloud);
    animated.clouds.push(cloud);
  }

  // --- birds --------------------------------------------------------------
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x1e1b4b, side: THREE.DoubleSide });
  for (let i = 0; i < 10; i++) {
    const bird = new THREE.Group();
    const wingGeo = new THREE.PlaneGeometry(2.4, 0.7);
    const wl = new THREE.Mesh(wingGeo, birdMat);
    wl.position.x = -1.1;
    const wr = new THREE.Mesh(wingGeo, birdMat);
    wr.position.x = 1.1;
    bird.add(wl, wr);
    bird.userData = {
      wl,
      wr,
      phase: rng.range(0, Math.PI * 2),
      speed: rng.range(9, 16),
      radius: rng.range(60, 200),
      height: rng.range(40, 90),
      cx: rng.range(-300, 300),
      cz: rng.range(-300, 300),
      angle: rng.range(0, Math.PI * 2),
    };
    group.add(bird);
    animated.birds.push(bird);
  }

  return { group, animated };
}

export function updateScenery(animated, dt, time) {
  const m4 = new THREE.Matrix4();
  for (const cloud of animated.clouds) {
    cloud.position.x += cloud.userData.speed * dt;
    if (cloud.position.x > 800) cloud.position.x = -800;
  }
  for (const bird of animated.birds) {
    const u = bird.userData;
    u.angle += (u.speed / u.radius) * dt;
    bird.position.set(u.cx + Math.cos(u.angle) * u.radius, u.height + Math.sin(time * 0.7 + u.phase) * 4, u.cz + Math.sin(u.angle) * u.radius);
    bird.rotation.y = -u.angle;
    const flap = Math.sin(time * 7 + u.phase) * 0.55;
    u.wl.rotation.z = flap;
    u.wr.rotation.z = -flap;
  }
  for (const flag of animated.flags) {
    flag.rotation.y = Math.sin(time * 2.2 + flag.userData.phase) * 0.35;
  }
  for (const foam of animated.foam) {
    foam.position.x += foam.userData.speed * dt;
    if (foam.position.x > 560) foam.position.x = -320;
  }
  if (animated.crowd) {
    const { mesh, base } = animated.crowd;
    for (let i = 0; i < base.length; i++) {
      const b = base[i];
      const jump = Math.max(0, Math.sin(time * 3.1 + i * 0.7)) * 0.55;
      m4.makeTranslation(b.x, b.y + jump, b.z);
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}
