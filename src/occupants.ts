import * as T from "three";
import type { Deck } from "./interior";

const V = T.Vector3;
export function stations(d: Deck) {
  const crew = (d.solo ? [0] : [-d.seat, d.seat]).map((x, i) => ({
    x,
    z: 0,
    w: Math.min(0.49, d.width * 0.62),
    pilot: !d.light || i === 0,
  }));
  return [
    ...crew,
    ...(d.cargo ? [] : d.rows.map((r) => ({ ...r, pilot: false }))),
  ];
}

// Deck coordinates relative to the seated pelvis. Each limb uses its proximal
// joint as the pivot. The shoulders and hips form a rigid torso.
export const joints = [
  new V(),
  new V(0, 0.436, 0),
  new V(0, 0.625, -0.032),
  ...[-1, 1].flatMap((s) => [
    new V(s * 0.157, 0.416, 0),
    new V(s * 0.191, 0.128, -0.038),
    new V(s * 0.131, 0.115, -0.314),
    new V(s * 0.09, 0, 0),
    new V(s * 0.099, -0.014, -0.374),
    new V(s * 0.105, -0.51, -0.423),
  ]),
];
export const bones = [
  [0, 1],
  [1, 2],
  [3, 4],
  [4, 5],
  [6, 7],
  [7, 8],
  [9, 10],
  [10, 11],
  [12, 13],
  [13, 14],
];
export type Shape = { bone: number; matrix: T.Matrix4; color: number };
export function figure(
  id: number,
  pilot: boolean,
  width: number,
  detail = true,
) {
  let seed = Math.imul(id + 17, 2654435761) >>> 0;
  const pick = (colors: number[]) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return colors[Math.floor((seed / 4294967296) * colors.length)];
  };
  const skin = pick([
      0x945438, 0xe1a37c, 0xf1be9c, 0x693e31, 0xc3845e, 0xf1c6ab,
    ]),
    hair = pick([
      0x231919, 0x39231a, 0x19171a, 0xb48249, 0x674335, 0x938981, 0x873f28,
    ]),
    style = pick([0, 1, 2, 3, 4]),
    shirt = pilot
      ? 0xe9eef2
      : pick([
          0xa03c47, 0x284767, 0x257977, 0xd99b42, 0x68845c, 0xe0d5be, 0x485371,
          0x994c35, 0x785480,
        ]),
    pants = pilot ? 0x192b44 : pick([0x32465c, 0x272630, 0x555860, 0x83664d]),
    jacket = !pilot && pick([0, 1, 0]),
    dark = 0x201f26;
  const shapes: Shape[] = [];
  function ball(
    bone: number,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
  ) {
    const matrix = new T.Matrix4()
      .makeRotationZ(angle)
      .scale(new V(w, h, d))
      .setPosition(x, y, z);
    shapes.push({ bone, color, matrix });
  }
  const breadth = Math.min(1, width / 0.465);
  ball(0, pants, 0, 0.005, 0, 0.175 * breadth, 0.091, 0.114);
  ball(0, shirt, 0, 0.24, 0, 0.175 * breadth, 0.279, 0.123);
  ball(0, shirt, 0, 0.368, 0, 0.19 * breadth, 0.121, 0.103);
  ball(0, skin, 0, 0.483, -0.009, 0.058, 0.099, 0.061);
  ball(1, skin, 0, 0.625, -0.032, 0.094, 0.124, 0.101);
  ball(1, skin, 0, 0.588, -0.051, 0.079, 0.082, 0.083);
  ball(1, hair, 0, 0.695, -0.022, 0.103, 0.071, 0.11);
  ball(1, hair, 0, 0.638, 0.028, 0.1, 0.105, 0.073);
  if (style === 1) ball(1, hair, 0, 0.66, 0.114, 0.074, 0.074, 0.074);
  if (style === 2) ball(1, hair, 0, 0.554, 0.057, 0.117, 0.19, 0.058);
  if (style === 3) ball(1, hair, 0, 0.72, -0.013, 0.119, 0.09, 0.124);
  if (detail) {
    ball(1, skin, 0, 0.605, -0.135, 0.014, 0.027, 0.021);
    ball(1, 0x904d42, 0, 0.568, -0.134, 0.026, 0.005, 0.004);
    if (style !== 1 && style !== 4)
      ball(1, hair, 0.026, 0.704, -0.101, 0.076, 0.031, 0.038, -0.28);
    if (pilot) {
      ball(1, 0x171f29, 0, 0.761, -0.012, 0.089, 0.012, 0.022);
      ball(1, 0x242b33, -0.097, 0.584, -0.089, 0.006, 0.008, 0.075);
      ball(1, 0x151a20, -0.076, 0.575, -0.15, 0.028, 0.013, 0.013);
    }
    if (pilot) ball(0, 0x172d47, 0, 0.336, -0.115, 0.022, 0.141, 0.013);
    if (jacket) {
      ball(0, 0xeee4d6, 0, 0.362, -0.092, 0.068, 0.107, 0.026);
      for (const side of [-1, 1])
        ball(
          0,
          shirt,
          side * 0.054,
          0.362,
          -0.107,
          0.025,
          0.119,
          0.016,
          -side * 0.4,
        );
    } else if (!pilot && id % 3 === 0) {
      for (const side of [-1, 1])
        ball(
          0,
          0xd5d4cb,
          side * 0.072,
          0.445,
          0.003,
          0.071,
          0.036,
          0.106,
          side * 0.27,
        );
      ball(0, 0xd5d4cb, 0, 0.421, -0.102, 0.102, 0.034, 0.036);
    }
  }
  for (const s of [-1, 1]) {
    const b = s < 0 ? 2 : 6;
    for (let k = b; k < b + 4; k++) {
      const [a, c] = bones[k],
        u = joints[a],
        v = joints[c],
        axis = v.clone().sub(u);
      const radius =
        k === b ? 0.061 : k === b + 1 ? 0.047 : k === b + 2 ? 0.085 : 0.069;
      const q = new T.Quaternion().setFromUnitVectors(
        new V(0, 1, 0),
        axis.clone().normalize(),
      );
      shapes.push({
        bone: k,
        color: k >= b + 2 ? pants : k === b + 1 && !jacket ? skin : shirt,
        matrix: new T.Matrix4().compose(
          u.clone().lerp(v, 0.5),
          q,
          new V(radius, axis.length() * 0.5 + radius * 0.75, radius),
        ),
      });
    }
    ball(b + 1, skin, s * 0.122, 0.108, -0.336, 0.044, 0.033, 0.072);
    ball(b + 3, dark, s * 0.105, -0.539, -0.48, 0.067, 0.055, 0.126);
    if (!detail) continue;
    ball(1, skin, s * 0.091, 0.607, -0.019, 0.015, 0.03, 0.019);
    ball(
      1,
      hair,
      s * 0.09,
      0.66,
      -0.036,
      0.014,
      style === 2 ? 0.125 : 0.043,
      0.047,
    );
    ball(1, 0xf1e6d9, s * 0.036, 0.628, -0.126, 0.019, 0.008, 0.006);
    ball(1, dark, s * 0.036, 0.628, -0.131, 0.007, 0.008, 0.004);
    ball(1, hair, s * 0.037, 0.646, -0.127, 0.024, 0.005, 0.006, s * 0.1);
    if (style === 4)
      ball(1, 0x282432, s * 0.037, 0.627, -0.138, 0.033, 0.019, 0.006);
    if (pilot) {
      ball(1, 0x171f29, s * 0.087, 0.697, -0.012, 0.012, 0.09, 0.022, s * 0.27);
      ball(1, 0x202937, s * 0.107, 0.615, -0.017, 0.024, 0.056, 0.045);
      ball(1, 0x546074, s * 0.125, 0.615, -0.017, 0.009, 0.04, 0.032);
      ball(0, 0x142544, s * 0.132, 0.474, 0, 0.058, 0.012, 0.067, -s * 0.16);
      ball(0, 0xf1bb51, s * 0.145, 0.481, 0, 0.009, 0.011, 0.066);
      ball(
        0,
        0xffffff,
        s * 0.042,
        0.451,
        -0.099,
        0.026,
        0.054,
        0.016,
        -s * 0.6,
      );
    }
  }
  const turn = new T.Matrix4().makeRotationY(
    pilot ? (id === 0 ? -0.28 : 0.36) : 0.34 * Math.sin(id * 12.3),
  );
  for (const shape of shapes)
    if (shape.bone === 1) shape.matrix.premultiply(turn);
  return shapes;
}

export function crowd(shapes: Shape[], detail: boolean) {
  const mesh = new T.InstancedMesh(
    new T.SphereGeometry(1, detail ? 12 : 8, detail ? 9 : 6),
    new T.MeshStandardMaterial({ roughness: 0.83 }),
    shapes.length,
  );
  shapes.forEach(({ matrix, color }, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, new T.Color(color));
  });
  return mesh;
}
