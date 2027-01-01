import * as T from "three";
import { expressions as faces, type Reactions } from "./reactions";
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
  person?: number;
  style?: number;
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
  Object.assign(shapes[shapes.length - 1], { surface: "head", person: id });
  ball(1, hair, 0, 0.625, -0.032, 0.089, 0.122, 0.104);
  shapes[shapes.length - 1].style = style;
  if (style === 1) ball(1, hair, 0, 0.682, 0.08, 0.052, 0.049, 0.047);
  if (detail) {
    ball(0, pilot ? 0xffffff : shirt, 0, 0.462, -0.01, 0.074, 0.022, 0.078);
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
    if (style !== 2)
      ball(1, skin, s * 0.091, 0.607, -0.019, 0.015, 0.03, 0.019);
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

// Transparent ink leaves each instance's skin color visible beneath the features.
function expressions() {
  const canvas = document.createElement("canvas");
  canvas.width = 256 * faces.length;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.lineCap = "round";
  function oval(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const ink = "#281922";
  for (const [i, mood] of faces.entries()) {
    ctx.setTransform(1, 0, 0, 1, 128 + i * 256, 128);
    const afraid = mood === "scared" || mood === "terrified";
    const gasping = mood === "drowning";
    const wide = mood === "terrified";
    ctx.strokeStyle = ink;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.lineWidth = 7;
      if (mood === "still") {
        ctx.beginPath();
        ctx.moveTo(31, -10);
        ctx.lineTo(61, 16);
        ctx.moveTo(61, -10);
        ctx.lineTo(31, 16);
        ctx.stroke();
      } else if (gasping) {
        ctx.beginPath();
        ctx.moveTo(28, 2);
        ctx.quadraticCurveTo(46, -14, 64, 2);
        ctx.lineTo(40, 9);
        ctx.stroke();
      } else {
        if (afraid) oval(46, 1, wide ? 21 : 16, wide ? 23 : 16, "#fff8ea");
        oval(46, 1, wide ? 7 : 9, afraid ? 10 : 12, ink);
        oval(43, -3, 3, 3, "#fff8ea");
      }
      ctx.beginPath();
      ctx.moveTo(26, [-23, -40, -51, -18, -30][i]);
      ctx.quadraticCurveTo(43, afraid ? -44 : -27, 65, afraid ? -23 : -18);
      ctx.stroke();
      ctx.restore();
    }
    if (wide || gasping) {
      oval(0, 54, wide ? 30 : 16, wide ? 32 : 21, ink);
      oval(0, wide ? 71 : 65, wide ? 19 : 9, 7, "#be6163");
      if (gasping) {
        ctx.strokeStyle = "#c3f3ff";
        ctx.lineWidth = 4;
        for (const [x, y, r] of [
          [23, 44, 8],
          [36, 28, 5],
          [54, 19, 8],
        ]) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(-23, 52);
      ctx.quadraticCurveTo(0, afraid ? 24 : mood === "still" ? 52 : 57, 23, 52);
      if (afraid) ctx.quadraticCurveTo(0, 57, -23, 52);
      ctx.stroke();
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// Follow the head ellipsoid from crown to hairline. The last ring folds
// under the edge so the hair has thickness in profile and from below.
function scalp(style: number, detail: boolean) {
  const rows = detail ? 18 : 6;
  const geometry = new T.PlaneGeometry(1, 1, detail ? 56 : 12, rows + 1);
  const { position, uv } = geometry.attributes;
  const { sin, cos, PI } = Math;
  for (let i = 0; i < position.count; i++) {
    const row = Math.round((1 - uv.getY(i)) * (rows + 1));
    const t = Math.min(row / rows, 1);
    const root = (uv.getX(i) * 2 - 1) * PI;
    const sweep = style === 0 ? 1.15 : style === 2 ? -0.32 : 0.12;
    const a = root + sweep * (1 - t);
    const front = cos(a);
    const temple = T.MathUtils.smoothstep(front, 0.08, 0.64);
    const back = T.MathUtils.smoothstep(-front, 0, 0.75);
    const wave = sin(13 * root + 3 * t) + 0.5 * sin(23 * root - 4 * t);
    const fringe =
      style === 0 ? 0.205 * sin(3 * a + 0.7) : style === 4 ? -0.13 : 0;
    const angle =
      t *
      (1.53 -
        temple * (0.47 - fringe) +
        0.73 * back +
        (style === 3 ? 0.045 : 0.012) * wave);
    const volume = [0.14, 0.075, 0.15, 0.29, 0.06][style];
    const r =
      1 +
      volume * (1 - 0.45 * t) +
      (style === 3 ? 0.052 : 0.016) * wave * sin(angle);
    const fall = style === 2 ? T.MathUtils.smoothstep(-front, -0.43, 0.18) : 0;
    const length = fall * T.MathUtils.smoothstep(t, 0.56, 1);
    const radius = row > rows ? 0.86 : r;
    const width = radius * (sin(angle) + length * (0.08 + back * 0.22));
    position.setXYZ(
      i,
      -sin(a) * width,
      cos(angle) * radius - length * (0.96 + 0.025 * wave),
      -front * width,
    );
  }
  return geometry;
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
      if(panel==3.) local=vec2(0.02+0.96*abs(2.*uv.x-1.),0.02+0.96*uv.y);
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
      if(cloth.z==3.) diffuseColor.rgb*=clamp(0.15+sampleColor.r*9.0,0.35,2.6);
      else if(cloth.z==2.) diffuseColor.rgb*=clamp(sampleColor.r*4.6,0.4,1.6);
      else if(cloth.z>=0.) diffuseColor.rgb=mix(diffuseColor.rgb,sampleColor,cloth.w);
    `,
      );
  };
}
function surfaceMesh(shapes: Shape[], detail: boolean) {
  const kind = surfaceKind(shapes[0], detail);
  const head = kind === "head";
  const geometry =
    shapes[0].style !== undefined
      ? scalp(shapes[0].style, detail)
      : new T.SphereGeometry(
          1,
          head ? (detail ? 32 : 8) : detail ? 12 : 6,
          head ? (detail ? 24 : 6) : detail ? 10 : 4,
        );
  const { position } = geometry.attributes;
  const material = new T.MeshStandardMaterial({ roughness: 0.83 });
  // The inside of shoulder-length hair is visible below the jaw.
  if (shapes[0].style === 2) material.side = T.DoubleSide;
  if (head) {
    // Rounded jaw and a short nose keep the profile readable.
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      const nose = 0.125 * Math.exp(-((x * x + (y + 0.15) ** 2) / 0.026));
      position.setXYZ(
        i,
        x * (1 + Math.min(y, 0) * 0.12),
        y,
        z < 0 ? z * (1 + nose) : z,
      );
    }
    if (typeof document !== "undefined") {
      atlas ??= expressions();
      material.map = atlas;
      geometry.setAttribute(
        "tile",
        new T.InstancedBufferAttribute(new Float32Array(shapes.length), 1),
      );
      material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          "attribute float tile; varying vec3 portrait;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `
          #include <begin_vertex>
          portrait.xy=vec2((tile+0.5-position.x*0.48)/${faces.length}.,0.5+position.y*0.48);
          portrait.z=smoothstep(0.2,0.6,-position.z);
        `,
          );
        shader.fragmentShader =
          "varying vec3 portrait;\n" +
          shader.fragmentShader.replace("#include <map_fragment>", "").replace(
            "#include <color_fragment>",
            `
          #include <color_fragment>
          vec4 ink=texture2D(map,portrait.xy);
          diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a*portrait.z);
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
  } else if (kind === "hair" && shapes[0].style === undefined) {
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
  if (head) mesh.userData.people = shapes.map((s) => s.person);
  shapes.forEach(({ matrix, color }, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, new T.Color(color));
  });
  return mesh;
}

function surfaceKind(shape: Shape, detail: boolean) {
  return detail || shape.surface === "head" || shape.surface === "hair"
    ? shape.surface
    : undefined;
}

export function batches(shapes: Shape[], detail: boolean) {
  const groups = new Map<Shape["surface"] | number, Shape[]>();
  for (const shape of shapes) {
    const kind = shape.style ?? surfaceKind(shape, detail);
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

export function updateFaces(root: T.Object3D, reactions: Reactions) {
  root.traverse((mesh) => {
    const ids: number[] | undefined = mesh.userData.people;
    if (!ids || !(mesh instanceof T.InstancedMesh)) return;
    const tile = mesh.geometry.getAttribute("tile");
    if (!tile) return;
    let changed = false;
    for (const [i, id] of ids.entries()) {
      const value = faces.indexOf(reactions.face(id));
      if (tile.getX(i) === value) continue;
      tile.setX(i, value);
      changed = true;
    }
    if (changed) tile.needsUpdate = true;
  });
}
