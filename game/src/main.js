// main.js — Teluk Senja 3D Grand Prix. Boots the renderer, owns the race
// state machine (menu -> countdown -> racing -> finished), the three
// cameras (chase / hood / cockpit), the fixed-step loop, screenshot
// staging (?shot=) and the playtest hooks (window.__race / __errors).
import * as THREE from 'three';
import {
  buildTrack, trackAt, buildRoadMeshes, buildGantry, buildBoostPads,
  gridSlots, minimapPoints, ROAD_HALF,
} from './track.js';
import { buildScenery, updateScenery } from './scenery.js';
import { DRIVERS, buildCar, animateCar } from './cars.js';
import { makeCarState, stepCar, resolveCollisions, rankCars, LAPS } from './physics.js';
import { driveAI, driveAutopilot, makeSkill } from './ai.js';
import { Particles } from './particles.js';
import { EngineAudio } from './audio.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { makeRng, clamp, lerp } from './seeded.js';

const params = new URLSearchParams(location.search);
const SEED = parseInt(params.get('seed') || '7', 10);
const AUTO = params.get('auto') === '1';
const SHOT = params.get('shot') || '';
const FF = parseFloat(params.get('ff') || '0');
const rng = makeRng(SEED);

// Playtest hooks: every error the page throws lands here for the harness.
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error)));
const realConsoleError = console.error.bind(console);
console.error = (...args) => {
  window.__errors.push(args.map(String).join(' '));
  realConsoleError(...args);
};

const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xfb923c, 160, 850);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 4000);
scene.add(camera); // the cockpit dash rides on the camera

const sunLight = new THREE.DirectionalLight(0xffd2a0, 1.8);
sunLight.position.set(-320, 230, 620);
scene.add(sunLight);
scene.add(new THREE.HemisphereLight(0xfda4af, 0x451a03, 0.65));

// --- world ---------------------------------------------------------------
const track = buildTrack();
scene.add(buildRoadMeshes(track));
scene.add(buildGantry(track));
const { group: padGroup, pads } = buildBoostPads(track);
scene.add(padGroup);
const scenery = buildScenery(track, makeRng(SEED + 101));
scene.add(scenery.group);
const particles = new Particles(scene);
const audio = new EngineAudio();
const input = new Input();

// --- cars -----------------------------------------------------------------
const PICKABLE = [DRIVERS[0], DRIVERS[1], DRIVERS[2]];
const carMeshes = [];
const carStates = [];
const skills = [];
function addDriver(driver, s, lat) {
  const built = buildCar(driver);
  const state = makeCarState(driver, s, lat);
  scene.add(built.group);
  carMeshes.push(built);
  carStates.push(state);
  skills.push(makeSkill(makeRng(SEED + 31 + carStates.length * 17), 0.97));
  return state;
}
const slots = gridSlots(track, 6);
// Rivals take the front slots; the player starts last for overtaking fun.
const rivalDrivers = DRIVERS.filter((d) => d !== PICKABLE[0] && d !== PICKABLE[1] && d !== PICKABLE[2]);
const gridOrder = [...DRIVERS.slice(3), ...DRIVERS.slice(0, 3)]; // rivals first, picks last
gridOrder.forEach((d, i) => addDriver(d, slots[i].s, slots[i].lat));
let playerIndex = 5; // replaced on pick
let player = carStates[playerIndex];

// --- HUD + menu ------------------------------------------------------------
const pts = minimapPoints(track);
let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
for (const s of track.samples) {
  minX = Math.min(minX, s.pos.x); maxX = Math.max(maxX, s.pos.x);
  minZ = Math.min(minZ, s.pos.z); maxZ = Math.max(maxZ, s.pos.z);
}
const hud = new Hud(pts, [minX - 50, minZ - 50, maxX + 50, maxZ + 50]);
const trackPosOf = (car) => {
  const at = trackAt(track, car.s);
  const p = at.pos.clone().addScaledVector(at.normal, car.lat);
  return { x: p.x, z: p.z };
};

const cardsEl = document.getElementById('carcards');
let picked = 0;
PICKABLE.forEach((d, i) => {
  const card = document.createElement('div');
  card.className = 'carcard' + (i === 0 ? ' sel' : '');
  const bar = (v) => `<div class="bar"><i style="width:${Math.round(v * 100)}%"></i></div>`;
  card.innerHTML = `<div class="swatch" style="background:#${d.color.toString(16).padStart(6, '0')}"></div>
    <h3>${d.name}</h3><div class="num">#${d.num} &middot; ${d.body.toUpperCase()}</div>
    <div class="stats">Top speed${bar(d.top / 80)}Acceleration${bar(d.accel / 19)}Corner grip${bar((d.grip - 0.85) / 0.25)}</div>`;
  card.addEventListener('click', () => {
    picked = i;
    audio.ensure();
    [...cardsEl.children].forEach((c, j) => c.classList.toggle('sel', j === i));
    if (state === 'menu') startRace();
  });
  cardsEl.appendChild(card);
});

// --- cockpit dash (rides on the camera) -------------------------------------
// Right-hand drive (Indonesian cars): the wheel and column sit on the
// RIGHT of the dash, the speedometer in front of the driver, the
// tachometer beside it, and a digital cluster screen on the centre stack.
// All positions are in camera space: the camera looks down -Z, so -Z is
// forward and smaller |z| is closer to the driver.
const dash = new THREE.Group();
const mirrorRT = new THREE.WebGLRenderTarget(256, 80);
mirrorRT.texture.colorSpace = THREE.SRGBColorSpace;
mirrorRT.texture.wrapS = THREE.RepeatWrapping;
mirrorRT.texture.repeat.x = -1; // a mirror flips left-right
mirrorRT.texture.offset.x = 1;
const rearCam = new THREE.PerspectiveCamera(55, 256 / 80, 0.1, 4000);
{
  const dark = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.35, metalness: 0.6 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.9 });
  const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  const add = (m, x, y, z) => { m.position.set(x, y, z); dash.add(m); return m; };

  // Dashboard panel, top pad and a bright trim strip on the pad's face.
  const panel = add(box(2.9, 0.34, 0.24, dashMat), 0, -0.52, -1.02);
  panel.rotation.x = -0.15;
  const pad = add(box(2.9, 0.05, 0.26, dashMat), 0, -0.345, -1.0);
  pad.rotation.x = -0.15;
  add(box(2.9, 0.022, 0.02, trimMat), 0, -0.345, -0.865);

  // Air vents on the dash face, left and right.
  for (const x of [-0.85, 0.88]) {
    add(box(0.16, 0.05, 0.02, black), x, -0.42, -0.885);
    for (const dy of [-0.012, 0.012]) add(box(0.14, 0.006, 0.005, trimMat), x, -0.42 + dy, -0.872);
  }

  // Instrument binnacle (cluster hood) over the right half of the dash.
  // Kept LOW and flat so the dials stay below the road view: their tops
  // sit well under the horizon instead of cutting across mid-screen.
  const binnacle = add(box(0.62, 0.20, 0.16, dashMat), 0.17, -0.365, -0.86);
  binnacle.rotation.x = -0.30;

  // Analog dials: tachometer left, speedometer right of it — both low on
  // the dash (centres y=-0.36) and a touch smaller (r=0.075) so the road
  // ahead stays clear. Canvas faces, redrawn live at 10 Hz.
  const tachCanvas = document.createElement('canvas');
  tachCanvas.width = 256; tachCanvas.height = 256;
  const speedoCanvas = document.createElement('canvas');
  speedoCanvas.width = 256; speedoCanvas.height = 256;
  const tachTex = new THREE.CanvasTexture(tachCanvas);
  const speedoTex = new THREE.CanvasTexture(speedoCanvas);
  tachTex.colorSpace = THREE.SRGBColorSpace;
  speedoTex.colorSpace = THREE.SRGBColorSpace;
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.35, metalness: 0.7 });
  const dialFace = (tex, x, y) => {
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.075, 40), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.set(x, y, -0.77);
    face.rotation.x = -0.30;
    dash.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.010, 8, 32), rimMat);
    rim.position.set(x, y, -0.77);
    rim.rotation.x = -0.30;
    dash.add(rim);
  };
  dialFace(tachTex, 0.04, -0.36);
  dialFace(speedoTex, 0.30, -0.36);
  dash.userData.tachCtx = tachCanvas.getContext('2d');
  dash.userData.tachTex = tachTex;
  dash.userData.speedoCtx = speedoCanvas.getContext('2d');
  dash.userData.speedoTex = speedoTex;

  // Digital cluster screen on the centre stack: gear, lap, position,
  // race time and a boost bar, lit so it stays legible in sunset light.
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 256; screenCanvas.height = 128;
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  add(box(0.42, 0.22, 0.10, black), -0.32, -0.40, -0.90);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.18),
    new THREE.MeshBasicMaterial({ map: screenTex }),
  );
  screen.position.set(-0.32, -0.40, -0.84);
  screen.rotation.x = 0;
  dash.add(screen);
  dash.userData.screenCtx = screenCanvas.getContext('2d');
  dash.userData.screenTex = screenTex;

  // Steering column + wheel (right-hand drive). Spokes and hub are light
  // metal so they read against the dark rim and dash. The wheel is a touch
  // bigger than before (r=0.098, centre x=0.455) so it reads better, but
  // still fully inside the frame even at the narrowest (low-speed) field
  // of view, and shifted right so it does not cover the speedometer any
  // more than before; the column runs from the panel up to the hub.
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.30, 12), dark);
  column.position.set(0.45, -0.40, -0.84);
  column.rotation.x = 1.10;
  dash.add(column);
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0.455, -0.30, -0.72);
  wheelGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.019, 10, 28), dark));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.045, 16), trimMat);
  hub.rotation.x = Math.PI / 2;
  wheelGroup.add(hub);
  for (const a of [Math.PI / 2, (Math.PI * 7) / 6, (Math.PI * 11) / 6]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.092, 0.012), trimMat);
    spoke.position.set(Math.cos(a) * 0.049, Math.sin(a) * 0.049, 0);
    spoke.rotation.z = a - Math.PI / 2;
    wheelGroup.add(spoke);
  }
  dash.add(wheelGroup);
  dash.userData.wheel = wheelGroup;

  // Rear-view mirror: a live render of the road behind (see updateMirror),
  // framed, on a stalk from the roof header bar.
  add(box(2.6, 0.08, 0.05, dashMat), 0, 0.52, -1.0);
  add(box(0.03, 0.10, 0.02, dark), 0, 0.425, -1.02);
  add(box(0.34, 0.13, 0.02, black), 0, 0.34, -1.035);
  const mirror = new THREE.Mesh(
    new THREE.PlaneGeometry(0.30, 0.09),
    new THREE.MeshBasicMaterial({ map: mirrorRT.texture }),
  );
  mirror.position.set(0, 0.34, -1.02);
  dash.add(mirror);

  // A-pillars: slanted, from the dash corners up to the roof line.
  for (const s of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.25, 0.05), dashMat);
    pillar.position.set(s * 1.10, 0.0, -0.98);
    pillar.rotation.z = -s * 0.14;
    pillar.rotation.x = 0.06;
    dash.add(pillar);
  }
  dash.visible = false;
}
camera.add(dash);

// --- race state --------------------------------------------------------------
let state = 'menu'; // menu | countdown | racing | finished | paused | shot
let staging = false; // true while a ?shot= scene is being staged (no countdown)
let prevState = 'menu';
let raceTime = 0;
let countdownT = 0;
let countdownShown = -1;
let bestLap = Infinity;
let camMode = params.get('cam') === 'cockpit' ? 'cockpit' : params.get('cam') === 'hood' ? 'hood' : 'chase';
let frozenCamera = false; // staged shots (grid / photo-finish) pin the camera
let menuAngle = 0.6;
let shakeAmp = 0;
let resultsShown = false;
let finishCelebrated = false;
let mirrorTick = 0;
let dialTick = 1; // start high so the dials draw on the first cockpit frame

const raceView = () => ({
  player,
  position: rankCars(carStates).get(player) || 6,
  time: raceTime,
  bestLap,
  cars: carStates,
  track: { posOf: trackPosOf },
  cameraName: camMode,
});

function placeOnGrid() {
  gridOrder.forEach((d, i) => {
    const st = carStates[i];
    st.s = slots[i].s;
    st.lat = slots[i].lat;
    st.speed = 0;
    st.latVel = 0;
    st.lap = 1;
    st.finished = false;
    st.finishTime = 0;
    st.boostTime = 0;
    st.lapTimes = [];
    st.lapStart = 0;
    st.progress = st.s;
  });
  raceTime = 0;
  bestLap = Infinity;
  resultsShown = false;
  finishCelebrated = false;
  hud.hideResults();
}

function startRace() {
  // Rebuild the grid so the picked driver starts last (overtaking fun).
  const pickDriver = PICKABLE[picked];
  const order = [...DRIVERS.filter((d) => d !== pickDriver), pickDriver];
  const slotsNow = gridSlots(track, 6);
  order.forEach((d, i) => {
    const idx = gridOrder.indexOf(d);
    const st = carStates[idx];
    st.s = slotsNow[i].s;
    st.lat = slotsNow[i].lat;
    st.speed = 0;
    st.latVel = 0;
    st.lap = 1;
    st.finished = false;
    st.finishTime = 0;
    st.boostTime = 0;
    st.lapTimes = [];
    st.lapStart = 0;
    st.progress = st.s;
  });
  player = carStates[gridOrder.indexOf(pickDriver)];
  playerIndex = gridOrder.indexOf(pickDriver);
  raceTime = 0;
  bestLap = Infinity;
  resultsShown = false;
  finishCelebrated = false;
  hud.hideResults();
  hud.hideMenu();
  state = 'countdown';
  countdownT = 3.6;
  countdownShown = -1;
  if (!staging) hud.setCountdown(3);
  audio.ensure();
  audio.beep(440, 0.14);
}

// Car mesh follows its physics state.
function syncCarMesh(i, dt) {
  const st = carStates[i];
  const built = carMeshes[i];
  const at = trackAt(track, st.s);
  const pos = at.pos.clone().addScaledVector(at.normal, st.lat);
  built.group.position.set(pos.x, at.pos.y, pos.z);
  const heading = Math.atan2(-at.tangent.z, at.tangent.x);
  const yaw = heading + st.steerVis * 0.3 * clamp(Math.abs(st.speed) / 40, 0, 1);
  built.group.rotation.y = yaw;
  animateCar(built, st.speed, st.steerVis, st.boostTime > 0, dt);
}

// One fixed physics step for the whole field.
function stepField(dt, allowInput) {
  for (let i = 0; i < carStates.length; i++) {
    const st = carStates[i];
    if (st.finished) continue;
    let inp;
    if (i === playerIndex) {
      inp = AUTO || state === 'shot' ? driveAutopilot(st, track, pads, dt) : allowInput ? input.driveInput() : { throttle: 0, brake: 0, steer: 0 };
    } else {
      inp = driveAI(st, track, carStates, player, dt, skills[i]);
    }
    const ev = stepCar(st, track, inp, dt, pads, raceTime);
    if (ev.lapUp && !st.finished) {
      const lapTime = raceTime - (st.lapStart || 0);
      st.lapStart = raceTime;
      st.lapTimes.push(lapTime);
      if (i === playerIndex) {
        if (lapTime < bestLap) bestLap = lapTime;
        if (st.lap === 2) hud.showMessage('LAP 2', 'keep pushing', 1.6);
        if (st.lap === 3) hud.showMessage('FINAL LAP', 'make it count', 2);
        audio.chime();
      }
    }
    if (ev.pad && i === playerIndex) {
      hud.showMessage('BOOST!', '', 1);
      audio.beep(1200, 0.1, 'square', 0.12);
    }
    if (st.finished && i === playerIndex) {
      onPlayerFinish();
    }
  }
  resolveCollisions(carStates, dt);
}

function onPlayerFinish() {
  if (state !== 'racing') return;
  state = 'finished';
  audio.cheer();
  const at = trackAt(track, player.s);
  const p = at.pos.clone().addScaledVector(at.normal, player.lat);
  particles.confetti(new THREE.Vector3(p.x, p.y + 2, p.z), 120);
  finishCelebrated = true;
  hud.setCountdown(null);
  showResults();
}

function showResults() {
  if (resultsShown) return;
  resultsShown = true;
  const order = [...carStates].sort((a, b) => b.progress - a.progress);
  const winner = order[0];
  const rows = order.map((c, i) => {
    const best = c.lapTimes.length ? Math.min(...c.lapTimes) : Infinity;
    let total;
    let gap;
    if (c.finished) {
      total = hud.fmtTime(c.finishTime);
      gap = i === 0 ? '—' : `+${(c.finishTime - winner.finishTime).toFixed(3)}`;
    } else {
      total = hud.fmtTime(raceTime);
      // Completed laps (a finisher's lap is clamped back to LAPS).
      const winnerLaps = winner.finished ? LAPS : winner.lap - 1;
      const lapsDown = winnerLaps - (c.lap - 1);
      gap = lapsDown > 0 ? `+${lapsDown} LAP` : `+${Math.max(0, (winner.progress - c.progress) / 60).toFixed(3)}`;
    }
    return { pos: i + 1, name: c.driver.name, num: c.driver.num, best: hud.fmtTime(best), total, gap };
  });
  const myPos = order.indexOf(player) + 1;
  document.getElementById('restitle').textContent =
    myPos === 1 ? 'YOU WIN!' : `P${myPos} — RACE COMPLETE`;
  document.getElementById('ressub').textContent =
    `Teluk Senja 3D Grand Prix · ${hud.fmtTime(player.finishTime || raceTime)} · best lap ${hud.fmtTime(bestLap)}`;
  hud.showResults(rows, player.driver.name);
  window.__race = {
    finished: true,
    time: player.finishTime || raceTime,
    bestLap: isFinite(bestLap) ? bestLap : 0,
    position: myPos,
    laps: player.lap,
  };
}

// --- cameras -----------------------------------------------------------------
const camPos = new THREE.Vector3(0, 9, -26);
const camLook = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

function carForward(st) {
  const at = trackAt(track, st.s);
  return at.tangent.clone();
}

function updateCamera(dt, time) {
  if (frozenCamera) return;
  const st = player;
  const at = trackAt(track, st.s);
  const pos = at.pos.clone().addScaledVector(at.normal, st.lat);
  const fwd = carForward(st);
  const speedKmh = Math.abs(st.speed) * 3.6;
  const targetFov = 62 + clamp(speedKmh / 300, 0, 1) * 16;
  if (Math.abs(camera.fov - targetFov) > 0.4) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
  // Shake grows with speed, off-road and drift.
  const wantShake = st.offroad ? 0.35 : st.drifting ? 0.22 : clamp(speedKmh / 300, 0, 1) * 0.1;
  shakeAmp += (wantShake - shakeAmp) * Math.min(1, dt * 5);
  const shX = Math.sin(time * 47) * shakeAmp * 0.5;
  const shY = Math.sin(time * 53 + 2) * shakeAmp * 0.35;

  if (state === 'menu') {
    menuAngle += dt * 0.07;
    const start = trackAt(track, 0);
    const cx = start.pos.x + Math.cos(menuAngle) * 34;
    const cz = start.pos.z + Math.sin(menuAngle) * 34;
    tmpV.set(cx, start.pos.y + 13, cz);
    camPos.lerp(tmpV, Math.min(1, dt * 2));
    tmpV2.copy(start.pos).setY(start.pos.y + 1.5);
    camLook.lerp(tmpV2, Math.min(1, dt * 3));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    dash.visible = false;
    return;
  }

  if (camMode === 'cockpit') {
    dash.visible = true;
    // Helmet cam: above the nose, ahead of the dark windshield so the
    // glass is behind the camera and never fills the frame; the red hood
    // sits at the bottom.
    tmpV.copy(pos).addScaledVector(fwd, 1.3);
    tmpV.y = at.pos.y + 1.7;
    camera.position.copy(tmpV);
    tmpV2.copy(pos).addScaledVector(fwd, 30);
    tmpV2.y = at.pos.y + 0.4;
    camera.lookAt(tmpV2);
    camera.position.x += shX * 0.4;
    camera.position.y += shY * 0.4;
    dash.userData.wheel.rotation.z = -st.steerVis * 1.15;
    dialTick += dt;
    if (dialTick >= 0.1) { dialTick = 0; updateDashDisplays(); }
    updateMirror(dt);
    return;
  }
  dash.visible = false;

  if (camMode === 'hood') {
    tmpV.copy(pos).addScaledVector(fwd, 2.0);
    tmpV.y = at.pos.y + 1.15;
    camera.position.copy(tmpV);
    tmpV2.copy(pos).addScaledVector(fwd, 40);
    tmpV2.y = at.pos.y + 0.8;
    camera.lookAt(tmpV2);
    return;
  }

  // Chase: behind and above, smoothed.
  tmpV.copy(pos).addScaledVector(fwd, -9.8);
  tmpV.y = at.pos.y + 4.4;
  camPos.lerp(tmpV, 1 - Math.exp(-dt * 5.5));
  tmpV2.copy(pos).addScaledVector(fwd, 9);
  tmpV2.y = at.pos.y + 1.3;
  camLook.lerp(tmpV2, 1 - Math.exp(-dt * 7));
  camera.position.set(camPos.x + shX, camPos.y + shY, camPos.z);
  camera.lookAt(camLook);
}

// --- cockpit dials + cluster screen (redrawn live, 10 Hz) ------------------
function drawGaugeFace(g, opts) {
  const C = 128, R = 120;
  const labels = opts.labels;
  const major = labels.length - 1;
  g.clearRect(0, 0, 256, 256);
  const grad = g.createRadialGradient(C, C, 20, C, C, R);
  grad.addColorStop(0, '#1f2937');
  grad.addColorStop(1, '#030712');
  g.fillStyle = grad;
  g.beginPath(); g.arc(C, C, R, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#4b5563'; g.lineWidth = 5;
  g.beginPath(); g.arc(C, C, R - 3, 0, Math.PI * 2); g.stroke();
  const ang = (frac) => ((135 + frac * 270) * Math.PI) / 180;
  // Redline arc (tach) and boost arc (speedo).
  if (opts.redlineFrom != null) {
    g.strokeStyle = '#ef4444'; g.lineWidth = 9;
    g.beginPath(); g.arc(C, C, R - 14, ang(opts.redlineFrom), ang(1)); g.stroke();
  }
  if (opts.boostFrac != null && opts.boostFrac > 0) {
    g.strokeStyle = '#22d3ee'; g.lineWidth = 9;
    g.beginPath(); g.arc(C, C, R - 14, ang(0), ang(opts.boostFrac)); g.stroke();
  }
  // Ticks + labels.
  g.fillStyle = '#e5e7eb';
  g.strokeStyle = '#e5e7eb';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const tick = (frac, len, w) => {
    const a = ang(frac);
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(C + Math.cos(a) * (R - 8 - len), C + Math.sin(a) * (R - 8 - len));
    g.lineTo(C + Math.cos(a) * (R - 8), C + Math.sin(a) * (R - 8));
    g.stroke();
  };
  for (let i = 0; i <= major; i++) {
    const frac = i / major;
    tick(frac, 14, 4);
    const a = ang(frac);
    g.font = '700 24px Arial, sans-serif';
    g.fillText(labels[i], C + Math.cos(a) * (R - 44), C + Math.sin(a) * (R - 44));
    if (i < major) tick(frac + 0.5 / major, 8, 2);
  }
  // Sub-label (gear / BOOST) and unit, under the hub.
  if (opts.sub) {
    g.fillStyle = opts.subColor || '#fde68a';
    g.font = '900 40px Arial, sans-serif';
    g.fillText(opts.sub, C, C + 62);
  }
  if (opts.unit) {
    g.fillStyle = '#9ca3b8';
    g.font = '700 20px Arial, sans-serif';
    g.fillText(opts.unit, C, C + 88);
  }
  // Needle on top, then the hub cap.
  const na = ang(opts.needleFrac);
  g.strokeStyle = opts.needleColor || '#ef4444';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(C - Math.cos(na) * 14, C - Math.sin(na) * 14);
  g.lineTo(C + Math.cos(na) * 92, C + Math.sin(na) * 92);
  g.stroke();
  g.fillStyle = '#1f2937';
  g.beginPath(); g.arc(C, C, 13, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#9ca3af'; g.lineWidth = 3;
  g.beginPath(); g.arc(C, C, 13, 0, Math.PI * 2); g.stroke();
}

function drawScreen(g, gear, lap, pos, time, boostFrac) {
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#1e293b');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#22d3ee'; g.lineWidth = 3;
  g.strokeRect(2, 2, 252, 124);
  // Big gear, left.
  g.textAlign = 'center';
  g.fillStyle = '#94a3b8';
  g.font = '700 15px Arial, sans-serif';
  g.fillText('GEAR', 48, 22);
  g.fillStyle = '#fde68a';
  g.font = '900 64px Arial, sans-serif';
  g.fillText(String(gear), 48, 78);
  // Lap / position / time, right.
  g.textAlign = 'left';
  g.fillStyle = '#f8fafc';
  g.font = '700 24px Arial, sans-serif';
  g.fillText(`LAP ${lap}/3`, 108, 36);
  g.fillText(`P${pos}`, 108, 66);
  g.fillStyle = '#67e8f9';
  g.font = '700 22px Arial, sans-serif';
  g.fillText(hud.fmtTime(time), 108, 96);
  // Boost bar along the bottom.
  g.fillStyle = '#1e293b';
  g.fillRect(12, 110, 232, 8);
  if (boostFrac > 0) {
    const bg = g.createLinearGradient(12, 0, 244, 0);
    bg.addColorStop(0, '#22d3ee');
    bg.addColorStop(1, '#f59e0b');
    g.fillStyle = bg;
    g.fillRect(12, 110, 232 * boostFrac, 8);
  }
}

function updateDashDisplays() {
  const kmh = Math.abs(player.speed) * 3.6;
  const gear = Math.min(6, 1 + Math.floor(kmh / 35));
  const rpm = 2000 + ((kmh % 35) / 35) * 6000;
  const boostFrac = Math.max(0, Math.min(1, player.boostTime / 1.6));
  drawGaugeFace(dash.userData.tachCtx, {
    labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8'],
    redlineFrom: 6.5 / 8, needleFrac: clamp(rpm / 8000, 0, 1),
    sub: String(gear), subColor: '#fde68a', unit: 'RPM ×1000',
  });
  drawGaugeFace(dash.userData.speedoCtx, {
    labels: ['0', '40', '80', '120', '160', '200', '240', '280'],
    needleFrac: clamp(kmh / 280, 0, 1), boostFrac,
    sub: boostFrac > 0 ? 'BOOST' : '', subColor: '#22d3ee', unit: 'km/h',
  });
  drawScreen(
    dash.userData.screenCtx, gear, Math.min(player.lap, 3),
    rankCars(carStates).get(player) || 6, raceTime, boostFrac,
  );
  dash.userData.tachTex.needsUpdate = true;
  dash.userData.speedoTex.needsUpdate = true;
  dash.userData.screenTex.needsUpdate = true;
}

// Rear-view mirror: a real second render pass. A small camera behind the
// car looks back down the road into a 256x80 target; the mirror plane
// shows that texture (flipped, as a mirror should be). Updated ~8 Hz so
// it stays cheap; it never touches physics, so it cannot change the race.
let mirrorMs = 0;
function updateMirror(dt) {
  mirrorTick += dt;
  if (mirrorTick < 0.12) return;
  mirrorTick = 0;
  const at = trackAt(track, player.s);
  const fwd = at.tangent;
  rearCam.position.copy(at.pos).addScaledVector(fwd, -1.2);
  rearCam.position.y = at.pos.y + 1.55;
  tmpV.copy(at.pos).addScaledVector(fwd, -30);
  tmpV.y = at.pos.y + 0.4;
  rearCam.lookAt(tmpV);
  const t0 = performance.now();
  renderer.setRenderTarget(mirrorRT);
  renderer.render(scene, rearCam);
  renderer.setRenderTarget(null);
  const ms = performance.now() - t0;
  mirrorMs = mirrorMs * 0.9 + ms * 0.1;
  window.__mirrorMs = mirrorMs;
}

// --- particles ---------------------------------------------------------------
const dustPos = new THREE.Vector3();
function spawnCarParticles(dt) {
  for (let i = 0; i < carStates.length; i++) {
    const st = carStates[i];
    if (st.speed < 4) continue;
    const at = trackAt(track, st.s);
    const rear = at.pos.clone().addScaledVector(at.normal, st.lat).addScaledVector(at.tangent, -1.8);
    rear.y = at.pos.y + 0.3;
    if (st.drifting || st.offroad) {
      dustPos.copy(rear);
      dustPos.x += (Math.random() - 0.5) * 1.4;
      dustPos.z += (Math.random() - 0.5) * 1.4;
      particles.spawn(
        dustPos,
        new THREE.Vector3((Math.random() - 0.5) * 2, 1.2 + Math.random(), (Math.random() - 0.5) * 2),
        st.offroad ? 'dust' : 'smoke',
        1.3,
        1.6,
        2.2,
      );
    }
    if (st.boostTime > 0 && i === playerIndex) {
      dustPos.copy(rear);
      particles.spawn(dustPos, new THREE.Vector3(0, 0.4, 0), 'flame', 0.32, 1.3, -1.5);
    }
  }
}

// --- main loop ---------------------------------------------------------------
let lastT = performance.now();
let acc = 0;
const STEP = 1 / 60;
let frames = 0;
let fpsTime = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  const time = now / 1000;
  frames++;
  fpsTime += dt;

  // One-frame key handling.
  if (input.wasPressed('KeyC')) {
    camMode = camMode === 'chase' ? 'hood' : camMode === 'hood' ? 'cockpit' : 'chase';
    hud.showMessage(camMode === 'cockpit' ? 'COCKPIT VIEW' : camMode === 'hood' ? 'HOOD CAM' : 'CHASE CAM', '', 1);
  }
  if (input.wasPressed('KeyP') && (state === 'racing' || state === 'paused')) {
    if (state === 'racing') {
      prevState = 'racing';
      state = 'paused';
      hud.showMessage('PAUSED', 'press P to resume', 999);
    } else {
      state = 'racing';
      hud.showMessage('', '', 0.01);
    }
  }
  if (input.wasPressed('KeyR') && state !== 'menu') {
    hud.showMenu();
    state = 'menu';
    placeOnGrid();
    syncAllMeshes(0);
  }
  if (input.wasPressed('KeyM')) {
    const muted = audio.toggleMute();
    hud.showMessage(muted ? 'SOUND OFF' : 'SOUND ON', '', 1);
  }
  if (state === 'menu') {
    if (input.wasPressed('Digit1')) picked = 0;
    if (input.wasPressed('Digit2')) picked = 1;
    if (input.wasPressed('Digit3')) picked = 2;
    [...cardsEl.children].forEach((c, j) => c.classList.toggle('sel', j === picked));
    if (input.wasPressed('Enter') || input.anyKey) {
      if (input.wasPressed('Enter')) startRace();
    }
  }
  if (input.wasPressed('Enter') && state === 'finished') {
    hud.showMenu();
    state = 'menu';
    placeOnGrid();
  }

  // Fixed-step simulation.
  if (state === 'countdown') {
    countdownT -= dt;
    const n = Math.ceil(countdownT - 0.6);
    if (n !== countdownShown && n >= 0 && n <= 3) {
      countdownShown = n;
      hud.setCountdown(n);
      audio.beep(n === 0 ? 880 : 440, n === 0 ? 0.3 : 0.14);
      if (n === 0) hud.showMessage('', '', 0.01);
    }
    if (countdownT <= 0) {
      state = 'racing';
      hud.setCountdown(null);
      hud.showMessage('GO!', '', 0.9);
    }
    stepField(0, false);
  } else if (state === 'racing') {
    raceTime += dt;
    acc += dt;
    while (acc >= STEP) {
      stepField(STEP, true);
      acc -= STEP;
    }
    audio.setEngine(player.speed, player.drifting, true);
  } else if (state === 'finished') {
    acc += dt;
    while (acc >= STEP) {
      stepField(STEP, false);
      acc -= STEP;
    }
    audio.setEngine(0, false, false);
  } else if (state === 'menu') {
    // Cars sit on the grid; the camera orbits them.
    audio.setEngine(0, false, false);
  }

  // Visuals every frame.
  for (let i = 0; i < carStates.length; i++) syncCarMesh(i, dt);
  updateCamera(dt, time);
  updateScenery(scenery.animated, dt, time);
  for (const pad of pads) {
    pad.mat.emissiveIntensity = 1.3 + Math.sin(time * 4 + pad.s) * 0.7;
  }
  spawnCarParticles(dt);
  particles.update(dt);
  if (state === 'racing' || state === 'finished') hud.update(raceView());
  const speedEl = document.getElementById('speedlines');
  const kmh = Math.abs(player.speed) * 3.6;
  speedEl.style.opacity = state === 'racing' ? String(clamp((kmh - 150) / 120, 0, 0.85)) : '0';

  window.__race = window.__race || {};
  if (state === 'racing' || state === 'finished') {
    window.__race = {
      finished: state === 'finished',
      time: player.finishTime || raceTime,
      bestLap: isFinite(bestLap) ? bestLap : 0,
      position: rankCars(carStates).get(player) || 6,
      laps: player.lap,
      speed: player.speed,
      fps: fpsTime > 0 ? frames / fpsTime : 0,
    };
  }

  input.endFrame();
  renderer.render(scene, camera);
}

function syncAllMeshes(dt) {
  for (let i = 0; i < carStates.length; i++) syncCarMesh(i, dt);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Touch buttons.
input.bindHold(document.getElementById('btnLeft'), 'left');
input.bindHold(document.getElementById('btnRight'), 'right');
input.bindHold(document.getElementById('btnGas'), 'up');
input.bindHold(document.getElementById('btnBrake'), 'brake');
document.getElementById('btnGas').addEventListener('pointerdown', () => audio.ensure());
// Camera button: same action as the C key, for touch screens with no
// keyboard — each tap cycles chase -> hood -> cockpit.
input.bindTap(document.getElementById('camlabel'), 'KeyC');

// --- fast-forward + screenshot staging ---------------------------------------
function fastForward(seconds) {
  // Fast-forwarding jumps straight into the race: no countdown.
  if (state === 'countdown' || state === 'menu') {
    state = 'racing';
    hud.setCountdown(null);
  }
  const steps = Math.round(seconds / STEP);
  for (let n = 0; n < steps; n++) {
    if (state === 'racing') raceTime += STEP;
    stepField(STEP, false);
    spawnCarParticles(STEP);
    particles.update(STEP);
    if (player.finished) break;
  }
  for (let i = 0; i < carStates.length; i++) syncCarMesh(i, 0);
  renderer.render(scene, camera);
}

function hairpinS() {
  let best = 0;
  let bestK = 0;
  for (const sm of track.samples) {
    if (Math.abs(sm.curvature) > bestK) {
      bestK = Math.abs(sm.curvature);
      best = sm.s;
    }
  }
  return best;
}

// Settle the smoothed chase camera on its target before a staged render.
function snapCamera() {
  for (let i = 0; i < 80; i++) updateCamera(0.016, 10 + i * 0.016);
}

function stageShot(kind) {
  staging = true;
  state = 'shot';
  hud.hideMenu();
  hud.hideResults();
  hud.setCountdown(null);
  if (kind === 'grid') {
    placeOnGrid();
    for (let i = 0; i < carStates.length; i++) syncCarMesh(i, 0);
    // Front three-quarter view of the grid from the sea side, looking
    // down the beach straight: cars, gantry, stands behind them.
    const start = trackAt(track, 0);
    camera.position.copy(start.pos).addScaledVector(start.tangent, -20).addScaledVector(start.normal, 17);
    camera.position.y = start.pos.y + 6.5;
    tmpV.copy(start.pos).addScaledVector(start.tangent, 26);
    tmpV.y = start.pos.y + 1;
    camera.lookAt(tmpV);
    camera.fov = 58;
    camera.updateProjectionMatrix();
    frozenCamera = true;
    hud.update(raceView());
    renderer.render(scene, camera);
    window.__shotReady = true;
    return;
  }
  if (kind === 'cockpit') {
    camMode = 'cockpit';
    startRace();
    state = 'racing';
    player.s = track.length * 0.2;
    player.lat = 1.5;
    player.speed = 52;
    // One rival just behind so the rear-view mirror shows a car behind.
    const behind = carStates.find((c) => c !== player);
    behind.s = player.s - 12;
    behind.lat = 2.5;
    behind.speed = 52;
    fastForward(1.0);
    state = 'shot';
    snapCamera();
    hud.update(raceView());
    renderer.render(scene, camera);
    window.__shotReady = true;
    return;
  }
  if (kind === 'drift') {
    camMode = 'chase';
    startRace();
    state = 'racing';
    const hs = hairpinS();
    player.s = hs - 55;
    player.lat = -4;
    player.speed = 60;
    // Rivals around for the chase.
    carStates.forEach((c, i) => {
      if (c !== player) {
        c.s = hs - 40 + i * 9;
        c.lat = (i % 2 === 0 ? 1 : -1) * 2.5;
        c.speed = 55;
      }
    });
    fastForward(1.7);
    state = 'shot';
    snapCamera();
    hud.update(raceView());
    renderer.render(scene, camera);
    window.__shotReady = true;
    return;
  }
  if (kind === 'finish') {
    camMode = 'chase';
    startRace();
    state = 'racing';
    // Final lap, realistic race time: the crossing finishes the race.
    raceTime = 74.0;
    player.lap = 3;
    player.lapStart = 37.0;
    player.lapTimes = [36.9, 37.2];
    bestLap = 36.9;
    player.s = track.length - 40;
    player.lat = 0.5;
    player.speed = 72;
    carStates.forEach((c, i) => {
      if (c !== player) {
        c.s = track.length - 90 - i * 14;
        c.lap = 3;
        c.lat = (i % 2 === 0 ? 1 : -1) * 2;
        c.speed = 66;
      }
    });
    fastForward(4);
    state = 'shot';
    hud.showMessage('', '', 0.01);
    const at = trackAt(track, player.s);
    const p = at.pos.clone().addScaledVector(at.normal, player.lat);
    particles.confetti(new THREE.Vector3(p.x, p.y + 2, p.z), 120);
    particles.update(0.4);
    // Photo-finish camera: low on the sea side, in front of the gantry,
    // looking back at the winner under it (stands are further down the
    // straight now, out of this frame).
    const start = trackAt(track, 0);
    camera.position.copy(start.pos).addScaledVector(start.tangent, -16).addScaledVector(start.normal, 15);
    camera.position.y = start.pos.y + 3.5;
    tmpV.copy(start.pos).addScaledVector(start.tangent, 12);
    tmpV.y = start.pos.y + 2;
    camera.lookAt(tmpV);
    camera.fov = 55;
    camera.updateProjectionMatrix();
    frozenCamera = true;
    hud.update(raceView());
    renderer.render(scene, camera);
    window.__shotReady = true;
    return;
  }
  // Default: cover — mid-race on the lagoon bridge at sunset.
  camMode = 'chase';
  startRace();
  state = 'racing';
  player.s = track.length * 0.66;
  player.lat = 1.2;
  player.speed = 68;
  carStates.forEach((c, i) => {
    if (c !== player) {
      c.s = track.length * 0.66 + 22 + i * 16;
      c.lat = (i % 2 === 0 ? -2 : 2);
      c.speed = 64;
    }
  });
  fastForward(1.4);
  state = 'shot';
  snapCamera();
  hud.update(raceView());
  renderer.render(scene, camera);
  window.__shotReady = true;
}

// --- boot ----------------------------------------------------------------------
placeOnGrid();
syncAllMeshes(0);
window.__game = { state: () => state, cars: carStates, trackLength: track.length, seed: SEED };
window.__shotReady = false;

if (SHOT) {
  // Staged screenshot: build the scene, render once, signal readiness.
  setTimeout(() => {
    try {
      stageShot(SHOT);
    } catch (e) {
      window.__errors.push('stageShot: ' + String(e && e.message || e));
      window.__shotReady = true;
    }
  }, 600);
  requestAnimationFrame(frame);
} else {
  if (AUTO) startRace();
  if (FF > 0 && AUTO) {
    setTimeout(() => fastForward(FF), 800);
  }
  requestAnimationFrame(frame);
}
