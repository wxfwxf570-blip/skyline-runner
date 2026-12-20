// hud.js — 2D instrument overlay: compass strip, speed/altitude tapes, attitude ball,
// throttle quadrant, fuel/hull, ring guide arrow, cockpit panel and game screens.
import { clamp } from './math3d.js';
import { feet, headingDeg, knots } from './flight.js';

const INK = '#f4f8ff', DIM = '#b9cbe0', GOLD = '#ffcf3f', GREEN = '#52e88a', RED = '#ff5348';
function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(8,18,32,0.58)'; ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,240,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
}
function text(ctx, str, x, y, size, color = INK, align = 'center', weight = 800) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, Arial, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
  ctx.fillStyle = color; ctx.fillText(str, x, y);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
}
const COMPASS_POINTS = ['N','03','06','E','12','15','S','21','24','W','30','33'];
function drawCompass(ctx, w, s, heading) {
  const cw = 460 * s, x0 = w / 2 - cw / 2, y = 14 * s;
  panel(ctx, x0, y, cw, 52 * s);
  ctx.save(); ctx.beginPath(); ctx.rect(x0 + 6 * s, y, cw - 12 * s, 52 * s); ctx.clip();
  for (let d = -90; d <= 90; d += 5) {
    let deg = Math.round((heading + d) / 5) * 5;
    const off = (deg - heading) * 3.4 * s, x = w / 2 + off;
    deg = ((deg % 360) + 360) % 360;
    if (deg % 30 === 0) text(ctx, COMPASS_POINTS[deg / 30], x, y + 20 * s, 21 * s, deg === 0 ? GOLD : INK);
    else { ctx.fillStyle = DIM; ctx.fillRect(x - 1, y + 12 * s, 2, (deg % 10 === 0 ? 13 : 8) * s); }
  }
  ctx.restore();
  ctx.fillStyle = GOLD; ctx.beginPath();
  ctx.moveTo(w / 2 - 9 * s, y + 52 * s); ctx.lineTo(w / 2 + 9 * s, y + 52 * s); ctx.lineTo(w / 2, y + 66 * s);
  ctx.closePath(); ctx.fill();
  panel(ctx, w / 2 - 52 * s, y + 68 * s, 104 * s, 40 * s, 9 * s);
  text(ctx, `${String(Math.round(heading)).padStart(3, '0')}°`, w / 2, y + 89 * s, 30 * s, GOLD);
}
function drawTape(ctx, x, y, w, h, s, value, step, label, unit, color) {
  panel(ctx, x, y, w, h);
  const cy = y + h / 2;
  ctx.save(); ctx.beginPath(); ctx.rect(x + 3, y + 42 * s, w - 6, h - 48 * s); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let i = -4; i <= 4; i++) {
    const v = base + i * step, yy = cy - (v - value) / step * 44 * s;
    if (v < 0) continue;
    ctx.fillStyle = DIM; ctx.fillRect(x + w - 20 * s, yy - 1, 14 * s, 2.5);
    text(ctx, String(v), x + w / 2 - 8 * s, yy, 22 * s, DIM);
  }
  ctx.restore();
  text(ctx, label, x + w / 2, y + 19 * s, 17 * s, DIM);
  ctx.beginPath(); ctx.roundRect(x - 6 * s, cy - 27 * s, w + 12 * s, 54 * s, 9 * s);
  ctx.fillStyle = 'rgba(6,14,26,0.88)'; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.stroke();
  text(ctx, String(Math.round(value)), x + w / 2 - 12 * s, cy + 1, 38 * s, INK);
  text(ctx, unit, x + w - 14 * s, cy + 8 * s, 16 * s, color);
}
function drawAttitude(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-roll);
  const horizonY = clamp(pitch * r * 2.1, -r, r);
  ctx.fillStyle = '#3d8fd1'; ctx.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 1.6 + horizonY);
  ctx.fillStyle = '#8a6238'; ctx.fillRect(-r * 1.6, horizonY, r * 3.2, r * 1.6);
  ctx.fillStyle = '#fff'; ctx.fillRect(-r * 1.6, horizonY - 1.5, r * 3.2, 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  for (const d of [-20, -10, 10, 20]) {
    const yy = horizonY + d * r * 0.037, len = (d % 20 === 0 ? 0.42 : 0.26) * r;
    ctx.beginPath(); ctx.moveTo(-len, yy); ctx.lineTo(len, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(200,225,255,0.8)'; ctx.lineWidth = 3; ctx.stroke();
  // Fixed aircraft symbol + bank pointer.
  ctx.strokeStyle = GOLD; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx, cy + r * 0.14); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.62, cy); ctx.stroke();
  ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
  const bx = cx + Math.sin(roll) * r * 0.92, by = cy - Math.cos(roll) * r * 0.92;
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - 8, by - 12); ctx.lineTo(bx + 8, by - 12);
  ctx.closePath(); ctx.fill();
}
function drawBar(ctx, x, y, w, h, frac, color, label, s) {
  text(ctx, label, x, y + h / 2, 16 * s, DIM, 'left');
  const bx = x + 52 * s, bw = w - 52 * s;
  ctx.beginPath(); ctx.roundRect(bx, y, bw, h, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(bx, y, Math.max(h, bw * clamp(frac, 0, 1)), h, h / 2);
  ctx.fillStyle = color; ctx.fill();
}
function drawGauge(ctx, cx, cy, r, value, min, max, label, unit, s, redFrom = null) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#0b1524'; ctx.fill();
  ctx.strokeStyle = '#8fb6d9'; ctx.lineWidth = 3; ctx.stroke();
  const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
  for (let i = 0; i <= 10; i++) {
    const a = a0 + sweep * i / 10, v = min + (max - min) * i / 10;
    const inner = r * (i % 5 === 0 ? 0.74 : 0.82);
    ctx.strokeStyle = redFrom !== null && v >= redFrom ? RED : DIM; ctx.lineWidth = i % 5 === 0 ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92); ctx.stroke();
    if (i % 5 === 0) text(ctx, String(Math.round(v)), cx + Math.cos(a) * r * 0.58,
      cy + Math.sin(a) * r * 0.58, 17 * s, INK);
  }
  const na = a0 + sweep * clamp((value - min) / (max - min), 0, 1);
  ctx.strokeStyle = GOLD; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - Math.cos(na) * r * 0.16, cy - Math.sin(na) * r * 0.16);
  ctx.lineTo(cx + Math.cos(na) * r * 0.84, cy + Math.sin(na) * r * 0.84); ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(cx, cy, r * 0.09, 0, Math.PI * 2); ctx.fill();
  text(ctx, label, cx, cy + r * 0.68, 15 * s, DIM);
  ctx.beginPath(); ctx.roundRect(cx - r * 0.52, cy + r * 0.24, r * 1.04, r * 0.34, 6 * s);
  ctx.fillStyle = 'rgba(6,14,26,0.92)'; ctx.fill();
  text(ctx, `${Math.round(value)} ${unit}`, cx, cy + r * 0.42, 19 * s, GOLD);
}
function drawCockpitPanel(ctx, w, h, s, g) {
  const f = g.flight, top = h - 238 * s;
  // Windshield pillars + glareshield.
  ctx.fillStyle = 'rgba(10,16,26,0.92)';
  ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(0, h * 0.30); ctx.lineTo(64 * s, h * 0.30);
  ctx.lineTo(150 * s, top); ctx.lineTo(150 * s, h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w, h); ctx.lineTo(w, h * 0.30); ctx.lineTo(w - 64 * s, h * 0.30);
  ctx.lineTo(w - 150 * s, top); ctx.lineTo(w - 150 * s, h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.roundRect(120 * s, top, w - 240 * s, 258 * s, 26 * s);
  const grad = ctx.createLinearGradient(0, top, 0, h);
  grad.addColorStop(0, '#22344c'); grad.addColorStop(0.25, '#16263c'); grad.addColorStop(1, '#0a1424');
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = 'rgba(150,190,230,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, 'SKYLINE RUNNER', w / 2, top + 24 * s, 19 * s, GOLD);
  const cy = top + 132 * s, r = 76 * s, spread = 196 * s;
  drawGauge(ctx, w / 2 - spread * 1.55, cy, r, knots(f), 0, 220, 'AIRSPEED', 'kt', s, 185);
  drawAttitude(ctx, w / 2 - spread * 0.52, cy, r * 0.98, f.pitch, f.roll);
  text(ctx, 'ATTITUDE', w / 2 - spread * 0.52, cy + r * 0.72, 15 * s, DIM);
  drawGauge(ctx, w / 2 + spread * 0.52, cy, r, feet(f), 0, 3000, 'ALTITUDE', 'ft', s);
  drawGauge(ctx, w / 2 + spread * 1.55, cy, r, f.vy * 196.85, -1500, 1500, 'VERT SPEED', 'fpm', s);
  // Throttle lever + warning lamps on the panel.
  const tx = w / 2 + spread * 2.28, ty = cy - 74 * s;
  panel(ctx, tx - 30 * s, ty - 12 * s, 60 * s, 168 * s);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(tx - 4 * s, ty, 8 * s, 128 * s);
  const knobY = ty + (1 - f.throttle) * 128 * s;
  ctx.beginPath(); ctx.roundRect(tx - 24 * s, knobY - 11 * s, 48 * s, 22 * s, 8 * s);
  ctx.fillStyle = f.boost ? RED : GOLD; ctx.fill();
  text(ctx, 'THR', tx, ty + 148 * s, 15 * s, DIM);
  const lamps = [['STALL', f.stalled, RED], ['FUEL', f.fuel < 25, GOLD], ['GEAR', true, GREEN]];
  lamps.forEach(([name, on, col], i) => {
    const lx = w / 2 - spread * 2.28, ly = cy - 52 * s + i * 52 * s;
    ctx.beginPath(); ctx.roundRect(lx - 42 * s, ly - 19 * s, 84 * s, 38 * s, 8 * s);
    ctx.fillStyle = on ? col : 'rgba(255,255,255,0.10)'; ctx.fill();
    text(ctx, name, lx, ly + 1, 17 * s, on ? '#101820' : DIM);
  });
}

export function drawHud(ctx, w, h, g) {
  const s = h / 720, f = g.flight;
  ctx.clearRect(0, 0, w, h);
  drawCompass(ctx, w, s, headingDeg(f));
  // Score block (top-left) and mission clock (top-right).
  panel(ctx, 16 * s, 14 * s, 252 * s, 104 * s);
  text(ctx, 'SKYLINE RUNNER', 34 * s, 40 * s, 21 * s, GOLD, 'left');
  text(ctx, `SCORE ${g.score.toLocaleString('en-US')}`, 34 * s, 72 * s, 27 * s, INK, 'left');
  text(ctx, `RINGS ${g.ringsDone}/12${g.combo > 1 ? `   COMBO x${g.combo}` : ''}`, 34 * s, 100 * s, 19 * s,
    g.combo > 1 ? GREEN : DIM, 'left');
  panel(ctx, w - 268 * s, 14 * s, 252 * s, 104 * s);
  const t = Math.max(0, g.timeLeft), mm = Math.floor(t / 60), ss = String(Math.floor(t % 60)).padStart(2, '0');
  text(ctx, `TIME ${mm}:${ss}`, w - 34 * s, 42 * s, 30 * s, t < 30 ? RED : INK, 'right');
  drawBar(ctx, w - 248 * s, 66 * s, 214 * s, 15 * s, f.fuel / 100, f.fuel < 25 ? RED : GOLD, 'FUEL', s);
  drawBar(ctx, w - 248 * s, 90 * s, 214 * s, 15 * s, f.hull / 100, f.hull < 40 ? RED : GREEN, 'HULL', s);
  if (g.cockpit) drawCockpitPanel(ctx, w, h, s, g);
  else {
    drawTape(ctx, 22 * s, h * 0.27, 104 * s, 252 * s, s, knots(f), 20, 'SPEED', 'kt', GREEN);
    drawTape(ctx, w - 126 * s, h * 0.27, 104 * s, 252 * s, s, feet(f), 200, 'ALT', 'ft', GOLD);
    panel(ctx, 18 * s, h - 196 * s, 178 * s, 178 * s, 18 * s);
    drawAttitude(ctx, 107 * s, h - 107 * s, 78 * s, f.pitch, f.roll);
    // Throttle quadrant bottom-right.
    const tx = w - 84 * s, ty = h - 196 * s;
    panel(ctx, tx - 42 * s, ty - 14 * s, 84 * s, 178 * s);
    text(ctx, 'THR', tx, ty + 2 * s, 17 * s, DIM);
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(tx - 5 * s, ty + 20 * s, 10 * s, 96 * s);
    ctx.fillStyle = f.boost ? RED : GOLD;
    ctx.fillRect(tx - 5 * s, ty + 20 * s + (1 - f.throttle) * 96 * s, 10 * s, f.throttle * 96 * s);
    ctx.beginPath(); ctx.roundRect(tx - 27 * s, ty + 9 * s + (1 - f.throttle) * 96 * s, 54 * s, 22 * s, 8 * s);
    ctx.fillStyle = '#e8f2ff'; ctx.fill();
    text(ctx, `${Math.round(f.throttle * 100)}%`, tx, ty + 142 * s, 21 * s, f.boost ? RED : INK);
  }
  // Guide arrow to the next ring / runway + distance.
  if (g.target && (g.state === 'flying' || g.state === 'demo')) {
    const cx = w / 2, cy = h * 0.335;
    const arrowScale = 0.45 + Math.min(0.55, Math.abs(g.targetBearing) * 0.9);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(g.targetBearing); ctx.scale(arrowScale, arrowScale);
    ctx.fillStyle = GOLD; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -46 * s); ctx.lineTo(17 * s, -8 * s); ctx.lineTo(6 * s, -8 * s);
    ctx.lineTo(6 * s, 20 * s); ctx.lineTo(-6 * s, 20 * s); ctx.lineTo(-6 * s, -8 * s);
    ctx.lineTo(-17 * s, -8 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    panel(ctx, cx - 118 * s, cy + 30 * s, 236 * s, 42 * s, 10 * s);
    text(ctx, `${g.targetLabel}  ${Math.round(g.targetDist)} m`, cx, cy + 52 * s, 22 * s, GOLD);
  }
  // Flight-path marker.
  ctx.strokeStyle = GREEN; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(w / 2, h / 2, 15 * s, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(w / 2 - 34 * s, h / 2); ctx.lineTo(w / 2 - 16 * s, h / 2);
  ctx.moveTo(w / 2 + 16 * s, h / 2); ctx.lineTo(w / 2 + 34 * s, h / 2);
  ctx.moveTo(w / 2, h / 2 - 30 * s); ctx.lineTo(w / 2, h / 2 - 16 * s); ctx.stroke();
  // Warnings + transient message.
  const warnings = [];
  if (f.stalled) warnings.push('STALL — NOSE DOWN, ADD POWER');
  if (f.fuel < 18 && f.fuel > 0) warnings.push('LOW FUEL');
  if (f.fuel <= 0) warnings.push('ENGINE OUT — GLIDE TO THE STRIP');
  if (g.lowAltitude) warnings.push('PULL UP — TERRAIN');
  warnings.forEach((msg, i) => {
    if (Math.floor(g.time * 2.4) % 2 === 0 || i > 0) {
      panel(ctx, w / 2 - 250 * s, 150 * s + i * 48 * s, 500 * s, 42 * s, 10 * s);
      text(ctx, msg, w / 2, 172 * s + i * 48 * s, 24 * s, RED);
    }
  });
  if (g.message && g.time < g.messageUntil) {
    const age = g.time - (g.messageAt || 0);
    const scale = 1 + Math.max(0, 0.28 - age) * 0.9; // brief pop-in, never grows with duration
    text(ctx, g.message, w / 2, h * 0.245, 44 * s * scale, g.messageColor || GOLD);
  }
  if (g.muted) text(ctx, 'MUTED (M)', w - 34 * s, 140 * s, 17 * s, DIM, 'right');
  drawScreens(ctx, w, h, s, g);
}

function drawScreens(ctx, w, h, s, g) {
  if (g.state === 'flying' || g.state === 'demo') {
    if (g.state === 'demo') text(ctx, '← → bank · ↑ ↓ pitch · W/S throttle · SHIFT boost · C cockpit · ENTER to fly', w / 2, h - 26 * s, 19 * s, DIM);
    return;
  }
  ctx.fillStyle = 'rgba(4,10,20,0.44)'; ctx.fillRect(0, 0, w, h);
  const bw = Math.min(760 * s, w - 60 * s), bh = 430 * s, bx = (w - bw) / 2, by = (h - bh) / 2;
  panel(ctx, bx, by, bw, bh, 22 * s);
  const cx = w / 2;
  if (g.state === 'menu') {
    text(ctx, 'SKYLINE RUNNER', cx, by + 74 * s, 62 * s, GOLD);
    text(ctx, 'Golden Ring Flight — 12 rings over the river valley, then land before dark', cx, by + 126 * s, 21 * s, INK);
    const lines = [
      '← → / A D  bank        ↑ ↓  climb / dive        drag mouse to steer',
      'W / S  throttle        SHIFT  boost        C  cockpit view',
      'P  pause        M  mute        R  restart',
      'Thread each golden ring in order. Watch fuel, hull and the clock —',
      'then line up on the lit runway, slow down, and touch down gently.',
    ];
    lines.forEach((l, i) => text(ctx, l, cx, by + 182 * s + i * 36 * s, 21 * s, DIM));
    if (Math.floor(g.time * 1.6) % 2 === 0)
      text(ctx, 'PRESS ENTER OR CLICK TO FLY', cx, by + 388 * s, 28 * s, GREEN);
  } else if (g.state === 'paused') {
    text(ctx, 'PAUSED', cx, by + 150 * s, 56 * s, GOLD);
    text(ctx, 'P to resume · R to restart · C camera · M mute', cx, by + 220 * s, 23 * s, INK);
    text(ctx, `Score ${g.score.toLocaleString('en-US')} · Rings ${g.ringsDone}/12`, cx, by + 272 * s, 23 * s, DIM);
  } else {
    const won = g.state === 'won';
    text(ctx, won ? 'TOUCHDOWN — YOU WIN!' : g.endTitle, cx, by + 92 * s, 50 * s, won ? GREEN : RED);
    text(ctx, g.endLine, cx, by + 150 * s, 23 * s, INK);
    const rows = [
      ['FINAL SCORE', g.score.toLocaleString('en-US')],
      ['RINGS', `${g.ringsDone} / 12`],
      ['BEST COMBO', `x${Math.max(1, g.bestCombo)}`],
      ['TIME LEFT', `${Math.max(0, Math.floor(g.timeLeft))} s`],
      ['HULL / FUEL', `${Math.round(g.flight.hull)}% / ${Math.round(g.flight.fuel)}%`],
    ];
    rows.forEach(([k, v], i) => {
      text(ctx, k, cx - 40 * s, by + 212 * s + i * 38 * s, 22 * s, DIM, 'right');
      text(ctx, v, cx + 40 * s, by + 212 * s + i * 38 * s, 24 * s, INK, 'left');
    });
    if (Math.floor(g.time * 1.6) % 2 === 0)
      text(ctx, 'PRESS R OR ENTER TO FLY AGAIN', cx, by + 402 * s, 26 * s, GOLD);
  }
}
