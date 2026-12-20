// main.js — SKYLINE RUNNER game flow: states, ring course scoring, cameras,
// autopilot demo/attract mode and the fixed-step main loop.
import { clamp, flightBasis, lerp, v3, wrapAngle } from './math3d.js';
import { LANDING_TARGET, RINGS, RUNWAY, terrainHeight } from './world.js';
import { groundHeightAt, newFlight, stepFlight } from './flight.js';
import { Renderer } from './renderer.js';
import { Input } from './input.js';
import { GameAudio } from './audio.js';
import { drawHud } from './hud.js';

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const hudCtx = hudCanvas.getContext('2d');
const statusEl = document.getElementById('status');
const renderer = new Renderer(glCanvas);
const input = new Input(hudCanvas);
const audio = new GameAudio();

const params = new URLSearchParams(location.search);
const sceneName = params.get('scene') || params.get('shot') || '';
const demoMode = params.get('demo') === '1' || sceneName !== '';

const g = {
  state: 'menu', flight: newFlight(), score: 0, ringsDone: 0, combo: 0, bestCombo: 0,
  time: 0, timeLeft: 210, message: '', messageUntil: 0, messageColor: '#ffcf3f',
  cockpit: false, muted: false, dusk: 0.12, propAngle: 0, lowAltitude: false,
  target: null, targetLabel: '', targetDist: 0, targetBearing: 0,
  endTitle: '', endLine: '', nearMissArmed: true, warnCooldown: 0,
};
let camEye = null, camTarget = null, camUp = [0, 1, 0];

function say(message, seconds = 2.2, color = '#ffcf3f') {
  g.message = message; g.messageUntil = g.time + seconds; g.messageAt = g.time; g.messageColor = color;
  statusEl.textContent = message;
}
function resetRun() {
  g.flight = newFlight(); g.score = 0; g.ringsDone = 0; g.combo = 0; g.bestCombo = 0;
  g.timeLeft = 210; g.dusk = 0.12; g.nearMissArmed = true; camEye = null;
}
function startRun() {
  resetRun(); g.state = 'flying'; audio.ensure(); audio.click();
  say('RING 1 — FOLLOW THE GOLD ARROW', 2.6);
}
// Scripted showcase scenes (attract mode + screenshots): real flight, autopilot hands.
function setupScene(name) {
  resetRun(); g.state = 'demo';
  const f = g.flight;
  if (name === 'ring') {
    f.pos = [152, 206, -352]; f.yaw = -0.34; f.pitch = -0.03; f.roll = -0.42; f.speed = 56; f.throttle = 0.8;
    g.ringsDone = 4; g.score = 4850; g.combo = 3; g.bestCombo = 3; g.timeLeft = 168; f.fuel = 76;
    say('+1,200  COMBO x3', 99, '#52e88a');
  } else if (name === 'cockpit') {
    f.pos = [-46, 152, 478]; f.yaw = 0.64; f.pitch = 0.01; f.roll = 0.18; f.speed = 53; f.throttle = 0.74;
    g.ringsDone = 2; g.score = 2150; g.combo = 2; g.timeLeft = 184; f.fuel = 84; g.cockpit = true;
    say('RING 3 AHEAD', 99);
  } else if (name === 'landing') {
    f.pos = [262, 80, 828]; f.yaw = Math.PI; f.pitch = -0.055; f.roll = 0.03; f.speed = 41; f.throttle = 0.3;
    g.ringsDone = 12; g.score = 14950; g.combo = 0; g.bestCombo = 6; g.timeLeft = 74; f.fuel = 38; g.dusk = 0.84;
    say('FINAL APPROACH — LAND GENTLY', 99, '#52e88a');
  } else { // chase (cover): over the valley, ring 2 ahead, village and river below
    f.pos = [-58, 134, 838]; f.yaw = -0.57; f.pitch = 0.0; f.roll = -0.3; f.speed = 54; f.throttle = 0.78;
    g.ringsDone = 1; g.score = 950; g.combo = 1; g.timeLeft = 198; f.fuel = 90;
    say('RING 2 — FOLLOW THE GOLD', 99);
  }
  camEye = null;
}
// Autopilot: bank toward the target, pitch for its altitude, hold a target speed.
function autopilotControls(targetPos, targetSpeed) {
  const f = g.flight, to = v3.sub(targetPos, f.pos);
  const desiredYaw = Math.atan2(to[0], -to[2]);
  const yawErr = wrapAngle(desiredYaw - f.yaw);
  const dist = Math.max(30, Math.hypot(to[0], to[2]));
  const desiredPitch = clamp(Math.atan2(to[1], dist), -0.3, 0.3);
  return {
    bank: clamp(yawErr * 1.7, -0.85, 0.85),
    pitch: clamp((desiredPitch - f.pitch) * 2.4, -0.8, 0.8),
    throttleDelta: clamp((targetSpeed - f.speed) * 0.06, -1, 1),
    boost: false,
  };
}
function currentTarget() {
  if (g.ringsDone < RINGS.length) return { pos: RINGS[g.ringsDone].pos, label: `RING ${g.ringsDone + 1}` };
  return { pos: LANDING_TARGET, label: 'RUNWAY' };
}
function collectRing() {
  g.combo += 1; g.bestCombo = Math.max(g.bestCombo, g.combo);
  const points = 700 + g.combo * 250;
  g.score += points; g.ringsDone += 1; g.timeLeft += 5;
  g.flight.fuel = clamp(g.flight.fuel + 4, 0, 100); g.nearMissArmed = true;
  audio.ringChime(g.combo);
  if (g.ringsDone >= RINGS.length) say('ALL 12 RINGS! LAND ON THE LIT RUNWAY', 3.4, '#52e88a');
  else say(`+${points.toLocaleString('en-US')}  RING ${g.ringsDone}/12${g.combo > 1 ? `  COMBO x${g.combo}` : ''}`,
    2.2, '#52e88a');
}
function endRun(state, title, line) {
  g.state = state; g.endTitle = title; g.endLine = line;
  if (state === 'won') { g.score += Math.round(g.timeLeft) * 20 + Math.round(g.flight.hull) * 10; audio.fanfare(); }
  statusEl.textContent = `${title} ${line}`;
}
function stepGame(dt) {
  const f = g.flight;
  let controls;
  if (g.state === 'demo' || g.state === 'menu') {
    const t = currentTarget();
    controls = autopilotControls(t.pos, g.ringsDone >= 12 ? 40 : 54);
    if (g.state === 'menu' && g.ringsDone >= 3) setupScene('chase'), g.state = 'menu';
  } else controls = input.controls();
  const events = stepFlight(f, controls, dt);
  g.propAngle += dt * (14 + f.throttle * 95 + f.speed * 0.35);
  g.lowAltitude = f.pos[1] - groundHeightAt(f) < 38 && f.vy < -5;
  // Ring capture / near miss.
  if ((g.state === 'flying' || g.state === 'demo') && g.ringsDone < RINGS.length) {
    const ring = RINGS[g.ringsDone], d = v3.len(v3.sub(f.pos, ring.pos));
    if (d < ring.radius * 0.94) { if (g.state === 'flying') collectRing(); else { g.ringsDone++; g.nearMissArmed = true; } }
    else if (g.state === 'flying' && g.nearMissArmed && d < ring.radius * 1.55 &&
             v3.dot(v3.sub(f.pos, ring.pos), ring.dir) > 4) {
      g.nearMissArmed = false; g.combo = 0; g.score += 150; audio.nearMiss();
      say('SO CLOSE! +150 — LOOP BACK FOR THE RING', 2.2, '#ffb03f');
    }
    if (d > 160) g.nearMissArmed = true;
  }
  if (g.state !== 'flying') return;
  g.timeLeft -= dt;
  g.dusk = lerp(0.12, 0.96, clamp(1 - g.timeLeft / 230, 0, 1));
  if (f.stalled || g.lowAltitude) {
    g.warnCooldown -= dt;
    if (g.warnCooldown <= 0) { audio.warning(); g.warnCooldown = 0.85; }
  }
  for (const e of events) {
    if (e === 'landed') {
      audio.touchdown();
      if (g.ringsDone >= RINGS.length)
        endRun('won', 'TOUCHDOWN — YOU WIN!', 'All 12 golden rings and a gentle landing before dark. 豆包 approves.');
      else { f.grounded = false; f.pos[1] += 26; f.speed = Math.max(f.speed, 46); f.pitch = 0.16;
        say(`NICE LANDING — BUT ${12 - g.ringsDone} RINGS REMAIN!`, 2.8); }
    } else if (e === 'hard-landing') {
      audio.crash(); g.combo = 0;
      say(f.hull <= 0 ? 'AIRFRAME WRECKED' : 'HARD BOUNCE! HULL DAMAGED', 2.4, '#ff5348');
      if (f.hull <= 0) endRun('lost', 'WRECKED ON THE STRIP', 'Too fast, too steep. Slow to under 120 kt and flare.');
    } else if (e === 'crashed') {
      audio.crash();
      endRun('lost', 'CRASHED', g.ringsDone >= 12
        ? 'So close to home — line up early, slow down, flare gently.'
        : `The valley wins this time. ${g.ringsDone} of 12 rings collected.`);
    }
  }
  if (g.state === 'flying' && g.timeLeft <= 0)
    endRun('lost', 'DARKNESS FALLS', 'Out of daylight. Boost between rings and keep the combo alive.');
  if (g.state === 'flying' && f.fuel <= 0 && f.pos[1] - groundHeightAt(f) < 4)
    endRun('lost', 'OUT OF FUEL', 'The tanks ran dry short of the strip.');
}
function updateCamera(dt) {
  const f = g.flight, { forward, right, up } = flightBasis(f.yaw, f.pitch, f.roll);
  let eye, target, camUpVec, fov = 1.08;
  if (g.cockpit) {
    eye = v3.add(f.pos, v3.add(v3.scale(up, 1.45), v3.scale(forward, 0.2)));
    target = v3.add(eye, v3.add(v3.scale(forward, 120), v3.scale(up, -6)));
    camUpVec = up; fov = 1.12; camEye = eye; camTarget = target; camUp = camUpVec;
  } else {
    eye = v3.add(f.pos, v3.add(v3.scale(forward, -19.5), v3.add(v3.scale(up, 6.2), v3.scale(right, 4.0))));
    target = v3.add(f.pos, v3.add(v3.scale(forward, 46), v3.scale(up, 0.5)));
    camUpVec = v3.norm(v3.add([0, 1, 0], v3.scale(right, -f.roll * 0.35)));
    fov = 1.08 + clamp((f.speed - 60) / 220, 0, 0.16) + (f.boost ? 0.05 : 0);
    if (!camEye) { camEye = eye; camTarget = target; }
    const k = 1 - Math.exp(-dt * 5.2);
    camEye = camEye.map((v, i) => lerp(v, eye[i], k));
    camTarget = camTarget.map((v, i) => lerp(v, target[i], k));
    camUp = camUpVec;
  }
  return { eye: camEye, target: camTarget, up: camUp, fov };
}
function handleActions() {
  if (input.take('mute')) { g.muted = !g.muted; audio.ensure(); audio.setMuted(g.muted); }
  if (input.take('camera') && (g.state === 'flying' || g.state === 'demo')) {
    g.cockpit = !g.cockpit; camEye = null; audio.click();
    say(g.cockpit ? 'COCKPIT VIEW' : 'CHASE VIEW', 1.2);
  }
  if (input.take('pause')) {
    if (g.state === 'flying') g.state = 'paused';
    else if (g.state === 'paused') g.state = 'flying';
  }
  if (input.take('restart') && g.state !== 'menu') startRun();
  if (input.take('confirm')) {
    audio.ensure();
    if (g.state === 'menu' || g.state === 'demo' || g.state === 'won' || g.state === 'lost') startRun();
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - (frame.last || now)) / 1000, 0, 0.05);
  frame.last = now;
  handleActions();
  if (g.state !== 'paused') {
    g.time += dt;
    let remaining = dt;
    while (remaining > 0) { const step = Math.min(remaining, 1 / 60); stepGame(step); remaining -= step; }
  }
  const t = currentTarget(), f = g.flight;
  g.target = t.pos; g.targetLabel = t.label;
  g.targetDist = v3.len(v3.sub(t.pos, f.pos));
  g.targetBearing = wrapAngle(Math.atan2(t.pos[0] - f.pos[0], -(t.pos[2] - f.pos[2])) - f.yaw);
  const cam = updateCamera(Math.max(dt, 1 / 240));
  renderer.render(cam, { plane: f, dusk: g.dusk, nextRing: Math.min(g.ringsDone, RINGS.length),
    time: g.time, cockpit: g.cockpit, propAngle: g.propAngle });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.floor(hudCanvas.clientWidth * dpr), h = Math.floor(hudCanvas.clientHeight * dpr);
  if (hudCanvas.width !== w || hudCanvas.height !== h) { hudCanvas.width = w; hudCanvas.height = h; }
  drawHud(hudCtx, w, h, g);
  audio.updateEngine(f.throttle, f.speed, g.state === 'flying' || g.state === 'demo');
}
if (demoMode) setupScene(sceneName || 'chase');
else { setupScene('chase'); g.state = 'menu'; g.message = ''; }
statusEl.textContent = 'SKYLINE RUNNER: fly through 12 golden rings, then land on the runway.';
requestAnimationFrame(frame);
