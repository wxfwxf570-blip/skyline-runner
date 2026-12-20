// renderer.js — raw WebGL1 renderer: lit heightfield valley, river, village, clouds,
// golden rings, runway with edge lights and a built-up little aircraft. No libraries.
import { clamp, hash2, lerp, mat4FromFlight, mat4Identity, mat4LookAt, mat4Multiply,
  mat4Perspective, mat4RotY, mat4Scale, mat4Translate, transformDir, transformPoint, v3 } from './math3d.js';
import { RINGS, RUNWAY, WORLD_SIZE, isOnRunway, riverX, scatterClouds, scatterHouses,
  scatterTrees, terrainColor, terrainHeight } from './world.js';

const VERT = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec4 aCol; attribute float aEmi;
uniform mat4 uMVP; uniform mat4 uModel;
varying vec3 vNor; varying vec4 vCol; varying float vEmi; varying float vDist; varying vec3 vWorld;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNor = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNor);
  vCol = aCol; vEmi = aEmi;
  vec4 clip = uMVP * vec4(aPos, 1.0);
  vDist = clip.w;
  gl_Position = clip;
}`;
const FRAG = `
precision mediump float;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uAmbient; uniform vec3 uFogCol;
uniform float uFogDensity; uniform vec3 uCamPos;
varying vec3 vNor; varying vec4 vCol; varying float vEmi; varying float vDist; varying vec3 vWorld;
void main() {
  vec3 n = normalize(vNor);
  float diff = max(dot(n, uSunDir), 0.0);
  vec3 lit = vCol.rgb * (uAmbient + uSunCol * diff);
  vec3 viewDir = normalize(uCamPos - vWorld);
  float spec = pow(max(dot(reflect(-uSunDir, n), viewDir), 0.0), 42.0) * vEmi * 0.55;
  lit += spec * uSunCol + vCol.rgb * vEmi * 0.85;
  float fog = 1.0 - exp(-uFogDensity * uFogDensity * vDist * vDist);
  gl_FragColor = vec4(mix(lit, uFogCol, clamp(fog, 0.0, 1.0)), vCol.a);
}`;
const SKY_VERT = `attribute vec2 aXY; varying vec2 vXY;
void main() { vXY = aXY; gl_Position = vec4(aXY, 0.9999, 1.0); }`;
const SKY_FRAG = `
precision mediump float;
uniform vec3 uRight; uniform vec3 uUp; uniform vec3 uFwd; uniform vec3 uSunDir;
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunCol; uniform float uTan; uniform float uAspect;
varying vec2 vXY;
void main() {
  vec3 dir = normalize(uFwd + uRight * vXY.x * uTan * uAspect + uUp * vXY.y * uTan);
  float t = clamp(dir.y * 1.6 + 0.12, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(t, 0.72));
  float sunAmt = max(dot(dir, uSunDir), 0.0);
  col += uSunCol * (pow(sunAmt, 220.0) * 1.5 + pow(sunAmt, 9.0) * 0.32);
  gl_FragColor = vec4(col, 1.0);
}`;

// Accumulates triangles with vertex colour + emissive flag, under a current transform.
export class MeshBuilder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.emi = []; this.m = mat4Identity(); }
  setTransform(m) { this.m = m; }
  tri(a, b, c, color, emi = 0, alpha = 1) {
    const pa = transformPoint(this.m, a), pb = transformPoint(this.m, b), pc = transformPoint(this.m, c);
    const n = v3.norm(v3.cross(v3.sub(pb, pa), v3.sub(pc, pa)));
    for (const p of [pa, pb, pc]) {
      this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]);
      this.col.push(color[0], color[1], color[2], alpha); this.emi.push(emi);
    }
  }
  quad(a, b, c, d, color, emi = 0, alpha = 1) { this.tri(a, b, c, color, emi, alpha); this.tri(a, c, d, color, emi, alpha); }
  box(cx, cy, cz, sx, sy, sz, color, emi = 0) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.quad([x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1], color, emi);           // top
    this.quad([x0,y0,z1],[x1,y0,z1],[x1,y0,z0],[x0,y0,z0], color, emi);           // bottom
    this.quad([x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0], color, emi);           // -z
    this.quad([x1,y0,z1],[x0,y0,z1],[x0,y1,z1],[x1,y1,z1], color, emi);           // +z
    this.quad([x0,y0,z1],[x0,y0,z0],[x0,y1,z0],[x0,y1,z1], color, emi);           // -x
    this.quad([x1,y0,z0],[x1,y0,z1],[x1,y1,z1],[x1,y1,z0], color, emi);           // +x
  }
  cone(cx, cy, cz, r, h, color, seg = 8, emi = 0) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      this.tri([cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r],
               [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r],
               [cx, cy + h, cz], color, emi);
    }
  }
  cylinderY(cx, cy, cz, r, h, color, seg = 8, emi = 0, alpha = 1) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const p = (a, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
      this.quad(p(a0, cy), p(a1, cy), p(a1, cy + h), p(a0, cy + h), color, emi, alpha);
    }
  }
  // Tapered tube along z (fuselage): radius r0 at z0, r1 at z1, optional caps.
  tubeZ(z0, z1, r0, r1, color, seg = 12, cy = 0, emi = 0) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const p = (a, z, r) => [Math.cos(a) * r, cy + Math.sin(a) * r, z];
      this.quad(p(a0, z0, r0), p(a1, z0, r0), p(a1, z1, r1), p(a0, z1, r1), color, emi);
    }
  }
  sphere(cx, cy, cz, r, color, seg = 10, squashY = 1, emi = 0, alpha = 1) {
    for (let i = 0; i < seg; i++) for (let j = 0; j < seg / 2; j++) {
      const t0 = j / (seg / 2) * Math.PI, t1 = (j + 1) / (seg / 2) * Math.PI;
      const p0 = i / seg * Math.PI * 2, p1 = (i + 1) / seg * Math.PI * 2;
      const pt = (t, p) => [cx + r * Math.sin(t) * Math.cos(p), cy + r * Math.cos(t) * squashY, cz + r * Math.sin(t) * Math.sin(p)];
      this.quad(pt(t0, p0), pt(t0, p1), pt(t1, p1), pt(t1, p0), color, emi, alpha);
    }
  }
  // Torus in the XY plane (hole facing z) — a golden ring.
  torus(R, r, color, seg = 36, tube = 10, emi = 0.55) {
    for (let i = 0; i < seg; i++) for (let j = 0; j < tube; j++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const b0 = j / tube * Math.PI * 2, b1 = (j + 1) / tube * Math.PI * 2;
      const pt = (a, b) => [(R + r * Math.cos(b)) * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a), r * Math.sin(b)];
      this.quad(pt(a0, b0), pt(a1, b0), pt(a1, b1), pt(a0, b1), color, emi);
    }
  }
  upload(gl) {
    const make = (arr) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return b; };
    return { pos: make(this.pos), nor: make(this.nor), col: make(this.col), emi: make(this.emi),
             count: this.pos.length / 3 };
  }
}

function buildTerrainMesh(gl) {
  const b = new MeshBuilder();
  const N = 150, half = WORLD_SIZE / 2, step = WORLD_SIZE / N;
  const heightAt = (i, j) => terrainHeight(-half + i * step, -half + j * step);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x0 = -half + i * step, z0 = -half + j * step, x1 = x0 + step, z1 = z0 + step;
    const corners = [[x0, heightAt(i, j), z0], [x1, heightAt(i + 1, j), z0],
                     [x1, heightAt(i + 1, j + 1), z1], [x0, heightAt(i, j + 1), z1]];
    // Per-vertex colour (smooth) with a slope estimate for rock faces.
    const cols = corners.map(([x, h, z]) => {
      const slope = clamp(Math.abs(terrainHeight(x + 24, z) - h) / 24 + Math.abs(terrainHeight(x, z + 24) - h) / 24, 0, 1.4);
      return terrainColor(x, z, h, slope);
    });
    const idx = [0, 2, 1, 0, 3, 2]; // winding so normals point up
    for (const k of idx) {
      const [x, h, z] = corners[k];
      const e = 26;
      const n = v3.norm([terrainHeight(x - e, z) - terrainHeight(x + e, z), 2 * e,
                         terrainHeight(x, z - e) - terrainHeight(x, z + e)]);
      b.pos.push(x, h, z); b.nor.push(n[0], n[1], n[2]);
      b.col.push(cols[k][0], cols[k][1], cols[k][2], 1); b.emi.push(0);
    }
  }
  return b.upload(gl);
}

function buildRiverMesh(gl) {
  const b = new MeshBuilder();
  const water = [0.16, 0.52, 0.78];
  let prev = null;
  for (let z = -3200; z <= 3200; z += 90) {
    const cx = riverX(z), w = 25 + Math.sin(z * 0.004) * 6;
    const left = [cx - w, 5.2, z], right = [cx + w, 5.2, z];
    if (prev) b.quad(prev[0], prev[1], right, left, water, 0.22);
    prev = [left, right];
  }
  b.sphere(riverX(-1750), 3.5, -1750, 210, water, 18, 0.03, 0.22); // headwater lake
  return b.upload(gl);
}

function buildPropsMesh(gl) {
  const b = new MeshBuilder();
  // Pines: trunk + two stacked cones, tinted per tree.
  for (const t of scatterTrees()) {
    b.setTransform(mat4Translate(t.x, t.h - 1, t.z));
    const green = [0.10 + t.tint * 0.08, 0.34 + t.tint * 0.16, 0.14];
    b.cylinderY(0, 0, 0, 0.7 * t.s, 5 * t.s, [0.36, 0.24, 0.14], 6);
    b.cone(0, 3.5 * t.s, 0, 5.2 * t.s, 13 * t.s, green, 8);
    b.cone(0, 10 * t.s, 0, 3.6 * t.s, 10 * t.s, [green[0] * 1.15, green[1] * 1.15, green[2]], 8);
  }
  // Village + airfield houses: cream walls, terracotta roofs, lit windows.
  const roofs = [[0.72, 0.30, 0.18], [0.55, 0.24, 0.16], [0.38, 0.30, 0.34]];
  for (const h of scatterHouses()) {
    b.setTransform(mat4Multiply(mat4Translate(h.x, h.h, h.z), mat4RotY(h.rot)));
    const wall = h.hangar ? [0.55, 0.60, 0.64] : [0.93, 0.87, 0.74];
    b.box(0, h.tall / 2, 0, h.w, h.tall, h.d, wall);
    const roof = roofs[h.seed % roofs.length], ry = h.tall, rh = h.w * 0.34;
    b.quad([-h.w/2-1, ry, -h.d/2-1], [0, ry + rh, -h.d/2-1], [0, ry + rh, h.d/2+1], [-h.w/2-1, ry, h.d/2+1], roof);
    b.quad([0, ry + rh, -h.d/2-1], [h.w/2+1, ry, -h.d/2-1], [h.w/2+1, ry, h.d/2+1], [0, ry + rh, h.d/2+1], roof);
    b.tri([-h.w/2-1, ry, -h.d/2-1], [h.w/2+1, ry, -h.d/2-1], [0, ry + rh, -h.d/2-1], wall);
    b.tri([h.w/2+1, ry, h.d/2+1], [-h.w/2-1, ry, h.d/2+1], [0, ry + rh, h.d/2+1], wall);
    if (h.tower) { // glass cab + beacon on the control tower
      b.box(0, h.tall + 3, 0, h.w + 3, 6, h.d + 3, [0.16, 0.34, 0.48], 0.35);
      b.sphere(0, h.tall + 8.5, 0, 1.4, [1, 0.25, 0.15], 8, 1, 1.4);
    } else if (h.hangar) {
      b.box(0, h.tall * 0.42, -h.d / 2 - 0.3, h.w * 0.72, h.tall * 0.8, 0.6, [0.22, 0.26, 0.30]);
    } else {
      for (let wnd = 0; wnd < 3; wnd++)
        b.box(-h.w / 3 + wnd * h.w / 3, h.tall * 0.55, -h.d / 2 - 0.25, 2.2, 2.8, 0.5, [1, 0.82, 0.42], 0.9);
    }
  }
  // Windmill on the village bench.
  b.setTransform(mat4Translate(-150, terrainHeight(-150, 90), 90));
  b.cylinderY(0, 0, 0, 3.2, 30, [0.9, 0.86, 0.78], 10);
  b.cone(0, 30, 0, 5, 7, [0.6, 0.26, 0.16], 10);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.6;
    b.box(Math.cos(a) * 10, 27 + Math.sin(a) * 10, -4.2, Math.abs(Math.cos(a)) * 17 + 2.4,
          Math.abs(Math.sin(a)) * 17 + 2.4, 0.5, [0.95, 0.93, 0.86]);
  }
  b.setTransform(mat4Identity());
  return b.upload(gl);
}

function buildRunwayMesh(gl) {
  const b = new MeshBuilder();
  const { x, zNear, zFar, width, elev } = RUNWAY, y = elev + 0.35, len = zFar - zNear, zc = (zNear + zFar) / 2;
  b.box(x, y - 0.3, zc, width + 26, 0.6, len + 40, [0.42, 0.44, 0.42]);           // apron
  b.box(x, y, zc, width, 0.5, len, [0.16, 0.17, 0.19]);                          // asphalt
  for (let z = zNear + 30; z < zFar - 20; z += 64)                               // centreline dashes
    b.box(x, y + 0.32, z, 1.6, 0.14, 30, [0.96, 0.96, 0.92], 0.25);
  for (const zz of [zNear + 16, zFar - 16]) for (let i = -2; i <= 2; i++)        // threshold piano keys
    b.box(x + i * 6.4, y + 0.32, zz, 3.4, 0.14, 24, [0.96, 0.96, 0.92], 0.25);
  for (let z = zNear; z <= zFar; z += 60) for (const side of [-1, 1])            // edge lights
    b.sphere(x + side * (width / 2 + 3), y + 1.1, z, 1.15, [1, 0.78, 0.30], 8, 1, 1.6);
  for (let i = 0; i < 5; i++)                                                    // approach light bar (south end)
    b.sphere(x - 16 + i * 8, y + 1.4, zNear - 26, 1.3, [0.4, 1, 0.55], 8, 1, 1.8);
  // Parked spare aircraft + fuel drums by the hangar.
  b.setTransform(mat4Multiply(mat4Translate(318, elev + 2.2, 1420), mat4RotY(0.5)));
  buildAircraftInto(b, false);
  b.setTransform(mat4Identity());
  for (let i = 0; i < 5; i++)
    b.cylinderY(196 + (i % 3) * 4.4, elev, 1360 + Math.floor(i / 3) * 4.4, 1.7, 4.6,
      i % 2 ? [0.75, 0.22, 0.16] : [0.16, 0.36, 0.62], 10);
  return b.upload(gl);
}

function buildCloudMesh(gl) {
  const b = new MeshBuilder();
  for (const c of scatterClouds()) {
    const puffs = 5;
    for (let i = 0; i < puffs; i++) {
      const ox = (hash2(c.seed, i) - 0.5) * c.s * 1.7, oz = (hash2(c.seed, i + 9) - 0.5) * c.s * 0.8;
      const oy = (hash2(c.seed, i + 20) - 0.5) * c.s * 0.22;
      const r = c.s * (0.34 + hash2(c.seed, i + 30) * 0.3);
      b.sphere(c.x + ox, c.y + oy, c.z + oz, r, [1, 0.99, 0.97], 10, 0.42, 0.16);
    }
  }
  return b.upload(gl);
}

// The little red-and-cream monoplane. Local axes: nose -z, right wing +x, up +y.
export function buildAircraftInto(b, withPilot = true) {
  const red = [0.80, 0.14, 0.12], cream = [0.97, 0.92, 0.80], gold = [0.95, 0.72, 0.16];
  const dark = [0.13, 0.14, 0.17], glass = [0.35, 0.62, 0.78];
  b.tubeZ(-4.6, -1.2, 0.28, 1.02, red, 14, 0);                    // nose to cabin
  b.tubeZ(-1.2, 2.6, 1.02, 0.78, cream, 14, 0);                   // cabin
  b.tubeZ(2.6, 6.4, 0.78, 0.20, red, 12, 0.12);                   // tail cone
  b.tubeZ(-0.9, 0.1, 1.05, 1.05, gold, 14, 0);                    // gold cheatline band
  b.box(0, 0.62, -0.4, 12.6, 0.30, 2.5, red);                     // main wing (high wing)
  b.box(-5.4, 0.66, -0.4, 1.8, 0.34, 2.5, cream);                 // wing tips
  b.box(5.4, 0.66, -0.4, 1.8, 0.34, 2.5, cream);
  b.box(0, 0.55, 5.9, 4.6, 0.24, 1.5, red);                       // tailplane
  b.box(0, 1.55, 5.95, 0.26, 2.3, 1.7, red);                      // fin
  b.box(0, 2.35, 5.95, 0.30, 0.8, 1.7, gold);                     // fin cap
  for (const s of [-1, 1]) {                                      // wing struts + gear legs
    b.box(s * 2.5, -0.15, -0.7, 0.22, 2.0, 0.22, dark);
    b.box(s * 1.35, -1.55, -1.1, 0.26, 1.9, 0.26, dark);
    b.sphere(s * 1.45, -2.45, -1.1, 0.72, dark, 10, 1);           // main wheels
    b.sphere(s * 6.15, 0.62, -0.4, 0.30, s < 0 ? [1, 0.15, 0.1] : [0.2, 1, 0.35], 8, 1, 1.5); // nav lights
  }
  b.sphere(0, -0.5, 6.2, 0.4, dark, 8, 1);                        // tail wheel
  if (withPilot) {
    b.sphere(0, 1.12, 0.55, 1.02, glass, 14, 0.82, 0.30);         // canopy bubble
    b.sphere(0, 1.05, 0.75, 0.62, [0.98, 0.80, 0.30], 12, 1);     // 豆包 pilot: chubby yellow head
    b.sphere(-0.22, 1.22, 0.22, 0.10, dark, 8, 1);               // pilot eyes under the canopy
    b.sphere(0.22, 1.22, 0.22, 0.10, dark, 8, 1);
  }
  b.sphere(0, 0, -4.85, 0.42, gold, 10, 1, 0.4);                  // spinner
  return b;
}
function buildAircraftMesh(gl, withPilot) {
  const b = new MeshBuilder();
  buildAircraftInto(b, withPilot);
  if (withPilot) { // gold chain around the pilot's neck, tilted like a necklace
    const chain = new MeshBuilder();
    chain.setTransform(mat4Multiply(mat4Translate(0, 0.62, 0.55),
      mat4Multiply(mat4Scale(1, 1, 1), mat4Identity())));
    chain.torus(0.55, 0.14, [0.98, 0.76, 0.14], 20, 8, 0.9);
    // merge chain (rotated flat) into main builder
    for (let i = 0; i < chain.pos.length; i += 3) {
      const p = [chain.pos[i], chain.pos[i + 1], chain.pos[i + 2]];
      const q = [p[0], p[2] * 0.9 + 0.62, p[1] * 0.9 + 0.55];
      b.pos.push(q[0], q[1], q[2]);
      b.nor.push(chain.nor[i], chain.nor[i + 2], chain.nor[i + 1]);
      b.col.push(chain.col[i / 3 * 4], chain.col[i / 3 * 4 + 1], chain.col[i / 3 * 4 + 2], 1);
      b.emi.push(chain.emi[i / 3]);
    }
  }
  return b.upload(gl);
}
function buildPropMesh(gl) {
  const b = new MeshBuilder();
  b.box(0, 0, 0, 0.34, 5.6, 0.12, [0.16, 0.12, 0.10]);
  b.box(0, 2.55, 0, 0.38, 0.7, 0.14, [0.95, 0.78, 0.18], 0.3);
  b.box(0, -2.55, 0, 0.38, 0.7, 0.14, [0.95, 0.78, 0.18], 0.3);
  b.sphere(0, 0, 0, 2.85, [0.85, 0.88, 0.9], 18, 1, 0, 0.13);     // translucent prop disc
  return b.upload(gl);
}
function buildRingMesh(gl) {
  const b = new MeshBuilder();
  b.torus(1, 0.045, [1, 0.76, 0.14], 40, 10, 0.75);
  for (let i = 0; i < 8; i++) {                                    // jewel studs around the ring
    const a = i / 8 * Math.PI * 2;
    b.sphere(Math.cos(a), Math.sin(a), 0, 0.085, [1, 0.92, 0.45], 8, 1, 1.3);
  }
  return b.upload(gl);
}
function buildBeaconMesh(gl) { // vertical light pillar under the next ring
  const b = new MeshBuilder();
  b.cylinderY(0, -1, 0, 0.07, 1, [1, 0.85, 0.3], 10, 1.2, 0.32);
  return b.upload(gl);
}
function buildShadowMesh(gl) {
  const b = new MeshBuilder();
  b.sphere(0, 0, 0, 1, [0.05, 0.08, 0.05], 16, 0.04, 0, 0.42);
  return b.upload(gl);
}

const DAY = { top: [0.16, 0.42, 0.85], horizon: [0.72, 0.85, 0.96], sun: [1, 0.96, 0.86],
  ambient: [0.42, 0.46, 0.52], fog: 0.00016, sunDir: v3.norm([-0.45, 0.78, -0.35]) };
const DUSK = { top: [0.20, 0.24, 0.55], horizon: [0.99, 0.58, 0.30], sun: [1, 0.62, 0.34],
  ambient: [0.34, 0.32, 0.42], fog: 0.00022, sunDir: v3.norm([-0.82, 0.20, -0.30]) };
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl; this.canvas = canvas;
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src);
      gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(s)); return s; };
    const program = (vs, fs) => { const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p); return p; };
    this.prog = program(VERT, FRAG);
    this.skyProg = program(SKY_VERT, SKY_FRAG);
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    this.skyQuad = quad;
    this.terrain = buildTerrainMesh(gl);
    this.river = buildRiverMesh(gl);
    this.props = buildPropsMesh(gl);
    this.runway = buildRunwayMesh(gl);
    this.clouds = buildCloudMesh(gl);
    this.plane = buildAircraftMesh(gl, true);
    this.planeCockpit = buildAircraftMesh(gl, false);
    this.prop = buildPropMesh(gl);
    this.ring = buildRingMesh(gl);
    this.beacon = buildBeaconMesh(gl);
    this.shadow = buildShadowMesh(gl);
    this.loc = {};
    for (const n of ['aPos','aNor','aCol','aEmi']) this.loc[n] = gl.getAttribLocation(this.prog, n);
    this.uni = {};
    for (const n of ['uMVP','uModel','uSunDir','uSunCol','uAmbient','uFogCol','uFogDensity','uCamPos'])
      this.uni[n] = gl.getUniformLocation(this.prog, n);
    this.skyUni = {};
    for (const n of ['uRight','uUp','uFwd','uSunDir','uTop','uHorizon','uSunCol','uTan','uAspect'])
      this.skyUni[n] = gl.getUniformLocation(this.skyProg, n);
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(this.canvas.clientWidth * dpr), h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    return { w: this.canvas.width, h: this.canvas.height };
  }
  drawMesh(mesh, mvp, model) {
    const gl = this.gl;
    const bind = (loc, buf, size) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); };
    bind(this.loc.aPos, mesh.pos, 3); bind(this.loc.aNor, mesh.nor, 3);
    bind(this.loc.aCol, mesh.col, 4); bind(this.loc.aEmi, mesh.emi, 1);
    gl.uniformMatrix4fv(this.uni.uMVP, false, mvp);
    gl.uniformMatrix4fv(this.uni.uModel, false, model);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }
  // cam: {eye, target, up, fov}  scene: {plane, dusk, nextRing, time, cockpit, ringsDone}
  render(cam, scene) {
    const gl = this.gl, { w, h } = this.resize();
    gl.viewport(0, 0, w, h);
    const dusk = clamp(scene.dusk, 0, 1);
    const pal = { top: mix3(DAY.top, DUSK.top, dusk), horizon: mix3(DAY.horizon, DUSK.horizon, dusk),
      sun: mix3(DAY.sun, DUSK.sun, dusk), ambient: mix3(DAY.ambient, DUSK.ambient, dusk),
      fog: lerp(DAY.fog, DUSK.fog, dusk), sunDir: v3.norm(mix3(DAY.sunDir, DUSK.sunDir, dusk)) };
    // Sky first (depth off), then the lit world.
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.useProgram(this.skyProg);
    const fwd = v3.norm(v3.sub(cam.target, cam.eye));
    const right = v3.norm(v3.cross(fwd, cam.up)), up = v3.cross(right, fwd);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuad);
    const aXY = gl.getAttribLocation(this.skyProg, 'aXY');
    gl.enableVertexAttribArray(aXY); gl.vertexAttribPointer(aXY, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(this.skyUni.uRight, right); gl.uniform3fv(this.skyUni.uUp, up);
    gl.uniform3fv(this.skyUni.uFwd, fwd); gl.uniform3fv(this.skyUni.uSunDir, pal.sunDir);
    gl.uniform3fv(this.skyUni.uTop, pal.top); gl.uniform3fv(this.skyUni.uHorizon, pal.horizon);
    gl.uniform3fv(this.skyUni.uSunCol, pal.sun);
    gl.uniform1f(this.skyUni.uTan, Math.tan(cam.fov / 2)); gl.uniform1f(this.skyUni.uAspect, w / h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(aXY);

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.prog);
    gl.uniform3fv(this.uni.uSunDir, pal.sunDir); gl.uniform3fv(this.uni.uSunCol, pal.sun);
    gl.uniform3fv(this.uni.uAmbient, pal.ambient); gl.uniform3fv(this.uni.uFogCol, pal.horizon);
    gl.uniform1f(this.uni.uFogDensity, pal.fog); gl.uniform3fv(this.uni.uCamPos, cam.eye);
    const proj = mat4Perspective(cam.fov, w / h, 0.5, 9000);
    const view = mat4LookAt(cam.eye, cam.target, cam.up);
    const vp = mat4Multiply(proj, view);
    const draw = (mesh, model) => this.drawMesh(mesh, mat4Multiply(vp, model), model);
    const I = mat4Identity();
    draw(this.terrain, I); draw(this.river, I); draw(this.runway, I); draw(this.props, I);
    // Rings: next one bright + pulsing with a beacon pillar, done ones dim green, rest gold.
    RINGS.forEach((ring, i) => {
      const zAxis = ring.dir, xAxis = v3.norm(v3.cross([0, 1, 0], zAxis)), yAxis = v3.cross(zAxis, xAxis);
      const isNext = i === scene.nextRing, done = i < scene.nextRing;
      const pulse = isNext ? 1 + Math.sin(scene.time * 4.2) * 0.045 : 1;
      const s = ring.radius * pulse;
      const model = [xAxis[0]*s, xAxis[1]*s, xAxis[2]*s, 0, yAxis[0]*s, yAxis[1]*s, yAxis[2]*s, 0,
                     zAxis[0]*s, zAxis[1]*s, zAxis[2]*s, 0, ring.pos[0], ring.pos[1], ring.pos[2], 1];
      gl.uniform3fv(this.uni.uSunCol, done ? [0.35, 0.9, 0.45] : isNext ? [1.25, 1.05, 0.55] : pal.sun);
      draw(this.ring, model);
      if (isNext) {
        const groundY = terrainHeight(ring.pos[0], ring.pos[2]);
        const bm = mat4Multiply(mat4Translate(ring.pos[0], ring.pos[1], ring.pos[2]),
          mat4Scale(ring.radius * 0.9, ring.pos[1] - groundY, ring.radius * 0.9));
        gl.depthMask(false); draw(this.beacon, bm); gl.depthMask(true);
      }
    });
    gl.uniform3fv(this.uni.uSunCol, pal.sun);
    // Blob shadow so height above ground reads at a glance.
    const p = scene.plane;
    const gy = Math.max(terrainHeight(p.pos[0], p.pos[2]), isOnRunway(p.pos[0], p.pos[2]) ? RUNWAY.elev : 0);
    const altAbove = clamp(p.pos[1] - gy, 0, 400);
    gl.depthMask(false);
    draw(this.shadow, mat4Multiply(mat4Translate(p.pos[0], gy + 0.7, p.pos[2]),
      mat4Scale(9 + altAbove * 0.05, 1, 9 + altAbove * 0.05)));
    gl.depthMask(true);
    // Aircraft + spinning prop.
    const planeModel = mat4FromFlight(p.pos, p.yaw, p.pitch, p.roll);
    draw(scene.cockpit ? this.planeCockpit : this.plane, planeModel);
    const propLocal = mat4Multiply(mat4Translate(0, 0, -4.95),
      [Math.cos(scene.propAngle), Math.sin(scene.propAngle), 0, 0,
       -Math.sin(scene.propAngle), Math.cos(scene.propAngle), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    if (!scene.cockpit) { gl.depthMask(false); draw(this.prop, mat4Multiply(planeModel, propLocal)); gl.depthMask(true); }
    draw(this.clouds, I);
    gl.disable(gl.BLEND);
  }
}
