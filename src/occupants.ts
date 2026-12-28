import * as T from "three";
import type { Deck } from "./interior";

const V = T.Vector3;
export function stations(d: Deck) {
  const crew = (d.solo ? [0] : [-d.seat, d.seat]).map((x, i) => ({
    id: i,
    elevation: 0,
    x,
    z: 0,
    w: Math.min(0.49, d.width * 0.62),
    pilot: !d.light || i === 0,
  }));
  return [
    ...crew,
    ...(d.cargo
      ? []
      : d.rows.map((r, i) => ({
          ...r,
          id: i + crew.length,
          elevation: 0,
          pilot: false,
        }))),
    ...(d.other?.rows.map((r, i) => ({
      ...r,
      id: d.otherIndex + i,
      elevation: (d.other!.floor - d.floor) / d.scale,
      pilot: false,
    })) ?? []),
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
export type Shape = {
  bone: number;
  matrix: T.Matrix4;
  color: number;
  surface?: "head" | "fabric" | "hair";
  face?: number;
  garment?: number;
};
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
  seed = Math.imul(seed ^ (seed >>> 16), 2246822507) >>> 0;
  const face = (id * 7 + 9 + Math.floor(id / 16) * 4) % 16;
  const skin = [0x754a37, 0xb77b5c, 0xc28969, 0xe3ad92][face >> 2],
    hair =
      face % 4 === 3
        ? pick([0x79716a, 0xa79f95, 0x514944])
        : pick([
            0x231919,
            0x39231a,
            0x19171a,
            0x674335,
            face >= 12 ? 0xb48249 : 0x30231e,
          ]),
    style = pick([0, 1, 2, 3, 4]),
    jacket = !pilot && pick([0, 1, 0]),
    shirt = jacket
      ? 0x243346
      : pilot
        ? 0xe9eef2
        : pick([
            0xa03c47, 0x284767, 0x257977, 0xd99b42, 0x68845c, 0xe0d5be,
            0x485371, 0x994c35, 0x785480,
          ]),
    pants = pilot ? 0x192b44 : pick([0x32465c, 0x272630, 0x555860, 0x83664d]),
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
    shapes.push({
      bone,
      color,
      matrix,
      surface: color === hair ? "hair" : undefined,
    });
  }
  const breadth = Math.min(1, width / 0.465);
  ball(0, pants, 0, 0.005, 0, 0.175 * breadth, 0.091, 0.114);
  ball(0, shirt, 0, 0.238, 0, 0.178 * breadth, 0.235, 0.119);
  Object.assign(shapes[shapes.length - 1], {
    surface: "fabric",
    garment: pilot ? 0 : jacket ? 1 : 2,
  });
  ball(0, skin, 0, 0.483, -0.009, 0.051, 0.099, 0.055);
  ball(1, skin, 0, 0.625, -0.032, 0.089, 0.122, 0.104);
  Object.assign(shapes[shapes.length - 1], { surface: "head", face });
  ball(1, hair, 0, 0.708, -0.021, 0.094, 0.054, 0.103);
  ball(1, hair, 0, 0.638, 0.028, 0.1, 0.105, 0.073);
  if (style === 1) ball(1, hair, 0, 0.68, 0.079, 0.058, 0.058, 0.058);
  if (style === 2) ball(1, hair, 0, 0.554, 0.057, 0.117, 0.19, 0.058);
  if (style === 3) ball(1, hair, 0, 0.72, -0.013, 0.119, 0.09, 0.124);
  if (detail) {
    ball(0, pilot ? 0xffffff : shirt, 0, 0.462, -0.01, 0.074, 0.022, 0.078);
    if (style !== 1 && style !== 4)
      ball(1, hair, 0.026, 0.704, -0.101, 0.076, 0.031, 0.038, -0.28);
    if (pilot) {
      ball(1, 0x171f29, 0, 0.761, -0.012, 0.089, 0.012, 0.022);
      ball(1, 0x242b33, -0.097, 0.584, -0.089, 0.006, 0.008, 0.075);
      ball(1, 0x151a20, -0.076, 0.575, -0.15, 0.028, 0.013, 0.013);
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
        surface: "fabric",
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
    for (let finger = 0; finger < 4; finger++)
      ball(
        b + 1,
        skin,
        s * (0.097 + finger * 0.015),
        0.102,
        -0.389,
        0.009,
        0.014,
        0.035 - finger * 0.002,
      );
    ball(b + 1, skin, s * 0.087, 0.123, -0.35, 0.014, 0.016, 0.038);
    if (pilot) {
      ball(1, 0x171f29, s * 0.087, 0.697, -0.012, 0.012, 0.09, 0.022, s * 0.27);
      ball(1, 0x202937, s * 0.107, 0.615, -0.017, 0.024, 0.056, 0.045);
      ball(1, 0x546074, s * 0.125, 0.615, -0.017, 0.009, 0.04, 0.032);
      ball(0, 0x142544, s * 0.132, 0.474, 0, 0.058, 0.012, 0.067, -s * 0.16);
      for (let stripe = 0; stripe < 3; stripe++)
        ball(
          0,
          0xf1bb51,
          s * (0.125 + stripe * 0.014),
          0.481,
          0,
          0.005,
          0.011,
          0.066,
        );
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

// Each material batch keeps a parallel list of bone transforms for ragdolls.
let atlas: T.Texture | undefined;
let wardrobe: T.Texture | undefined;
function textile(
  material: T.MeshStandardMaterial,
  geometry: T.BufferGeometry,
  shapes: Shape[],
) {
  wardrobe ??= new T.TextureLoader().load("/wardrobe.jpg");
  wardrobe.colorSpace = T.SRGBColorSpace;
  material.map = wardrobe;
  geometry.setAttribute(
    "panel",
    new T.InstancedBufferAttribute(
      new Float32Array(
        shapes.map((s) => (s.surface === "hair" ? 3 : (s.garment ?? -1))),
      ),
      1,
    ),
  );
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float panel; varying vec4 cloth;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      vec2 local=clamp(vec2(0.5-position.x*0.5,0.5+position.y*0.51),0.015,0.985);
      if(panel==3.) local=uv*0.96+0.02;
      cloth=vec4((local+vec2(mod(panel,2.),1.-floor(panel/2.)))*0.5,panel,smoothstep(0.0,0.55,-position.z));
    `,
      );
    shader.fragmentShader =
      "varying vec4 cloth;\n" +
      shader.fragmentShader.replace("#include <map_fragment>", "").replace(
        "#include <color_fragment>",
        `
      #include <color_fragment>
      vec3 sampleColor=texture2D(map,cloth.xy).rgb;
      if(cloth.z==3.) diffuseColor.rgb*=clamp(0.32+sampleColor.r*7.0,0.45,2.3);
      else if(cloth.z==2.) diffuseColor.rgb*=clamp(sampleColor.r*4.6,0.4,1.6);
      else if(cloth.z>=0.) diffuseColor.rgb=mix(diffuseColor.rgb,sampleColor,cloth.w);
    `,
      );
  };
}
function surfaceMesh(shapes: Shape[], detail: boolean) {
  const kind =
    detail || shapes[0].surface === "head" ? shapes[0].surface : undefined;
  const head = kind === "head";
  const geometry = new T.SphereGeometry(
    1,
    head ? (detail ? 32 : 8) : detail ? 12 : 6,
    head ? (detail ? 24 : 6) : detail ? 10 : 4,
  );
  const { position } = geometry.attributes;
  const material = new T.MeshStandardMaterial({ roughness: 0.83 });
  if (head) {
    // Shape the jaw, brow, cheeks and nasal bridge before projecting the atlas.
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      const bump = (cx: number, cy: number, w: number, h: number) =>
        Math.exp(-(((Math.abs(x) - cx) / w) ** 2 + ((y - cy) / h) ** 2));
      const relief =
        0.19 * bump(0, -0.19, 0.155, 0.14) +
        0.1 * bump(0, 0, 0.12, 0.27) +
        0.05 * bump(0.42, -0.15, 0.27, 0.18) -
        0.045 * bump(0.37, 0.07, 0.23, 0.11) +
        0.08 * bump(0, -0.47, 0.33, 0.19) +
        0.28 * bump(0, -0.76, 0.44, 0.24);
      position.setXYZ(
        i,
        x * (1 + Math.min(y, 0) * 0.16),
        y,
        z < 0 ? z * (1 + relief) : z,
      );
    }
    if (typeof document !== "undefined") {
      atlas ??= new T.TextureLoader().load("/faces.jpg");
      atlas.colorSpace = T.SRGBColorSpace;
      material.map = atlas;
      geometry.setAttribute(
        "tile",
        new T.InstancedBufferAttribute(
          new Float32Array(shapes.map((s) => s.face!)),
          1,
        ),
      );
      material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          "attribute float tile; varying vec3 portrait;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `
          #include <begin_vertex>
          vec2 local=vec2(0.5-position.x*0.69,0.69+position.y*0.75);
          vec2 cell=vec2(mod(tile,4.),3.-floor(tile/4.));
          portrait.xy=(cell+clamp(local,0.02,0.98))/4.;
          portrait.z=smoothstep(0.34,0.74,-position.z)*(1.-smoothstep(0.40,0.72,position.y));
        `,
          );
        shader.fragmentShader =
          "varying vec3 portrait;\n" +
          shader.fragmentShader.replace("#include <map_fragment>", "").replace(
            "#include <color_fragment>",
            `
          #include <color_fragment>
          diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(map,portrait.xy).rgb,portrait.z);
        `,
          );
      };
    }
  } else if (kind === "fabric") {
    // Rounded, tapered sections with shallow transverse folds at the seams.
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i),
        x = position.getX(i),
        z = position.getZ(i);
      const r = (1 + 0.61 * y * y) * (1 + 0.025 * Math.sin(25 * y + 3 * x + z));
      position.setXYZ(i, x * r, y, z * r);
    }
  } else if (kind === "hair") {
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      const r = 1 + 0.045 * Math.sin(31 * x + 7 * y + 13 * z);
      position.setXYZ(i, x * r, y * r, z * r);
    }
  }
  if (
    detail &&
    (kind === "hair" || kind === "fabric") &&
    typeof document !== "undefined"
  )
    textile(material, geometry, shapes);
  if (kind) geometry.computeVertexNormals();
  const mesh = new T.InstancedMesh(geometry, material, shapes.length);
  shapes.forEach(({ matrix, color }, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, new T.Color(color));
  });
  return mesh;
}

export function batches(shapes: Shape[], detail: boolean) {
  const groups = new Map<Shape["surface"], Shape[]>();
  for (const shape of shapes) {
    const kind = detail || shape.surface === "head" ? shape.surface : undefined;
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind)!.push(shape);
  }
  return [...groups.values()].map((parts) => ({
    mesh: surfaceMesh(parts, detail),
    shapes: parts,
  }));
}
export function crowd(shapes: Shape[], detail: boolean) {
  const group = new T.Group();
  for (const { mesh } of batches(shapes, detail)) group.add(mesh);
  return group;
}
