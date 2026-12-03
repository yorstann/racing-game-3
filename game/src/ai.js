// ai.js — rival drivers and the autopilot. Rivals follow a racing line,
// brake early for corners, and rubber-band to the player so the field
// stays close for a whole race. The autopilot drives the player's car the
// same way for playtests and screenshot staging.
import { trackAt, cornerSpeed } from './track.js';
import { clamp } from './seeded.js';

function driveLine(car, track, skill, dt, laneOffset) {
  const aheadFar = trackAt(track, car.s + 95);
  const aheadNear = trackAt(track, car.s + 26);
  // Target speed: the corner ahead sets it, skill scales it.
  const limit = cornerSpeed(aheadFar.curvature) * car.driver.grip * skill.top;
  const top = car.driver.top * skill.top;
  const want = Math.min(top, limit + 4);

  // Racing line: outside on entry, inside at the apex.
  const entryLine = clamp(-aheadFar.curvature * 1400, -4.2, 4.2);
  const apexLine = clamp(aheadNear.curvature * 900, -4.5, 4.5);
  const targetLat = clamp(entryLine * 0.55 + apexLine * 0.45 + laneOffset, -5.2, 5.2);

  let throttle = 0;
  let brake = 0;
  if (car.speed < want) throttle = 1;
  else if (car.speed > want * 1.06) brake = 1;
  // Lift early when a slow corner looms.
  if (aheadFar.curvature !== 0 && car.speed > limit * 1.15) brake = 1;

  const steer = clamp((targetLat - car.lat) * 0.32 - car.latVel * 0.22, -1, 1);
  return { throttle, brake, steer };
}

export function makeSkill(rng, base) {
  return {
    top: base * rng.range(0.94, 1.0),
    lane: rng.range(-2.2, 2.2),
  };
}

// Rival driver: racing line + rubber-banding to the player + avoidance.
export function driveAI(car, track, cars, player, dt, skill) {
  const input = driveLine(car, track, skill, dt, skill.lane);

  // Rubber-band: fall back when far behind, ease off when far ahead.
  const gap = player.progress - car.progress;
  if (gap > 90) input.throttle = 1;
  if (gap < -140 && car.speed > car.driver.top * 0.82) input.throttle = 0;

  // Don't ram the car ahead: lift and step aside.
  for (const other of cars) {
    if (other === car) continue;
    const ds = other.s - car.s;
    if (ds > 0 && ds < 13 && Math.abs(other.lat - car.lat) < 2.2) {
      input.throttle = 0;
      const side = other.lat >= 0 ? -1 : 1;
      input.steer = clamp(input.steer + side * 0.45, -1, 1);
    }
  }
  return input;
}

// Autopilot for the player's car (playtests, screenshots): same line,
// but it also hunts boost pads on the straights.
export function driveAutopilot(car, track, pads, dt) {
  const input = driveLine(car, track, { top: 1.0, lane: 0 }, dt, 0);
  if (pads && car.speed > 40) {
    let best = null;
    let bestDs = 1e9;
    for (const pad of pads) {
      const ds = (pad.s - car.s + track.length) % track.length;
      if (ds > 20 && ds < 130 && ds < bestDs) {
        best = pad;
        bestDs = ds;
      }
    }
    if (best) {
      input.steer = clamp(input.steer + (best.lat - car.lat) * 0.12, -1, 1);
    }
  }
  return input;
}
