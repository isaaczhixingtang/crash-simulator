import * as T from "three";
import { builder, batch, model, fleet } from "./fleet";
import type { Case } from "./history";

export function waterAt(c: Case, x: number, z: number) {
  const a = Math.abs(x),
    k = c.landscape;
  if (!c.groundStart && z > c.departureZ - 150 && Math.abs(x) < 180)
    return false;
  if (k === "sea") return true;
  if (k === "hudson") return Math.abs(x - 135 * Math.sin(z / 2200)) < 745;
  if (k === "river")
    return c.water
      ? Math.abs(x - 24 * Math.sin(z / 400)) < 90
      : x < -450 && x > -1100;
  if (k === "canals") return a > 900 && Math.abs((x + z * 0.28) % 650) < 60;
  if (k === "harbour")
    return (
      z < -c.length - 60 ||
      (z < -350 && (x > 190 || x < -330) && x > -600 && x < 1750)
    );
  if (k === "lagoon")
    return z > 85 || x < -390 + 70 * Math.sin(z / 500) || x > 1600;
  if (c.id === 7 && x > 2300) return false;
  if (k === "bay" || k === "island")
    return (
      z > 105 + Math.max(0, x) * 0.65 || x < -1450 + 220 * Math.sin(z / 600)
    );
  return false;
}
export function elevation(c: Case, x: number, z: number) {
  if (waterAt(c, x, z)) return 0;
  const a = Math.abs(x),
    k = c.landscape;
  if (z > 2150 && a < 200) return 0;
  if (k === "plateau")
    return -Math.min(
      135,
      Math.max(0, a - 390, z - 160, -z - c.length - 90) * 0.36,
    );
  const hills =
    ["island", "harbour", "valley", "bay", "forest", "lagoon"].includes(k) ||
    c.hazard === "rain";
  const ramp = Math.min(1, Math.max(0, (a - 1650) / 3200));
  const phase = c.id + x * 0.0014;
  return (
    ramp *
    (hills ? (c.id === 13 ? 1400 : 560) : k === "desert" ? 75 : 24) *
    (0.64 +
      0.22 * Math.sin(phase + z * 0.001) +
      0.14 * Math.cos(phase * 2 - z * 0.002) +
      0.07 * Math.sin(x * 0.006 + z * 0.005))
  );
}
// Secondary strips relative to the recovery threshold [offset, centre, length, angle].
const strips: Record<number, number[][]> = {
  1: [[-1400, -1800, 3900, 0]],
  2: [
    [230, -1750, 3600, 0],
    [100, -2100, 2550, 61],
    [300, -2200, 2300, 61],
  ],
  3: [[385, -1900, 4440, 0]],
  4: [
    [390, -1800, 2700, 0],
    [2800, -1900, 4200, 0],
    [3200, -1600, 2700, 0],
  ],
  5: [[0, -1500, 1500, 30]],
  6: [
    [1150, -1700, 3650, 0],
    [0, -1900, 2200, 40],
  ],
  7: [[0, -1300, 3000, 65]],
  8: [
    [530, -1530, 3300, 86],
    [-1000, -1800, 3400, 45],
    [1250, -900, 3300, 86],
  ],
  10: [[280, -1500, 3050, 0]],
  11: [
    [-370, -1700, 3350, 0],
    [1650, -1770, 3350, 0],
  ],
  12: [[385, -1900, 4440, 0]],
  13: [[-360, -1400, 3000, 0]],
  14: [
    [520, -1550, 3050, 0],
    [0, -1900, 2000, 73],
  ],
  15: [
    [250, -840, 1550, 0],
    [-250, -850, 1550, 0],
    [0, -960, 1980, 90],
    [0, -1180, 1560, 90],
  ],
  16: [[0, -920, 2130, 90]],
  17: [[0, -1220, 2100, 65]],
  21: [
    [-2200, -1200, 3300, 0],
    [-2950, -1300, 3400, 0],
    [-2300, -2100, 3450, 90],
  ],
  27: [[220, -750, 1450, 0]],
  28: [[-100, -450, 850, 0]],
  30: [[-410, -1600, 3200, 0]],
  31: [[0, -1550, 3690, 41]],
};
export function scenery(
  c: Case,
  root: T.Group,
  random: () => number,
  obstacle: (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
  ) => void,
) {
  const { landscape: k, length: L, id } = c;
  const group = new T.Group(),
    { box } = builder(group);
  const snow = c.hazard === "snow",
    city = k === "hudson" || k === "urban" || k === "harbour";
  const base = snow
    ? 0xe0e8ee
    : k === "desert" || id === 13
      ? 0xc2a476
      : city
        ? 0x758086
        : k === "plain" || k === "canals"
          ? 0x82995d
          : 0x578453;
  // Dense mesh at the approach and banks, coarser sampling to the horizon.
  const divisions =
    k === "river" || k === "canals"
      ? 320
      : k === "plain" || k === "urban" || k === "desert"
        ? 112
        : 216;
  const terrain = new T.PlaneGeometry(2, 2, divisions, divisions);
  terrain.rotateX(-Math.PI / 2);
  const p = terrain.attributes.position,
    colors = [];
  function expand(t: number) {
    return t * 3500 + t ** 5 * 12500;
  }
  for (let i = 0; i < p.count; i++) {
    const x = expand(p.getX(i)),
      z = expand(p.getZ(i)) - 1500,
      y = elevation(c, x, z);
    p.setXYZ(i, x, y - 0.22, z);
    const color = new T.Color(
      waterAt(c, x, z)
        ? c.water && k === "river"
          ? 0x588886
          : 0x267698
        : y > 440
          ? 0x908778
          : base,
    );
    colors.push(...color.multiplyScalar(0.86 + 0.22 * random()).toArray());
  }
  terrain.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  const ground = new T.Mesh(
    terrain,
    new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  );
  ground.receiveShadow = true;
  root.add(ground);
  // A short local corridor connects departure and recovery in uninterrupted flight.
  if (!c.groundStart) {
    const center = c.departureZ + 1560;
    box(0x484e53, 0, 0, center, 62, 0.12, 3200);
    for (let i = 0; i < 76; i++)
      box(0xffffff, 0, 0.09, center - 1580 + i * 42, 1, 0.03, 20);
    for (const side of [-1, 1])
      box(0xffffff, side * 29, 0.09, center, 0.5, 0.02, 3200);
  }
  if (c.hazard === "incursion") {
    const traffic = new T.Group();
    for (const q of model(fleet[2], {
      ...c,
      flight: "Pan Am 1736",
      paint: [0xffffff, 0x177ac0, 0x5490d1],
    })) {
      traffic.add(q.mesh);
    }
    traffic.position.set(0, fleet[2].r * 2.7, -c.dangerAt);
    traffic.rotation.y = -1.05;
    root.add(traffic);
  }
  if (c.hazard === "fire") box(0xb5b5b5, 0, 0.14, -c.dangerAt, 3, 0.1, 0.5);
  if (!c.water) {
    // Approach lighting, runway designator, taxiway and turnoffs.
    for (let z = 15; z <= 420; z += 30) {
      box(0xffedbc, 0, 0.3, z, z % 90 === 15 ? 14 : 3, 0.45, 0.8);
    }
    const digits = [
      "abcdef",
      "bc",
      "abdeg",
      "abcdg",
      "bcfg",
      "acdfg",
      "acdefg",
      "abc",
      "abcdefg",
      "abcdfg",
    ];
    const segments = [
      [0, -12, 8, 2],
      [4, -6, 2, 12],
      [4, 6, 2, 12],
      [0, 12, 8, 2],
      [-4, 6, 2, 12],
      [-4, -6, 2, 12],
      [0, 0, 8, 2],
    ];
    const number = parseInt(c.runway).toString().padStart(2, "0");
    for (let i = 0; i < 2; i++)
      for (const key of digits[Number(number[i])]) {
        const [x, z, w, d] = segments["abcdefg".indexOf(key)];
        box(0xffffff, x + 14 * i - 7, 0.09, z - 76, w, 0.03, d);
      }
    const terminalSide = k === "harbour" || id === 1 || id === 7 ? -1 : 1;
    box(0x60696e, terminalSide * 95, -0.07, -L / 2, 30, 0.1, L - 80);
    box(0xfed84a, terminalSide * 95, 0.04, -L / 2, 0.56, 0.02, L - 80);
    for (let j = 0; j < 7; j++) {
      const z = -55 - ((L - 110) * j) / 6;
      box(0x60696e, terminalSide * 57, -0.05, z, 70, 0.1, 27);
      box(0xfbd450, terminalSide * 61, 0.04, z, 65, 0.025, 0.45);
    }
    if (k === "plain" || k === "canals" || k === "urban" || k === "desert") {
      for (let j = -7; j <= 7; j++) {
        const x = j * 182;
        if (Math.abs(j) > 2) box(0x626767, x, -0.135, 450, 11, 0.08, 2400);
        if (j > 0) box(0x626767, 0, -0.135, 170 + j * 212, 2950, 0.08, 12);
      }
      for (let j = 0; j < 110; j++) {
        const x = random() * 2550 - 1275,
          z = 170 + random() * 1200;
        box(0x69727c, x, 2.9, z, 20, 6, 14);
        box(j % 3 ? 0xaab1ae : 0x955d4a, x, 6.3, z, 21, 1, 15);
      }
    }
    if (id === 1 || id === 25) {
      const z = id === 1 ? 270 : 220;
      for (const offset of [-10, 10]) {
        box(0x393f45, 0, 0.06, z + offset, 3150, 0.1, 18);
        for (let j = -60; j <= 60; j++) {
          box(0xfdfce8, j * 20, 0.15, z + offset, 12, 0.02, 0.2);
          if (random() > 0.6)
            box(
              j % 2 ? 0x972424 : 0xc7caca,
              j * 20,
              1,
              z + offset + 4,
              6,
              2,
              2.5,
            );
        }
      }
    }
    for (const [x, z, len, angle] of strips[id] ?? []) {
      box(0x535b61, x, -0.08, z, 61, 0.13, len).rotation.y =
        (angle * Math.PI) / 180;
      for (let j = -len / 2 + 25; j < len / 2; j += 60)
        box(
          0xffffff,
          x + j * Math.sin((angle * Math.PI) / 180),
          0.006,
          z + j * Math.cos((angle * Math.PI) / 180),
          1.4,
          0.02,
          26,
        ).rotation.y = (angle * Math.PI) / 180;
    }
    box(snow ? 0x96a1ac : 0x383e46, 0, 0, -L / 2, 62, 0.1, L);
    for (const side of [-1, 1]) {
      box(0xfaf8dc, side * 29, 0.07, -L / 2, 0.6, 0.03, L);
      for (let j = 0; j < 7; j++)
        box(0xffffff, side * (5 + 3 * j), 0.07, -30, 1.8, 0.03, 34);
      for (let j = 0; j < L; j += 35) {
        box(0xffdd75, side * 31, 0.28, -j, 0.6, 0.55, 0.6);
        if (j % 350 === 0 && j) box(0xffffff, side * 14, 0.07, -j, 4, 0.04, 32);
      }
    }
    for (let j = 125; j < L; j += 42) box(0xffffff, 0, 0.07, -j, 1, 0.04, 21);
    const side = terminalSide;
    box(0x778187, side * 190, -0.09, -L / 2, 206, 0.13, L * 0.69);
    for (let j = 0; j < 9; j++) {
      const z = -L * (0.23 + j * 0.066);
      obstacle(side * 244, z, 82, 15 + random() * 9, 55, 0xc3ccd4);
      box(0x365368, side * 202, 11, z, 3, 6, 55);
      box(0xa3b0be, side * 179, 6, z, 46, 5, 8);
    }
    obstacle(side * 132, -L * 0.28, 13, 47, 13, 0xeeeae0);
    box(0x233d50, side * 132, 48, -L * 0.28, 24, 9, 24);
    box(0xf8faf2, side * 132, 54, -L * 0.28, 26, 2, 26);
    if (id === 11)
      for (let j = 0; j < 7; j++)
        obstacle(0, -1300 - j * 37, 14, 5, 12, 0xffaa11);
  } else {
    for (let j = 0; j < 950; j++) {
      const x = (random() - 0.5) * (k === "river" ? 140 : 1250),
        z = 1000 - random() * 6000;
      if (waterAt(c, x, z))
        box(0x80becd, x, 0.015, z, random() * 10, 0.04, 0.54);
    }
    for (let j = 0; j < 15; j++)
      for (const sign of [-1, 1])
        box(
          0xff902a,
          sign * (k === "river" ? 44 : 360),
          1,
          (-L * j) / 15,
          2,
          2,
          2,
        );
  }
  for (let i = 0; i < (city ? 1900 : 740); i++) {
    const x = Math.round(((random() - 0.5) * 8000) / 85) * 85,
      z = Math.round(((random() - 0.72) * 8500) / 90) * 90;
    if (
      k === "sea" ||
      waterAt(c, x, z) ||
      Math.abs(x) < (c.water ? 100 : 470) ||
      (!c.water && z < 0 && z > -L && Math.abs(x) < 1750)
    )
      continue;
    const y = elevation(c, x, z),
      h = (city ? 120 : 27) * random() ** 2 + 7;
    box(
      [0xb6bcc0, 0x8395a2, 0xe4d7be, 0x647989][i % 4],
      x,
      y + h / 2,
      z,
      38 + random() * 31,
      h,
      54,
    );
    if (city) box(0x475461, x, y + h, z, 34, 6, 36);
  }
  if (k === "hudson") {
    // Commuter ferries below the Midtown piers.
    for (let j = 0; j < 7; j++) {
      const x = (j % 2 ? 1 : -1) * (420 + random() * 100),
        z = 550 - j * 490;
      box(0x202e40, x, 1, z, 15, 4, 48);
      box(0xe9eae3, x, 4, z, 14, 4, 36);
      box(0x355467, x, 6, z, 13, 2, 31);
      box(0xff8a2d, x, 8, z, 14, 2, 33);
      box(0xe5f4f4, x, 0.1, z + 45, 4, 0.2, 48);
    }
    for (const [x, z, h] of [
      [1560, -2200, 365],
      [1720, -3800, 254],
      [1560, -4600, 291],
    ]) {
      for (let j = 0; j < 4; j++)
        box(
          0xcbd1cf,
          x,
          h * (0.35 + j * 0.086),
          z,
          74 - j * 17,
          h * (0.7 - j * 0.08),
          78 - j * 16,
        );
      box(0xe8eced, x, h, z, 5, 100, 5);
    }
    for (let j = 0; j < 13; j++) box(0xc4b09b, 740, -0.1, -j * 160, 320, 4, 63);
  }
  if (k === "river" || k === "hudson") {
    const z = c.water ? -L - 280 : 220;
    box(0x515a60, 0, 12, z, 3200, 5, 33);
    for (const sign of [-1, 1])
      box(0xbcc5c7, sign * (k === "hudson" ? 560 : 135), 28, z, 19, 80, 22);
  }
  if (k === "desert" && id !== 30)
    for (let j = 0; j < 9; j++)
      box(0x86aabc, 2900, 42 * j, -4100, 104 - 11 * j, 100, 104 - 11 * j);
  if (k === "forest" || k === "plateau" || k === "island")
    for (let j = 0; j < 1250; j++) {
      const x = (random() - 0.5) * 3500,
        z = 1300 - random() * 5500;
      if (!waterAt(c, x, z) && (Math.abs(x) > 450 || z < -L - 40))
        box(0x275735, x, elevation(c, x, z) + 5, z, 12, 12 + random() * 10, 12);
    }
  const mesh = batch(group);
  mesh.castShadow = false;
  // Window bands on vertical faces, evaluated in local world metres.
  mesh.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 district; varying float wall;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ndistrict=position;wall=1.0-abs(normal.y);",
      );
    shader.fragmentShader =
      "varying vec3 district; varying float wall;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
if(wall>.8 && district.y>4. && abs(district.x)>460.){
 vec2 cell=fract(vec2((district.x+district.z)/4.2,district.y/4.6));
 if(cell.x>.18 && cell.y>.34) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.038,.095,.14),.67);
}`,
      );
  };
  root.add(mesh);
}
