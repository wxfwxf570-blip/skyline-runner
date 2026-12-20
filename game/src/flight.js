// flight.js — arcade-but-honest flight model: throttle, bank-to-turn, stall, fuel, damage.
import { clamp, flightBasis, lerp, v3, wrapAngle } from './math3d.js';
import { RUNWAY, START, isOnRunway, terrainHeight } from './world.js';

export function newFlight() {
  return {
    pos: START.pos.slice(), yaw: START.yaw, pitch: START.pitch, roll: 0,
    speed: START.speed, throttle: 0.72, vy: 0,
    fuel: 100, hull: 100, boost: false, stalled: false, grounded: false,
  };
}
export const knots = (f) => f.speed * 1.944;
export const feet = (f) => Math.max(0, (f.pos[1] - RUNWAY.elev) * 3.281);
export const headingDeg = (f) => ((f.yaw * 180 / Math.PI) % 360 + 360) % 360;
export function groundHeightAt(f) {
  return isOnRunway(f.pos[0], f.pos[2]) ? RUNWAY.elev : terrainHeight(f.pos[0], f.pos[2]);
}

// controls: {bank:-1..1, pitch:-1..1, throttleDelta, boost} — stepped at fixed dt by main.
export function stepFlight(f, controls, dt) {
  const events = [];
  f.throttle = clamp(f.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  f.boost = controls.boost && f.fuel > 0;
  // Bank: controls roll toward a target, wings level themselves when released.
  const targetRoll = controls.bank * 1.05;
  f.roll = lerp(f.roll, targetRoll, 1 - Math.exp(-dt * 3.4));
  // Pitch authority fades at low speed — that is what makes the stall bite.
  const authority = clamp(f.speed / 46, 0.25, 1);
  f.pitch = clamp(f.pitch + controls.pitch * dt * 0.58 * authority, -0.72, 0.62);
  if (controls.pitch === 0) f.pitch = lerp(f.pitch, 0.015, 1 - Math.exp(-dt * 0.55));
  // Coordinated turn: bank + speed make heading change; nose drops a touch in steep banks.
  f.yaw = wrapAngle(f.yaw + Math.tan(f.roll) * 9.81 / Math.max(f.speed, 18) * dt * 1.55);
  // Energy: throttle and boost push, drag and climbing bleed speed.
  const thrust = f.throttle * 30 + (f.boost ? 17 : 0);
  const drag = 0.0038 * f.speed * f.speed + Math.abs(f.roll) * 2.2;
  f.speed = clamp(f.speed + (thrust - drag - Math.sin(f.pitch) * 13.5) * dt, 12, 118);
  f.stalled = f.speed < 30 && !f.grounded;
  if (f.stalled) f.pitch = lerp(f.pitch, -0.34, 1 - Math.exp(-dt * 1.6)); // nose drops, as it should
  const { forward } = flightBasis(f.yaw, f.pitch, f.roll);
  const sink = f.stalled ? (30 - f.speed) * 0.55 : 0;
  f.vy = forward[1] * f.speed - sink;
  // Ground effect: the wing cushions the last metres, so a flare can grease it on.
  const heightAbove = f.pos[1] - groundHeightAt(f);
  if (heightAbove < 20 && f.speed > 28 && f.vy < 0)
    f.vy = Math.max(f.vy, -(3.2 + heightAbove * 0.34));
  f.pos = v3.add(f.pos, [forward[0] * f.speed * dt, f.vy * dt, forward[2] * f.speed * dt]);
  f.pos[0] = clamp(f.pos[0], -3050, 3050); f.pos[2] = clamp(f.pos[2], -3050, 3050);
  f.pos[1] = Math.min(f.pos[1], 780);
  // Fuel burns with throttle; boost is thirsty. Empty tanks mean a glide home.
  f.fuel = clamp(f.fuel - dt * (0.16 + f.throttle * 0.42 + (f.boost ? 0.9 : 0)), 0, 100);
  if (f.fuel <= 0) f.throttle = Math.max(0, f.throttle - dt * 0.8);
  // Ground contact: gentle + aligned + slow on the strip is a landing, anything else hurts.
  const ground = groundHeightAt(f);
  if (f.pos[1] <= ground + 2.6) {
    const onStrip = isOnRunway(f.pos[0], f.pos[2]);
    const aligned = Math.abs(Math.sin(f.yaw)) < 0.38;             // roughly along the strip
    if (onStrip && aligned && f.vy > -7.5 && f.speed < 62 && Math.abs(f.roll) < 0.5) {
      f.pos[1] = ground + 2.6; f.grounded = true; events.push('landed');
    } else if (onStrip && f.vy > -13 && f.speed < 80) {
      f.hull -= 26; f.pos[1] = ground + 7; f.pitch = Math.max(f.pitch, 0.12); f.speed *= 0.82;
      events.push('hard-landing');
    } else {
      events.push('crashed');
    }
  }
  return events;
}
