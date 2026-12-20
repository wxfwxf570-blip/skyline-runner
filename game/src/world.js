// world.js — the valley: terrain heightfield, river, golden-ring course, runway, props.
import { clamp, hash2, lerp, smoothstep, v3 } from './math3d.js';

export const WORLD_SIZE = 6400;           // metres, square centred on origin
export const RUNWAY = { x: 260, zNear: 1040, zFar: 1520, width: 36, elev: 10, heading: 180 };
export const RING_RADIUS = 27;

// River centreline x as a function of z — the valley (and the course) follows it.
export function riverX(z) { return Math.sin(z * 0.00085) * 260 + Math.sin(z * 0.0021 + 1.7) * 90; }

function ridgeNoise(x, z) {
  return Math.sin(x * 0.0016 + z * 0.0007) * 0.5 + Math.sin(z * 0.0023 - x * 0.0009) * 0.35
       + Math.sin((x + z) * 0.0041) * 0.15;
}

// Terrain height in metres. Flat green valley floor, forested slopes, rocky snowy rim.
export function terrainHeight(x, z) {
  const dRiver = Math.abs(x - riverX(z));
  const valley = smoothstep(240, 1500, dRiver);                 // 0 on floor, 1 in the hills
  let h = 6 + valley * valley * 620 + ridgeNoise(x, z) * 90 * valley;
  h += smoothstep(2100, 3200, Math.hypot(x, z)) * 520;          // rim mountains close the bowl
  h += Math.sin(x * 0.011) * Math.cos(z * 0.009) * 3.5 * (1 - valley); // gentle floor undulation
  // Airfield plateau around the runway so landings have somewhere honest to happen.
  const dField = Math.hypot((x - RUNWAY.x) / 260, (z - 1280) / 420);
  h = lerp(RUNWAY.elev, h, smoothstep(0.55, 1.15, dField));
  // Village bench on the west bank.
  const dVillage = Math.hypot((x + 330) / 300, (z - 420) / 380);
  h = lerp(14, h, smoothstep(0.5, 1.1, dVillage));
  return h;
}

// Vertex colour for a terrain point: patchwork fields, forest, rock, snow, sandy banks.
export function terrainColor(x, z, h, slope) {
  const dRiver = Math.abs(x - riverX(z));
  const cell = hash2(Math.floor(x / 190), Math.floor(z / 190));
  const fieldPalette = [
    [0.36, 0.62, 0.24], [0.55, 0.72, 0.28], [0.82, 0.72, 0.34],
    [0.28, 0.55, 0.26], [0.66, 0.76, 0.38], [0.45, 0.66, 0.30],
  ];
  let c = fieldPalette[Math.floor(cell * fieldPalette.length) % fieldPalette.length].slice();
  const meadow = [0.32, 0.58, 0.27], forest = [0.13, 0.36, 0.18];
  const rock = [0.48, 0.44, 0.42], snow = [0.94, 0.96, 1.0], sand = [0.83, 0.74, 0.52];
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  c = mix(c, meadow, smoothstep(70, 200, h));
  c = mix(c, forest, smoothstep(160, 380, h) * 0.85);
  c = mix(c, rock, smoothstep(430, 640, h) + smoothstep(0.55, 0.95, slope) * 0.7);
  c = mix(c, snow, smoothstep(760, 980, h));
  c = mix(sand, c, smoothstep(38, 78, dRiver));                 // sandy river banks
  const shade = 0.92 + hash2(Math.floor(x / 47), Math.floor(z / 47)) * 0.16;
  return [clamp(c[0] * shade, 0, 1), clamp(c[1] * shade, 0, 1), clamp(c[2] * shade, 0, 1)];
}

// The 12-ring course: north up the river valley, around the headwall, home down the east side.
const RING_POINTS = [
  [0, 118, 1020], [-185, 138, 640], [125, 158, 250], [-225, 178, -150],
  [85, 198, -550], [-165, 218, -950], [185, 238, -1310], [530, 228, -1160],
  [705, 198, -700], [625, 168, -200], [485, 142, 350], [345, 122, 790],
];
export const RINGS = RING_POINTS.map((p, i) => {
  const prev = RING_POINTS[Math.max(0, i - 1)], next = RING_POINTS[Math.min(RING_POINTS.length - 1, i + 1)];
  const dir = v3.norm(v3.sub(next, prev));
  return { pos: p, dir, radius: RING_RADIUS, index: i };
});
export const START = { pos: [0, 128, 1480], yaw: 0, pitch: 0.02, speed: 52 };
export const LANDING_TARGET = [RUNWAY.x, RUNWAY.elev + 6, 1130];

export function isOnRunway(x, z) {
  return Math.abs(x - RUNWAY.x) < RUNWAY.width / 2 + 4 && z > RUNWAY.zNear - 10 && z < RUNWAY.zFar + 10;
}

// Scattered props, placed once with the seeded hash: pines on slopes, houses in the village.
export function scatterTrees(count = 520) {
  const trees = [];
  for (let i = 0; i < count * 3 && trees.length < count; i++) {
    const x = (hash2(i, 11) - 0.5) * 5600, z = (hash2(i, 23) - 0.5) * 5600;
    const h = terrainHeight(x, z);
    if (h < 26 || h > 520) continue;
    if (Math.abs(x - riverX(z)) < 70 || isOnRunway(x, z)) continue;
    trees.push({ x, z, h, s: 0.8 + hash2(i, 37) * 0.9, tint: hash2(i, 41) });
  }
  return trees;
}
export function scatterHouses() {
  const houses = [];
  for (let i = 0; i < 46; i++) {
    const gx = i % 8, gz = Math.floor(i / 8);
    const x = -470 + gx * 52 + (hash2(i, 3) - 0.5) * 22;
    const z = 210 + gz * 74 + (hash2(i, 5) - 0.5) * 26;
    houses.push({ x, z, h: terrainHeight(x, z), rot: (hash2(i, 7) - 0.5) * 0.7,
      w: 15 + hash2(i, 9) * 9, d: 13 + hash2(i, 13) * 8, tall: 8 + hash2(i, 17) * 5, seed: i });
  }
  // Airfield buildings beside the runway: hangar, tower, fuel shed.
  houses.push({ x: 345, z: 1330, h: RUNWAY.elev, rot: 0, w: 44, d: 30, tall: 13, seed: 90, hangar: true });
  houses.push({ x: 330, z: 1210, h: RUNWAY.elev, rot: 0, w: 13, d: 13, tall: 30, seed: 91, tower: true });
  houses.push({ x: 175, z: 1400, h: RUNWAY.elev, rot: 0.2, w: 18, d: 13, tall: 8, seed: 92 });
  return houses;
}
export function scatterClouds(count = 42) {
  const clouds = [];
  for (let i = 0; i < count; i++) {
    clouds.push({
      x: (hash2(i, 51) - 0.5) * 5600, z: (hash2(i, 53) - 0.5) * 5600,
      y: 330 + hash2(i, 57) * 190, s: 55 + hash2(i, 59) * 95, seed: i,
    });
  }
  return clouds;
}
