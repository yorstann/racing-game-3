// physics.js — cars drive on the track spline, not in free 3D space:
// position = arc length s + lateral offset. Corners are grip-limited, so
// braking early wins; boost pads, slipstream, off-road slowdown, drift and
// car-to-car rubs all live here. Laps and positions are computed here too.
import { trackAt, cornerSpeed, ROAD_HALF } from './track.js';
import { clamp } from './seeded.js';

export const LAPS = 3;

export function makeCarState(driver, s, lat) {
  return {
    driver,
    s,
    lat,
    speed: 0,
    latVel: 0,
    lap: 1,
    finished: false,
    finishTime: 0,
    boostTime: 0,
    lastPad: -100,
    offroad: false,
    drifting: false,
    sliding: 0,
    progress: s,
    steerVis: 0,
  };
}

// One fixed step. input: {throttle 0..1, brake 0..1, steer -1..1}.
// Returns events: {lapUp, pad, rub} for sound/HUD.
export function stepCar(car, track, input, dt, pads, time) {
  const events = { lapUp: false, pad: false, rub: false };
  const at = trackAt(track, car.s);
  const ahead = trackAt(track, car.s + 55);
  const grip = car.driver.grip;

  // --- longitudinal ------------------------------------------------------
  const cornerLimit = cornerSpeed(ahead.curvature) * grip;
  let targetTop = car.driver.top;
  if (car.boostTime > 0) {
    targetTop += 13;
    car.boostTime -= dt;
  }
  const want = Math.min(targetTop, cornerLimit + 6);
  if (input.throttle > 0 && car.speed < want) {
    car.speed += car.driver.accel * input.throttle * dt * (car.boostTime > 0 ? 1.9 : 1);
  }
  if (input.brake > 0) car.speed -= 34 * input.brake * dt;
  // Drag + rolling resistance; stronger when off the racing line.
  car.speed -= car.speed * 0.06 * dt + 0.4 * dt;
  if (car.speed > want + 2) {
    // Too fast for the corner ahead: slide wide, scrub speed.
    car.speed -= (car.speed - want) * 1.4 * dt;
    car.drifting = true;
    car.sliding = clamp(car.sliding + dt * 2, 0, 1);
    car.latVel += (at.curvature > 0 ? -1 : 1) * 3.2 * dt;
  } else {
    car.drifting = car.speed > 52 && Math.abs(input.steer) > 0.75;
    car.sliding = Math.max(0, car.sliding - dt * 1.5);
  }
  if (car.speed < 0) car.speed = 0;
  if (car.speed > 92) car.speed = 92;

  // --- lateral -----------------------------------------------------------
  const steerAuthority = clamp(Math.abs(car.speed) / 28, 0.15, 1);
  car.latVel += input.steer * 14 * steerAuthority * dt;
  car.latVel *= Math.max(0, 1 - 4.2 * dt);
  car.lat += car.latVel * dt;
  const maxLat = ROAD_HALF + 7;
  if (car.lat > maxLat) {
    car.lat = maxLat;
    car.latVel *= -0.3;
  }
  if (car.lat < -maxLat) {
    car.lat = -maxLat;
    car.latVel *= -0.3;
  }
  car.offroad = Math.abs(car.lat) > ROAD_HALF + 0.4;
  if (car.offroad) {
    car.speed -= car.speed * 0.55 * dt + 6 * dt;
    if (car.speed < 6) car.speed = 6;
  }
  car.steerVis += (input.steer - car.steerVis) * Math.min(1, dt * 10);

  // --- advance along the track -------------------------------------------
  const prevS = car.s;
  car.s += car.speed * dt;
  if (car.s >= track.length) {
    car.s -= track.length;
    if (!car.finished) {
      car.lap += 1;
      events.lapUp = true;
      if (car.lap > LAPS) {
        car.finished = true;
        car.finishTime = time;
        car.lap = LAPS;
      }
    }
  }
  if (prevS < 0 && car.s >= 0 && car.lap === 1 && car.speed > 0) {
    // crossed the line from the grid into lap 1 (no count)
  }

  // --- boost pads ----------------------------------------------------------
  if (pads) {
    for (const pad of pads) {
      const ds = Math.abs(((car.s - pad.s + track.length * 1.5) % track.length) - track.length * 0.5);
      if (ds < 5 && Math.abs(car.lat - pad.lat) < 2.8 && car.s - car.lastPad > 30) {
        car.lastPad = car.s;
        car.boostTime = 1.6;
        events.pad = true;
      }
    }
  }

  car.progress = car.finished
    ? LAPS * track.length + 1000 - car.finishTime
    : (car.lap - 1) * track.length + car.s;
  return events;
}

// Push overlapping cars apart (rubbing = camera shake + dust, no damage).
export function resolveCollisions(cars, dt) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      if (a.finished || b.finished) continue;
      let ds = Math.abs(a.s - b.s);
      ds = Math.min(ds, 99999);
      const dLat = Math.abs(a.lat - b.lat);
      if (ds < 4.6 && dLat < 2.4) {
        const push = (2.4 - dLat) * 0.5 + 0.2;
        const dir = a.lat >= b.lat ? 1 : -1;
        a.lat += dir * push * dt * 8;
        b.lat -= dir * push * dt * 8;
        const avg = (a.speed + b.speed) / 2;
        a.speed += (avg - a.speed) * 0.25;
        b.speed += (avg - b.speed) * 0.25;
      }
    }
  }
}

// Positions 1..N by progress (finished cars first, by finish time).
export function rankCars(cars) {
  const order = [...cars].sort((a, b) => b.progress - a.progress);
  const pos = new Map();
  order.forEach((c, i) => pos.set(c, i + 1));
  return pos;
}
