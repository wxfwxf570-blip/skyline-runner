// math3d.js — small vector / matrix kit for SKYLINE RUNNER (column-major, WebGL style).
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const DEG = Math.PI / 180;
export function wrapAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
export function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
// Deterministic hash so the valley is identical on every load (no Math.random in worldgen).
export function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
export function mat4Identity() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
export function mat4Multiply(a, b) { // returns a * b
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export function mat4Perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
  return [f / aspect,0,0,0, 0,f,0,0, 0,0,(far + near) * nf,-1, 0,0,2 * far * near * nf,0];
}
export function mat4LookAt(eye, target, up) {
  const z = v3.norm(v3.sub(eye, target));            // camera looks down -z
  const x = v3.norm(v3.cross(up, z));
  const y = v3.cross(z, x);
  return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
    -v3.dot(x, eye), -v3.dot(y, eye), -v3.dot(z, eye), 1];
}
export function mat4Translate(x, y, z) { const m = mat4Identity(); m[12] = x; m[13] = y; m[14] = z; return m; }
export function mat4Scale(x, y, z) { return [x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1]; }
export function mat4RotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; }
export function mat4RotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; }
export function mat4RotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; }
// Model matrix from position + yaw/pitch/roll (heading convention: yaw 0 = north = -z).
export function mat4FromFlight(pos, yaw, pitch, roll, scale = 1) {
  let m = mat4Translate(pos[0], pos[1], pos[2]);
  m = mat4Multiply(m, mat4RotY(-yaw));
  m = mat4Multiply(m, mat4RotX(pitch));
  m = mat4Multiply(m, mat4RotZ(-roll)); // model nose is -z, right wing +x: positive roll banks right
  if (scale !== 1) m = mat4Multiply(m, mat4Scale(scale, scale, scale));
  return m;
}
export function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}
export function transformDir(m, p) {
  return v3.norm([
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
  ]);
}
// Aircraft basis from yaw/pitch/roll. forward/right/up in world space.
export function flightBasis(yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const forward = [sy * cp, sp, -cy * cp];
  const flatRight = [cy, 0, sy];
  const flatUp = v3.cross(flatRight, forward);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right = v3.add(v3.scale(flatRight, cr), v3.scale(flatUp, -sr));
  const up = v3.add(v3.scale(flatUp, cr), v3.scale(flatRight, sr));
  return { forward, right: v3.norm(right), up: v3.norm(up) };
}
