// cars.js — six drivers, six silhouettes. Each car is built from boxes,
// cylinders and a number plate, so the field reads at a glance in a
// screenshot: coupe, open-wheel dart, pickup, GT, buggy and F1-style.
import * as THREE from 'three';

// name, number, paint, top speed (m/s), acceleration, corner grip.
// The three player picks are first; all six race.
export const DRIVERS = [
  { name: 'Kilau', num: 7, color: 0xff6a1a, top: 74, accel: 16, grip: 1.0, body: 'coupe' },
  { name: 'Badai', num: 21, color: 0x2563eb, top: 78, accel: 14, grip: 0.92, body: 'dart' },
  { name: 'Karang', num: 33, color: 0x16a34a, top: 70, accel: 18, grip: 1.06, body: 'pickup' },
  { name: 'Ombak', num: 55, color: 0x9333ea, top: 76, accel: 15, grip: 0.97, body: 'gt' },
  { name: 'Senja', num: 88, color: 0xeab308, top: 71, accel: 17, grip: 1.02, body: 'buggy' },
  { name: 'Pelangi', num: 12, color: 0xf8fafc, top: 77, accel: 15, grip: 0.95, body: 'f1' },
];

function numberTexture(num, fg = '#111827') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = fg;
  g.font = '900 84px Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(num), 64, 68);
  return new THREE.CanvasTexture(c);
}

function box(w, h, d, color, opts = {}) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({
      color,
      roughness: opts.rough ?? 0.35,
      metalness: opts.metal ?? 0.55,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.ei ?? 1,
    }),
  );
  m.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  return m;
}

export function buildCar(driver) {
  const group = new THREE.Group();
  const paint = driver.color;
  const glass = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
  const wheels = [];

  const addWheel = (x, z, r, wdt) => {
    const wheel = new THREE.Group();
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, wdt, 14), dark);
    tyre.rotation.x = Math.PI / 2;
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.55, r * 0.55, wdt + 0.02, 10),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.3, metalness: 0.8 }),
    );
    hub.rotation.x = Math.PI / 2;
    wheel.add(tyre, hub);
    wheel.position.set(x, r, z);
    group.add(wheel);
    wheels.push(wheel);
    return wheel;
  };

  const addSpoiler = (x, y, wdt) => {
    const wing = box(0.5, 0.08, wdt, paint, { x, y, z: 0 });
    group.add(wing);
    group.add(box(0.08, 0.35, 0.14, dark, { x: x + 0.1, y: y - 0.2, z: -wdt / 2 + 0.25 }));
    group.add(box(0.08, 0.35, 0.14, dark, { x: x + 0.1, y: y - 0.2, z: wdt / 2 - 0.25 }));
  };

  const addLights = (frontX) => {
    for (const z of [-0.62, 0.62]) {
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xfff7cc, emissive: 0xfde68a, emissiveIntensity: 2.4 }),
      );
      head.position.set(frontX, 0.62, z);
      group.add(head);
      const tail = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2 }),
      );
      tail.position.set(-2.05, 0.66, z);
      group.add(tail);
    }
  };

  const addNumber = (x, y, z, ry) => {
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.62),
      new THREE.MeshStandardMaterial({ map: numberTexture(driver.num), roughness: 0.5 }),
    );
    plate.position.set(x, y, z);
    plate.rotation.y = ry;
    group.add(plate);
  };

  // --- one body shape per driver ---------------------------------------
  if (driver.body === 'coupe') {
    group.add(box(4.3, 0.5, 1.9, paint, { y: 0.55 }));
    group.add(box(1.7, 0.42, 1.7, paint, { x: -0.2, y: 0.95 }));
    const shield = box(1.5, 0.06, 1.5, 0x0f172a, { x: 0.55, y: 1.0, z: 0, rx: -0.5 });
    shield.material = glass;
    group.add(shield);
    addSpoiler(-2.0, 1.28, 1.9);
    addWheel(1.45, -0.95, 0.36, 0.32);
    addWheel(1.45, 0.95, 0.36, 0.32);
    addWheel(-1.45, -0.95, 0.36, 0.32);
    addWheel(-1.45, 0.95, 0.36, 0.32);
    addLights(2.16);
    addNumber(-0.2, 1.19, 0.86, 0);
    addNumber(-0.2, 1.19, -0.86, Math.PI);
  } else if (driver.body === 'dart') {
    group.add(box(3.9, 0.34, 1.1, paint, { y: 0.5 }));
    group.add(box(1.3, 0.5, 0.9, paint, { x: -0.4, y: 0.85 }));
    const shield = box(1.1, 0.06, 0.8, 0x0f172a, { x: 0.35, y: 0.92, z: 0, rx: -0.55 });
    shield.material = glass;
    group.add(shield);
    addSpoiler(-1.85, 1.15, 2.1);
    addWheel(1.35, -0.85, 0.4, 0.36);
    addWheel(1.35, 0.85, 0.4, 0.36);
    addWheel(-1.35, -0.85, 0.4, 0.36);
    addWheel(-1.35, 0.85, 0.4, 0.36);
    addLights(1.98);
    addNumber(-0.4, 1.12, 0.47, 0);
  } else if (driver.body === 'pickup') {
    group.add(box(4.5, 0.55, 2.0, paint, { y: 0.62 }));
    group.add(box(1.9, 0.85, 1.9, paint, { x: -0.9, y: 1.25 }));
    const shield = box(1.7, 0.06, 1.7, 0x0f172a, { x: 0.15, y: 1.3, z: 0, rx: -0.35 });
    shield.material = glass;
    group.add(shield);
    group.add(box(1.4, 0.3, 1.7, dark, { x: 1.25, y: 0.95 })); // bed
    addSpoiler(-2.1, 1.05, 1.9);
    addWheel(1.5, -1.0, 0.42, 0.36);
    addWheel(1.5, 1.0, 0.42, 0.36);
    addWheel(-1.5, -1.0, 0.42, 0.36);
    addWheel(-1.5, 1.0, 0.42, 0.36);
    addLights(2.26);
    addNumber(-0.9, 1.3, 0.97, 0);
  } else if (driver.body === 'gt') {
    group.add(box(4.6, 0.42, 1.85, paint, { y: 0.5 }));
    group.add(box(1.1, 0.3, 1.6, paint, { x: 1.55, y: 0.62 })); // long nose
    group.add(box(1.6, 0.45, 1.6, paint, { x: -0.7, y: 0.9 }));
    const shield = box(1.4, 0.06, 1.45, 0x0f172a, { x: 0.15, y: 0.95, z: 0, rx: -0.5 });
    shield.material = glass;
    group.add(shield);
    addSpoiler(-2.2, 1.18, 1.85);
    addWheel(1.55, -0.92, 0.35, 0.3);
    addWheel(1.55, 0.92, 0.35, 0.3);
    addWheel(-1.55, -0.92, 0.35, 0.3);
    addWheel(-1.55, 0.92, 0.35, 0.3);
    addLights(2.32);
    addNumber(-0.7, 1.14, 0.82, 0);
  } else if (driver.body === 'buggy') {
    group.add(box(3.9, 0.5, 1.8, paint, { y: 0.85 }));
    group.add(box(1.4, 0.5, 1.4, paint, { x: -0.3, y: 1.35 }));
    // roll bar
    const bar = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 8, 16, Math.PI), dark);
    bar.position.set(-0.3, 1.55, 0);
    bar.rotation.y = Math.PI / 2;
    group.add(bar);
    addSpoiler(-1.85, 1.5, 1.8);
    addWheel(1.35, -0.95, 0.5, 0.42);
    addWheel(1.35, 0.95, 0.5, 0.42);
    addWheel(-1.35, -0.95, 0.5, 0.42);
    addWheel(-1.35, 0.95, 0.5, 0.42);
    addLights(1.98);
    addNumber(-0.3, 1.62, 0.72, 0);
  } else {
    // f1 — long, low, wide wings
    group.add(box(5.0, 0.32, 1.0, paint, { y: 0.42 }));
    group.add(box(2.2, 0.1, 1.9, paint, { x: 1.9, y: 0.3 })); // front wing
    group.add(box(1.2, 0.45, 0.85, paint, { x: -0.5, y: 0.72 }));
    const shield = box(0.9, 0.06, 0.7, 0x0f172a, { x: 0.15, y: 0.8, z: 0, rx: -0.55 });
    shield.material = glass;
    group.add(shield);
    addSpoiler(-2.35, 1.05, 2.0);
    addWheel(1.6, -0.85, 0.38, 0.4);
    addWheel(1.6, 0.85, 0.38, 0.4);
    addWheel(-1.6, -0.85, 0.38, 0.4);
    addWheel(-1.6, 0.85, 0.38, 0.4);
    addLights(2.52);
    addNumber(-0.5, 0.97, 0.44, 0);
  }

  // Soft blob shadow so cars sit on the road.
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1.05, 0.5, 1);
  shadow.position.y = 0.03;
  group.add(shadow);

  return { group, wheels, driver };
}

// Per-frame cosmetics: spin wheels, lean into corners, squat on boost.
export function animateCar(car, speed, steer, boosting, dt) {
  for (const w of car.wheels) {
    w.rotation.z -= (speed * dt) / 0.38;
  }
  const targetRoll = -steer * Math.min(0.09, Math.abs(speed) * 0.0012);
  car.group.rotation.z += (targetRoll - car.group.rotation.z) * Math.min(1, dt * 8);
  const targetPitch = boosting ? -0.02 : speed > 1 ? 0.008 : 0;
  car.group.rotation.x += (targetPitch - car.group.rotation.x) * Math.min(1, dt * 6);
}
