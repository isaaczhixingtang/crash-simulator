import type { Case } from "./history";
import {
  attachLayer,
  makeLayer,
  type Livery,
  type LiveryLayer,
  type PaintLayer,
} from "./livery";
import { markings } from "./markings";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { fractureAttributes, fractureProfile, jointFrame, markFracture } from "./fracture";
import { aircraftCollision } from "./aircraft-collision";
import {
  aircraftMaterial,
  paintGeometry,
  surface,
  surfaceNormal,
  type Finish,
} from "./aircraft-surfaces";
export const V = T.Vector3;
const rows: [
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  string,
  number,
][] = [
  ["Boeing 737-800", 39.5, 35.8, 3.76, 2, 68, 242, "Commercial", 0.25],
  ["Airbus A320neo", 37.6, 35.8, 3.95, 2, 65, 235, "Commercial", 0.22],
  ["Boeing 747-400", 70.7, 64.4, 6.5, 4, 76, 260, "Commercial", 0.31],
  ["Airbus A380-800", 72.7, 79.8, 7.7, 4, 74, 255, "Commercial", 0.29],
  ["Boeing 787-9", 62.8, 60, 5.8, 2, 72, 255, "Commercial", 0.32],
  ["Airbus A350-900", 66.8, 64.8, 5.96, 2, 70, 258, "Commercial", 0.34],
  ["Embraer E190", 36.2, 28.7, 3, 2, 60, 230, "Commercial", 0.21],
  ["Concorde", 61.7, 25.6, 2.9, 4, 95, 600, "Commercial", 0.64],
  ["F-16 Fighting Falcon", 15, 10, 1.7, 1, 66, 520, "Military", 0.36],
  ["F-15 Eagle", 19.4, 13, 2, 2, 71, 620, "Military", 0.39],
  ["F-22 Raptor", 18.9, 13.6, 2.2, 2, 65, 550, "Military", 0.44],
  ["F/A-18 Hornet", 17, 12.3, 1.8, 2, 59, 480, "Military", 0.32],
  ["A-10 Thunderbolt II", 16.3, 17.5, 1.65, 2, 52, 195, "Military", 0.035],
  ["C-130 Hercules", 29.8, 40.4, 4.1, 4, 53, 165, "Cargo", 0.045],
  ["C-17 Globemaster III", 53, 51.8, 6.9, 4, 65, 230, "Cargo", 0.24],
  ["Antonov An-225", 84, 88.4, 6.4, 6, 80, 230, "Cargo", 0.28],
  ["Boeing 777F", 63.7, 64.8, 6.2, 2, 73, 250, "Cargo", 0.31],
  ["Cessna 172", 8.28, 11, 1.13, 1, 24, 62, "Private", 0.015],
  ["Piper PA-28", 7.3, 10.8, 1.16, 1, 26, 68, "Private", 0.02],
  ["Gulfstream G650", 30.4, 30.4, 2.57, 2, 57, 265, "Private", 0.33],
  ["Learjet 75", 17.7, 14, 1.56, 2, 50, 225, "Private", 0.2],
  ["Beechcraft King Air", 13.4, 16.6, 1.65, 2, 39, 150, "Private", 0.06],
  ["McDonnell Douglas DC-10", 55.5, 50.4, 6.02, 3, 73, 253, "Commercial", 0.31],
  ["McDonnell Douglas MD-11", 61.2, 51.7, 6.02, 3, 77, 263, "Commercial", 0.32],
  ["Lockheed L-1011 TriStar", 54.2, 47.3, 5.97, 3, 70, 249, "Commercial", 0.29],
  ["Boeing 727", 46.7, 32.9, 3.76, 3, 67, 247, "Commercial", 0.34],
  ["Ilyushin Il-62", 53.12, 43.2, 3.75, 4, 72, 250, "Commercial", 0.35],
  ["Ilyushin Il-76", 46.59, 50.5, 4.8, 4, 67, 235, "Cargo", 0.33],
];
export const fleet = rows.map(
  ([name, l, w, d, n, stall, max, type, sweep], id) => ({
    id,
    name,
    l,
    w,
    r: d / 2,
    groundHeight: (d / 2) * (id === 27 ? 1.58 : 2.7),
    n,
    stall,
    max,
    type,
    sweep,
  }),
);
export type Plane = (typeof fleet)[number];
export function batch(root: T.Group, aircraft = false) {
  const gs: T.BufferGeometry[] = [];
  root.updateMatrixWorld();
  root.traverse((m) => {
    if (m instanceof T.Mesh) {
      const g =
        !aircraft && m.geometry.index
          ? m.geometry.toNonIndexed()
          : m.geometry.clone();
      g.deleteAttribute("uv");
      g.applyMatrix4(m.matrixWorld);
      const c = m.material.color,
        a = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
      g.setAttribute("color", new T.BufferAttribute(a, 3));
      if (aircraft) {
        for (const name of fractureAttributes)
          if (!g.hasAttribute(name))
            g.setAttribute(
              name,
              new T.BufferAttribute(new Float32Array((a.length / 3) * 4), 4),
            );
      }
      gs.push(g);
      m.geometry.dispose();
      m.material.dispose();
    }
  });
  const geo = mergeGeometries(gs)!;
  const mesh = new T.Mesh(
    geo,
    aircraft
      ? aircraftMaterial()
      : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
  );
  gs.forEach((g) => g.dispose());
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
export function builder(group: T.Group) {
  function put(
    g: T.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
    finish?: Finish,
  ) {
    const m = new T.Mesh(
      finish ? paintGeometry(g, finish) : g,
      new T.MeshBasicMaterial({ color: c }),
    );
    m.position.set(x, y, z);
    group.add(m);
    return m;
  }
  function box(
    c: number,
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    d: number,
    finish?: Finish,
  ) {
    return put(new T.BoxGeometry(a, b, d), c, x, y, z, finish);
  }
  function tube(
    c: number,
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    d: number,
    k = 32,
    finish?: Finish,
  ) {
    const m = put(new T.CylinderGeometry(b, a, d, k), c, x, y, z, finish);
    m.rotation.x = Math.PI / 2;
    return m;
  }
  return { box, tube, put };
}
const factoryPaint = [
  [0xe8edf1, 0x234480, 0xbc843d],
  [0xe5eeed, 0x236560, 0x8fc3ac],
  [0xf0eee7, 0x8b302b, 0xcca150],
  [0xebedf3, 0x263d70, 0x76a2c1],
  [0xe9edf2, 0x24617f, 0x538fb9],
  [0xeae6ec, 0x584568, 0xa088a6],
  [0xe6eeef, 0x1f706d, 0x6bb5a8],
  [0xf0eee9, 0x263e67, 0xa82e37],
  [0x848b90, 0x626b71, 0x424b50],
  [0x9ba1a7, 0x707c86, 0x505861],
  [0x828d97, 0x65737d, 0x444e57],
  [0x9fa7a7, 0x666e73, 0x434e57],
  [0x8c9287, 0x666f62, 0x4d554c],
  [0x838a7c, 0x656c63, 0x434d4b],
  [0x8b959f, 0x69757f, 0x515c5f],
  [0xe6eced, 0x2f68a4, 0xc7a843],
  [0xece9e2, 0x875b34, 0xc69553],
  [0xeee9db, 0x7b3335, 0xc2a26a],
  [0xf1eee5, 0x3f665c, 0x9aac8b],
  [0xf4f1e8, 0x253848, 0x9f885e],
  [0xe7edf1, 0x283e64, 0x9babb7],
  [0xece6d9, 0x563d37, 0xb48b59],
  [0xf3f4ef, 0x164b89, 0xef7338],
  [0xf5f2ee, 0x462569, 0xf18c2f],
  [0xf1ede6, 0x007e85, 0xd6ad62],
  [0xeceff2, 0xa52b38, 0x243865],
  [0xf6f4ea, 0x145098, 0xd23e32],
  [0xe2e7eb, 0xa2afba, 0x516573],
];

export function factoryLivery(id: number): Livery {
  const [base, primary, accent] = factoryPaint[id].map(
    (color) => `#${color.toString(16).padStart(6, "0")}`,
  );
  return { base, primary, accent, pattern: "Factory", strokes: [] };
}

export function model(p: Plane, livery?: Case, custom?: Livery) {
  const { l, w, r, n, id, sweep } = p,
    jet = p.type === "Military" && id !== 12,
    prop = [13, 17, 18, 21].includes(id),
    small = id === 17 || id === 18,
    il76 = id === 27,
    high = il76 || [13, 14, 15, 17].includes(id),
    il62 = id === 26,
    rear = il62 || [12, 19, 20, 25].includes(id),
    delta = id === 7;
  const [white, blue, accent] =
    livery?.paint ??
    (custom
      ? [custom.base, custom.primary, custom.accent].map((color) =>
          parseInt(color.slice(1), 16),
        )
      : factoryPaint[id]);
  const layers = new Map<PaintLayer, LiveryLayer>();
  function layer(key: PaintLayer) {
    if (!custom || livery) return;
    const entry = layers.get(key) ?? makeLayer(custom, key, id);
    if (entry) layers.set(key, entry);
    return entry;
  }
  const dark = 0x182c3a,
    metal = 0x98a4aa;
  const parts = [] as {
    mesh: ReturnType<typeof batch>;
    home: T.Vector3;
    kind: string;
    parent: number;
    side: number;
    radius: number;
    size: T.Vector3;
    intact: T.BufferGeometry;
    skin: T.BufferGeometry;
    fractureNeighbors: readonly number[];
    frames: (() => T.InstancedMesh)[];
    fractureMask: number;
    cohesion: number;
    hp: number;
    vel: T.Vector3;
    spin: T.Vector3;
    loose: boolean;
    heat: number;
    rotor?: T.Mesh;
    outerTire?: {
      center: T.Vector3;
      radius: number;
      start: number;
      end: number;
    };
  }[];
  let frames: (() => T.InstancedMesh)[] = [];
  let group = new T.Group();
  function finish(
    kind: string,
    parent: number,
    side = 0,
    fractureNeighbors: readonly number[] = [],
    partPivot?: number[],
    rotor?: T.Mesh,
  ) {
    // Trijets share the transport layout, with an extra tail engine before the gear.
    const slot = parts.length;
    const mesh = batch(group, true);
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox!;
    const size = bounds.getSize(new V());
    // Use the finished Il-76 meshes for collision centers except at explicit engine and gear pivots.
    const [x, y, z, radius] =
      partPivot ??
      (il76
        ? [
            ...bounds.getCenter(new V()).toArray(),
            Math.min(size.x, size.y, size.z) / 2,
          ]
        : n === 3
          ? aircraftCollision[0][kind === "gear" ? slot - 1 : slot].map(
              (v, i) =>
                v *
                (i === 2
                  ? l / 39.5
                  : i === 0 && kind !== "gear"
                    ? w / 35.8
                    : r / 1.88),
            )
          : aircraftCollision[id][slot]);
    const home = new V(x, y, z);
    mesh.geometry.translate(-x, -y, -z);
    mesh.position.copy(home);
    if (rotor) {
      rotor.position.sub(home);
      mesh.add(rotor);
    }
    if (livery && parts.length === 2)
      markings(livery, false, mesh, (u, v, side) =>
        skin(side * (1.31 - 0.44 * v), -0.316 + 0.182 * u, 0.016),
      );
    parts.push({
      mesh,
      home,
      kind,
      parent,
      side,
      radius,
      size,
      intact: mesh.geometry,
      skin: mesh.geometry,
      fractureNeighbors,
      frames,
      fractureMask: 0,
      cohesion: 0,
      hp: 1,
      vel: new V(),
      spin: new V(),
      loose: false,
      heat: 0,
      rotor,
    });
    frames = [];
    group = new T.Group();
    return parts.length - 1;
  }
  const tools = () => {
    const { put, box, tube } = builder(group);
    const skin =
      p.type === "Military" || il76 || id === 13 || id === 14
        ? "matte"
        : "paint";
    return {
      put: (
        g: T.BufferGeometry,
        c: number,
        x = 0,
        y = 0,
        z = 0,
        finish: Finish = skin,
      ) => put(g, c, x, y, z, finish),
      box: (
        c: number,
        x: number,
        y: number,
        z: number,
        a: number,
        b: number,
        d: number,
        finish: Finish = skin,
      ) => box(c, x, y, z, a, b, d, finish),
      tube: (
        c: number,
        x: number,
        y: number,
        z: number,
        a: number,
        b: number,
        d: number,
        k = 32,
        finish: Finish = skin,
      ) => tube(c, x, y, z, a, b, d, k, finish),
    };
  };
  const sections = [
    [-0.13, 0.14],
    [-0.5, -0.32],
    [-0.32, -0.13],
    [0.14, 0.33],
    [0.33, 0.5],
  ];
  const smooth = (t: number) => {
    const v = T.MathUtils.clamp(t, 0, 1);
    return v * v * (3 - 2 * v);
  };
  const transport = il76 || [13, 14, 15].includes(id);
  const airliner = !delta && !jet && !small && id !== 21 && id !== 12;
  const noseStart = delta ? -0.24 : small || id === 21 ? -0.39 : -0.36;
  const tailStart = delta ? 0.38 : transport ? 0.23 : 0.29;
  function profile(t: number) {
    if (t < noseStart) {
      const u = T.MathUtils.clamp((t + 0.5) / (noseStart + 0.5), 0, 1);
      return Math.max(
        0.004,
        Math.sqrt(1 - (1 - u) ** (delta || jet ? 1.3 : 2)),
      );
    }
    if (t < tailStart) return 1;
    const u = T.MathUtils.clamp((t - tailStart) / (0.5 - tailStart), 0, 1);
    return Math.max(
      0.022,
      1 - (jet ? 0.77 : 0.978) * u * smooth(1.25 * u + 0.32),
    );
  }
  function skin(theta: number, t: number, lift = 0) {
    const pr = profile(t),
      top = Math.cos(theta);
    const hump =
      id === 2
        ? 0.58 * smooth((t + 0.475) / 0.082) * (1 - smooth((t + 0.29) / 0.152))
        : 0;
    const canopy = jet
      ? 0.68 * smooth((t + 0.458) / 0.093) * (1 - smooth((t + 0.361) / 0.118))
      : 0;
    const tailLift =
      smooth((t - tailStart) / (0.5 - tailStart)) * (transport ? 0.92 : 0.43);
    const noseDroop = delta
      ? -0.62 * (1 - smooth((t + 0.5) / 0.147))
      : airliner
        ? -(id === 2 ? 0.14 : transport ? 0.17 : 0.24) *
          smooth((t + 0.5) / 0.047) *
          Math.max(0, top) *
          (1 - smooth((t + 0.5) / 0.117))
        : 0;
    const bodyHeight = jet ? 0.74 : delta ? 0.86 : small ? 0.91 : 1;
    return new V(
      Math.sin(theta) * r * (pr + lift) * (jet ? 0.91 : 1),
      r *
        (top * (pr + lift) * bodyHeight +
          Math.max(0, top) ** 4 * (canopy + hump) +
          tailLift +
          noseDroop),
      t * l,
    );
  }
  for (const [i, [a, b]] of sections.entries()) {
    const { put } = tools();
    const neighbors = [
      sections.findIndex(([, end]) => end === a),
      sections.findIndex(([start]) => start === b),
    ];
    const seam = (end: number, angle: number, t: number, radial?: number) => {
      const joint = end === 0 ? a : b;
      const tooth = fractureProfile(angle, joint * 27);
      const radius = r * profile(joint);
      const depth = radius * (0.04 + 0.71 * tooth);
      const ring = 1 - 0.18 * tooth + 0.04 * Math.cos(7 * angle);
      const direction = end === 0 ? 1 : -1;
      const weight =
        radial ?? Math.max(0, 1 - (Math.abs(t - joint) * l) / (1.5 * radius));
      const inset =
        radial === undefined
          ? depth
          : T.MathUtils.lerp(radius * 0.76, depth, Math.max(0, radial * 3 - 2));
      return new T.Vector4(
        Math.sin(angle) * radius * (ring - 1) * weight,
        Math.cos(angle) * radius * (ring - 1) * weight * (jet ? 0.74 : 1),
        direction * inset * (radial === undefined ? weight : 1),
        radial === undefined ? 0 : 0.026 + radial ** 2 * (0.18 - 0.12 * tooth),
      );
    };
    const shell = (u: number, v: number) =>
      skin(u * Math.PI * 2, T.MathUtils.lerp(a, b, v));
    const rows = Math.ceil((b - a) * 155);
    const shellGeometry = surface(shell, 56, rows, false, (u, v) =>
      surfaceNormal(shell, u, v),
    );
    for (const [end, neighbor] of neighbors.entries()) {
      if (neighbor < 0) continue;
      markFracture(shellGeometry, end, 56, rows, (u, v) =>
        seam(end, u * Math.PI * 2, T.MathUtils.lerp(a, b, v)),
      );
    }
    put(shellGeometry, white);

    for (const [end, t] of [a, b].entries()) {
      const exposed = neighbors[end] >= 0;
      const columns = exposed ? 56 : 40;
      const rows = exposed ? 3 : 1;
      const cap = (u: number, v: number) => {
        const center = skin(0, t).add(skin(Math.PI, t)).multiplyScalar(0.5);
        return center.lerp(skin(u * Math.PI * 2, t), v);
      };
      const direction = end === 0 ? -1 : 1;
      const geometry = surface(
        cap,
        columns,
        rows,
        direction > 0,
        () => new V(0, 0, direction),
      );
      if (exposed)
        markFracture(geometry, end, columns, rows, (u, v) =>
          seam(end, u * Math.PI * 2, t, v),
        );
      if (exposed) {
        const rim = Array.from({ length: 24 }, (_, i) => cap(i / 24, 1));
        const inward = new V(0, 0, -direction * r * profile(t));
        frames[end] = () => jointFrame(rim, inward, false);
      }
      put(geometry, exposed ? 0x6d7475 : white, 0, 0, 0, "lining");
    }

    // Project markings onto the same loft as the skin, clipping at breakaway seams.
    function panel(
      start: number,
      end: number,
      angle: (u: number, v: number) => number,
      color: number,
      lift = 0.004,
      finish: Finish = "paint",
      columns = 8,
      rows = 5,
      side = 1,
    ) {
      const from = Math.max(start, a),
        to = Math.min(end, b);
      if (to <= from) return;
      const point = (u: number, v: number) => {
        const t = T.MathUtils.lerp(from, to, v);
        return skin(side * angle(u, (t - start) / (end - start)), t, lift);
      };
      const geometry = surface(point, columns, rows, side < 0, (u, v) =>
        surfaceNormal(point, u, v).multiplyScalar(side),
      );
      for (const [index, neighbor] of neighbors.entries()) {
        if (neighbor < 0) continue;
        markFracture(geometry, index, columns, rows, (u, v) => {
          const t = T.MathUtils.lerp(from, to, v);
          return seam(index, side * angle(u, (t - start) / (end - start)), t);
        });
      }
      put(geometry, color, 0, 0, 0, finish);
    }
    for (const side of [-1, 1]) {
      const band = (lo: number, hi: number) => (u: number) =>
        T.MathUtils.lerp(lo, hi, u);
      const glazing = (
        start: number,
        end: number,
        center: number,
        half: number,
        rake = 0,
        tint = dark,
      ) => {
        const outline = (u: number, v: number) =>
          center +
          rake * (v - 0.5) +
          (2 * u - 1) *
            half *
            (0.67 + 0.33 * Math.max(0, Math.sin(Math.PI * v)) ** 0.4);
        panel(start, end, outline, 0x465563, 0.009, "steel", 4, 6, side);
        panel(
          start + 0.0008,
          end - 0.0008,
          (u, v) => outline(0.07 + 0.86 * u, 0.04 + 0.92 * v),
          tint,
          0.016,
          "glass",
          4,
          6,
          side,
        );
      };
      if (jet) {
        const gold = id === 10 || id === 8;
        glazing(
          -0.415,
          id === 9 ? -0.276 : -0.294,
          0.34,
          0.34,
          0.02,
          gold ? 0x514538 : 0x1c3442,
        );
        panel(-0.32, -0.317, band(0, 0.71), white, 0.024, "matte", 10, 1, side);
      } else if (small || id === 21) {
        glazing(-0.401, -0.305, 0.48, 0.46, 0.24);
        glazing(-0.3, -0.228, 1.02, 0.31, 0.05);
        glazing(-0.22, -0.143, 1.02, 0.32);
        if (id === 21) glazing(-0.131, -0.086, 1.14, 0.18);
      } else if (!airliner) {
        const t = delta ? -0.306 : -0.421;
        glazing(t, t + 0.027, 0.63, 0.245, 0.13);
        glazing(t + 0.028, t + 0.057, 0.84, 0.195, 0.08);
        if (delta) glazing(t + 0.058, t + 0.079, 0.92, 0.13, 0.025);
      } else if (i === 1) {
        // Each post runs from sill to roof in (angle, longitudinal station).
        // Sweep the front pair back from a narrow center post onto the cheeks.
        const raised = id === 2;
        const mask = id === 5;
        const modern = mask || id === 4;
        const posts = raised
          ? [
              [0, -0.433, 0, -0.415],
              [0.48, -0.42, 0.39, -0.403],
              [0.65, -0.397, 0.49, -0.389],
              [0.72, -0.377, 0.54, -0.377],
            ]
          : [
              [0, -0.463, 0, -0.438],
              [1.02, -0.441, 0.72, -0.419],
              [1.23, -0.407, 0.92, -0.398],
              [modern ? 1.2 : 1.28, -0.38, 1.01, -0.383],
            ];
        const lerp = T.MathUtils.lerp;
        for (let pane = 0; pane < 3; pane++) {
          const left = posts[pane],
            right = posts[pane + 1];
          const layer = (
            inset: number,
            lift: number,
            tint: number,
            finish: Finish,
          ) => {
            const point = (u: number, v: number) => {
              const y = lerp(inset, 1 - inset, v);
              const bevel = (modern ? 0.09 : 0.035) * (2 * v - 1) ** 8;
              const edge = inset * 0.65 + bevel;
              const x = lerp(pane === 0 ? inset * 0.45 : edge, 1 - edge, u);
              const at = (k: number) => lerp(left[k], right[k], x);
              return skin(
                side * lerp(at(0), at(2), y),
                lerp(at(1), at(3), y) -
                  (pane === 0 ? (raised ? 0.013 : 0.025) * x * (1 - x) : 0),
                lift,
              );
            };
            put(
              surface(point, 12, 8, side < 0, (u, v) =>
                surfaceNormal(point, u, v).multiplyScalar(side),
              ),
              tint,
              0,
              0,
              0,
              finish,
            );
          };
          layer(0, 0.008, mask ? 0x101923 : white, "paint");
          layer(mask ? 0 : 0.04, 0.014, 0x15202b, "steel");
          layer(
            0.092,
            0.021,
            pane ? 0x122738 : modern ? 0x164056 : 0x173446,
            "glass",
          );
        }
      }

      if (il76 && i === 1) {
        // Framed navigator windows wrap around the underside of the radome.
        panel(
          -0.5,
          -0.492,
          band(0, Math.PI),
          blue,
          0.012,
          "matte",
          24,
          8,
          side,
        );
        for (let row = 0; row < 2; row++) {
          const start = -0.491 + row * 0.021;
          for (let pane = 0; pane < 4; pane++) {
            const angle = Math.PI - (pane + 0.5) * 0.35;
            glazing(start, start + 0.02, angle, 0.17, -0.035 * pane);
          }
        }
      }
      if (il76 && i === 0) {
        const fairing = put(
          new T.SphereGeometry(1, 24, 16),
          blue,
          side * r * 0.91,
          -r * 0.61,
          l * 0.025,
        );
        fairing.scale.set(r * 0.47, r * 0.42, l * 0.114);
      }
      if (!jet && id !== 12) {
        const militaryCargo = il76 || id === 13 || id === 14;
        if (!militaryCargo && (!custom || custom.pattern === "Factory")) {
          const width = small || id === 21 ? 0.3 : delta ? 0.081 : 0.52;
          const end = small ? 0.35 : 0.43;
          panel(
            -0.45,
            end,
            band(1.77, 1.77 + width),
            blue,
            0.007,
            "paint",
            12,
            34,
            side,
          );
          panel(
            -0.435,
            end - 0.01,
            band(1.81 + width, 1.845 + width),
            accent,
            0.008,
            "paint",
            3,
            34,
            side,
          );
        }
        if (!small && p.type !== "Cargo" && id !== 21) {
          const stride =
            (r * (rear && p.type !== "Commercial" ? 0.65 : 0.34)) / l;
          const decks = id === 3 ? [1.43, 0.97] : [1.43];
          for (const deck of decks)
            for (
              let t = delta ? -0.21 : -0.32;
              t < (rear ? 0.19 : 0.29);
              t += stride
            ) {
              if (
                [-0.325, -0.12, 0.11, 0.292].some(
                  (door) => Math.abs(t - door) < stride * 0.75,
                )
              )
                continue;
              const windowAngle = (u: number, v: number) =>
                deck +
                (u - 0.5) *
                  (rear ? 0.23 : 0.205) *
                  (0.76 + 0.24 * Math.sin(Math.PI * v));
              panel(
                t,
                t + stride * (rear ? 0.5 : 0.46),
                windowAngle,
                dark,
                0.012,
                "glass",
                3,
                3,
                side,
              );
            }
          if (id === 2)
            for (let t = -0.34; t < -0.191; t += stride)
              panel(
                t,
                t + stride * 0.47,
                band(0.68, 0.81),
                dark,
                0.014,
                "glass",
                3,
                3,
                side,
              );
        }
        const doors = small
          ? [[-0.299, -0.15, 0.67, 2.16]]
          : p.type === "Cargo"
            ? [
                [-0.308, -0.28, 1.16, 1.99],
                [
                  id === 16 ? 0.12 : 0.24,
                  id === 16 ? 0.226 : 0.326,
                  1.07,
                  2.43,
                ],
              ]
            : (rear || delta
                ? [-0.193, 0.249]
                : [-0.325, -0.12, 0.11, 0.292]
              ).map((t) => [t - 0.008, t + 0.008, 1.12, 1.99]);
        for (const [t0, t1, lo, hi] of doors) {
          const edge = 0.0009;
          const line = 0x838f95;
          panel(t0, t0 + edge, band(lo, hi), line, 0.012, "matte", 6, 1, side);
          panel(t1 - edge, t1, band(lo, hi), line, 0.012, "matte", 6, 1, side);
          panel(t0, t1, band(lo, lo + 0.021), line, 0.012, "matte", 1, 8, side);
          panel(t0, t1, band(hi - 0.021, hi), line, 0.012, "matte", 1, 8, side);
          panel(
            t0 + edge * 2,
            t0 + edge * 5,
            band(1.64, 1.685),
            0x414c53,
            0.014,
            "alloy",
            2,
            2,
            side,
          );
        }
      }
      if (jet || id === 12 || transport) {
        panel(
          -0.08,
          0.285,
          band(1.86, 1.905),
          0x667178,
          0.007,
          "matte",
          2,
          24,
          side,
        );
        panel(
          0.246,
          0.251,
          band(0.5, 2.29),
          0x657078,
          0.009,
          "matte",
          10,
          2,
          side,
        );
      }
      if (transport)
        panel(
          0.337,
          0.465,
          band(2.4, Math.PI),
          0x64727b,
          0.009,
          "matte",
          8,
          14,
          side,
        );
    }
    const body = finish(
      i === 0 ? "core" : i === 1 ? "nose" : i === 4 ? "tail" : "hull",
      [-1, 2, 0, 0, 3][i],
      0,
      neighbors,
    );
    const paint = layer("body");
    if (paint) {
      attachLayer(paint, parts[body].mesh, shellGeometry, 56, rows, (u, v) => [
        0.5 + T.MathUtils.lerp(a, b, v),
        u,
      ]);
    }
  }
  type Station = [
    x: number,
    y: number,
    z: number,
    chord: number,
    thickness: number,
  ];
  function foil(
    station: (f: number) => Station,
    from: number,
    to: number,
    color: number,
    side: number,
    vertical = false,
    panels: [number, number, number][] = [],
    neighbors: readonly number[] = [],
  ) {
    const { put } = tools();
    const reverse = !vertical && side > 0;
    const shape = (theta: number, span: number, offset = 0) => {
      const [x, y, z, chord, depth] = station(span);
      const chordPosition = (1 - Math.cos(theta)) * 0.5;
      const thickness = Math.sin(theta) * (0.96 - 0.69 * chordPosition) * depth;
      return new V(
        x + (vertical ? thickness + offset : 0),
        y + (vertical ? 0 : thickness + offset),
        z + (chordPosition - 0.5) * chord,
      );
    };
    const spanAxis = vertical ? 1 : 0;
    const spanLength = Math.abs(
      station(to)[spanAxis] - station(from)[spanAxis],
    );
    const seam = (
      end: number,
      theta: number,
      span: number,
      radial?: number,
    ) => {
      const f = end === 0 ? from : to;
      const [, , , chord, depth] = station(f);
      const tooth = fractureProfile(theta, 2 + 6 * f + side);
      const scale = Math.min(chord, spanLength * 1.34);
      const bite = scale * (0.028 + 0.29 * tooth);
      const direction = (end === 0 ? 1 : -1) * (vertical ? 1 : side);
      const weight =
        radial ??
        Math.max(
          0,
          1 - (Math.abs(span - f) * spanLength) / ((to - from) * scale * 0.63),
        );
      const inset =
        radial === undefined
          ? bite
          : T.MathUtils.lerp(scale * 0.37, bite, Math.max(0, radial * 3 - 2));
      const axial = direction * inset * (radial === undefined ? weight : 1);
      const pinch = -Math.sin(theta) * depth * (0.05 + 0.33 * tooth) * weight;
      return new T.Vector4(
        vertical ? pinch : axial,
        vertical ? axial : pinch,
        -Math.cos(theta) * chord * (0.022 - 0.071 * tooth) * weight,
        radial === undefined ? 0 : 0.035 + radial ** 2 * (0.24 - 0.13 * tooth),
      );
    };
    function skinGeometry(
      angle: (u: number) => number,
      span: (v: number) => number,
      columns: number,
      offset = 0,
    ) {
      const point = (u: number, v: number) => shape(angle(u), span(v), offset);
      const geometry = surface(point, columns, 14, reverse, (u, v) =>
        surfaceNormal(point, u, v).multiplyScalar(reverse ? -1 : 1),
      );
      for (const [end, neighbor] of neighbors.entries())
        if (neighbor >= 0)
          markFracture(geometry, end, columns, 14, (u, v) =>
            seam(end, angle(u), span(v)),
          );
      return geometry;
    }
    const span = (v: number) => T.MathUtils.lerp(from, to, v);
    const shell = skinGeometry((u) => u * Math.PI * 2, span, 40);
    put(shell, color);
    for (const [end, f] of [from, to].entries()) {
      const [x, y, z] = station(f);
      const center = new V(x, y, z);
      const cap = (u: number, v: number) =>
        center.clone().lerp(shape(u * Math.PI * 2, f), v);
      const positive = end === 0 ? -1 : 1;
      const facing = new V(
        vertical ? 0 : side * positive,
        vertical ? positive : 0,
        0,
      );
      const exposed = neighbors[end] >= 0;
      const rows = exposed ? 3 : 1;
      const geometry = surface(
        cap,
        40,
        rows,
        vertical ? positive > 0 : side * positive < 0,
        () => facing,
      );
      if (exposed)
        markFracture(geometry, end, 40, rows, (u, v) =>
          seam(end, u * Math.PI * 2, f, v),
        );
      if (exposed) {
        const rim = Array.from({ length: 24 }, (_, i) => cap(i / 24, 1));
        const inward = facing.clone().multiplyScalar(-Math.min(station(f)[3], spanLength * 1.34) * 0.45);
        frames[end] = () => jointFrame(rim, inward, true);
      }
      put(geometry, f === 1 ? color : 0x79848b, 0, 0, 0, "matte");
    }
    for (const [lo, hi, color] of panels) {
      put(
        skinGeometry(
          (u) => Math.PI * T.MathUtils.lerp(lo, hi, u),
          span,
          5,
          r * 0.004,
        ),
        color,
        0,
        0,
        0,
        "matte",
      );
    }
    // Narrow hinge seam on the upper surface of the main and tail planes.
    if (!vertical)
      put(
        skinGeometry(
          (u) => Math.PI * (0.694 + u * 0.009),
          (v) =>
            T.MathUtils.lerp(
              from + (to - from) * 0.025,
              to - (to - from) * 0.02,
              v,
            ),
          1,
          r * 0.005,
        ),
        0x7e8991,
        0,
        0,
        0,
        "matte",
      );
    return shell;
  }
  const wy = il76 ? 0.92 * r : high ? 0.7 * r : jet ? 0 : -0.55 * r;
  const pos = (f: number) =>
    l * ((delta ? 0.017 : -0.035) + sweep * f * (delta ? 0.74 : 0.62));
  const chord = (f: number) => {
    if (id === 17)
      return l * (0.185 - 0.038 * f - 0.055 * smooth((f - 0.83) / 0.17));
    if (id === 18)
      return l * (0.192 - 0.043 * f - 0.089 * smooth((f - 0.77) / 0.23));
    if (id === 12 || id === 13)
      return l * (0.24 - 0.058 * f - 0.109 * smooth((f - 0.44) / 0.56));
    return (
      l *
      ((delta ? 0.64 : jet ? 0.43 : small ? 0.22 : 0.207) * (1 - f) +
        (delta ? 0.026 : id === 12 ? 0.072 : 0.041) * f)
    );
  };
  const tipForm = [0, 1, 2, 3, 5, 6, 19, 20, 23].includes(id);
  const rake = [4, 16].includes(id);
  const dihedral = (f: number) =>
    r *
    f *
    (il76
      ? -0.72
      : id === 4
        ? 1.48
        : transport
          ? -0.29
          : id === 12
            ? 0.46
            : 0.78);
  for (const s of [-1, 1]) {
    let parent = 0;
    const wing = (f: number): Station => {
      const outer = smooth((f - 0.67) / 0.33);
      return [
        (s * w * f) / 2,
        wy + dihedral(f) + (id === 4 ? r * 0.58 * outer : 0),
        pos(f) + (rake ? r * 0.94 * outer : 0),
        chord(f),
        r * (0.47 * (1 - f) + 0.065 * f),
      ];
    };
    for (let j = 0; j < 3; j++) {
      const neighbors = [parent, j < 2 ? parts.length + 1 : -1];
      const wingSkin = foil(
        wing,
        j / 3,
        (j + 1) / 3,
        white,
        s,
        false,
        [[0.72, 0.965, jet ? 0x7a858c : 0xaab6bd]],
        neighbors,
      );
      if (j === 2) {
        const [x, y, z, c] = wing(1);
        if (tipForm) {
          const height =
            r * ([0, 5, 19, 20].includes(id) ? 1.35 : id === 3 ? 0.47 : 0.85);
          foil(
            (f) => [
              x + s * r * 0.33 * f,
              y + height * f,
              z + r * 0.73 * f,
              c * (0.9 - 0.76 * f),
              r * (0.11 - 0.07 * f),
            ],
            0,
            1,
            blue,
            s,
            true,
          );
          if (id === 1 || id === 3 || id === 23)
            foil(
              (f) => [
                x + s * r * 0.13 * f,
                y - height * (1 - f) * 0.56,
                z + r * 0.4 * (1 - f),
                c * (0.28 + 0.56 * f),
                r * (0.042 + 0.05 * f),
              ],
              0,
              1,
              blue,
              s,
              true,
            );
        }
        tools().put(
          new T.SphereGeometry(0.076 * r, 10, 8),
          s < 0 ? 0xb92a26 : 0x138c57,
          x,
          y,
          z - c * 0.27,
          "glass",
        );
      }
      if (j === 0 && jet && id !== 10)
        foil(
          (f) => [
            s * (0.5 * r + 0.113 * w * f),
            wy + 0.06 * r * f,
            l * (-0.146 + 0.115 * f),
            l * (0.34 - 0.137 * f),
            r * (0.31 - 0.18 * f),
          ],
          0,
          1,
          white,
          s,
        );
      if (j === 0 && id === 17) {
        const inner = new V(s * r * 0.8, -0.56 * r, 0.02 * l);
        const outer = new V(s * w * 0.208, wy + dihedral(0.416), 0.02 * l);
        const center = inner.clone().lerp(outer, 0.5);
        const strut = tools().put(
          new T.CylinderGeometry(
            r * 0.062,
            r * 0.086,
            inner.distanceTo(outer),
            10,
          ),
          white,
          center.x,
          center.y,
          center.z,
        );
        strut.quaternion.setFromUnitVectors(
          new V(0, 1, 0),
          outer.sub(inner).normalize(),
        );
      }
      if (j < 2 && !jet && !small && !delta && id !== 12) {
        const f = (j + 0.8) / 3;
        const [x, y] = wing(f);
        const track = tools().put(
          new T.SphereGeometry(1, 14, 10),
          white,
          x,
          y - 0.105 * r,
          pos(f) + 0.39 * chord(f),
        );
        track.scale.set(r * 0.14, r * 0.15, chord(f) * 0.26);
      }
      parent = finish("wing", parent, s, neighbors);
      const paint = layer(`wing:${s}`);
      if (paint)
        attachLayer(paint, parts[parent].mesh, wingSkin, 40, 14, (u, v) => [
          u,
          (j + v) / 3,
        ]);
    }
    const twin = [9, 10, 11, 12, 15].includes(id);
    const ty = il76
      ? r * 4.49
      : il62
        ? r * 3.72
        : [14, 19, 20, 25].includes(id)
          ? r * 3.23
          : r * 0.39;
    // Concorde's split elevons share the original stabilizer damage slots.
    const stabilizerSkin = foil(
      (f) =>
        delta
          ? [
              s * w * (0.088 + 0.205 * f),
              wy + r * (0.18 + 0.32 * f),
              l * (0.333 + 0.017 * f),
              l * (0.082 - 0.039 * f),
              r * (0.145 - 0.055 * f),
            ]
          : [
              s * w * (id === 12 ? 0.235 : 0.191) * f,
              ty + r * (il76 ? -0.27 : 0.39) * f,
              l *
                ((il76 ? 0.471 : il62 ? 0.457 : id === 25 ? 0.463 : 0.393) +
                  0.073 * f),
              l * (0.128 - 0.092 * f),
              r * (0.23 - 0.164 * f),
            ],
      0,
      1,
      white,
      s,
      false,
      [[0.71, 0.97, 0xa9b3b8]],
      [4],
    );
    const stabilizer = finish("stabilizer", 4, s, [4]);
    const stabilizerPaint = layer(`stabilizer:${s}`);
    if (stabilizerPaint)
      attachLayer(
        stabilizerPaint,
        parts[stabilizer].mesh,
        stabilizerSkin,
        40,
        14,
        (u, v) => [u, v],
      );
    if (s === 1 || twin) {
      const x = twin
        ? s * w * (id === 12 ? 0.18 : id === 10 ? 0.085 : 0.115)
        : 0;
      const h =
        r *
        (il76
          ? 4.28
          : id === 25
            ? 3.42
            : n === 3
              ? 4.15
              : id === 14
                ? 3.48
                : twin
                  ? 2.33
                  : 3.45);
      const fin = (f: number): Station => [
        x + (id === 10 || id === 11 ? s * r * 1.04 * f : 0),
        r * 0.31 + h * f,
        l * ((n === 3 ? 0.417 : 0.393) + (n === 3 ? 0.08 : 0.104) * f),
        l * (n === 3 ? 0.137 - 0.082 * f : 0.178 - 0.123 * f),
        r * (0.25 - 0.191 * f),
      ];
      const finSkin = foil(fin, 0, 1, blue, s, true, [], [4]);
      if (
        !jet &&
        id !== 12 &&
        id !== 13 &&
        id !== 14 &&
        !il76 &&
        (!custom || custom.pattern !== "None")
      ) {
        for (const face of [-1, 1]) {
          for (const [fraction, color] of [
            [0.28, accent],
            [0.4, white],
          ]) {
            const stripe = (u: number, v: number) => {
              const f = fraction + 0.45 * u + 0.064 * v;
              const [x, y, z, c, thickness] = fin(f);
              const chord = 0.09 + 0.8 * u;
              return new V(
                x +
                  face *
                    (Math.sqrt(4 * chord * (1 - chord)) *
                      (0.96 - 0.69 * chord) *
                      thickness +
                      r * 0.008),
                y,
                z + (chord - 0.5) * c,
              );
            };
            tools().put(surface(stripe, 16, 2, face < 0), color);
          }
        }
      }
      const index = finish("fin", 4, s, [4]);
      const finPaint = layer(`fin:${s}`);
      if (finPaint)
        attachLayer(finPaint, parts[index].mesh, finSkin, 40, 14, (u, v) => [
          u,
          v,
        ]);
      if (livery)
        markings(livery, true, parts[index].mesh, (u, v, face) => {
          const [x, y, z, c, thickness] = fin(0.09 + 0.88 * v);
          const chord = 0.03 + 0.94 * u;
          return new V(
            x +
              face *
                (Math.sqrt(4 * chord * (1 - chord)) *
                  (0.96 - 0.69 * chord) *
                  thickness +
                  r * 0.021),
            y,
            z + (chord - 0.5) * c,
          );
        });
    }
    if (n === 1 && s === 1) continue;
    for (let k = 0; k < Math.ceil(n / 2); k++) {
      const centerline = n === 3 && k === 1;
      if (centerline && s < 0) continue;
      const duct = centerline && (id === 24 || id === 25);
      const f = il76 ? 0.32 + 0.21 * k : 0.327 + 0.237 * k;
      const x = centerline
        ? 0
        : small
          ? 0
          : jet
            ? s * (n === 1 ? 0 : 0.69 * r)
            : rear
              ? s * r * (il62 ? 1.57 + k * 1.03 : id === 12 ? 1.75 : 1.46)
              : delta
                ? s * w * (0.26 + 0.124 * k)
                : (s * w * f) / 2;
      const y = centerline
        ? r * (duct ? 1.24 : 1.96)
        : small
          ? 0
          : jet
            ? -0.28 * r
            : rear
              ? r * (id === 12 ? 0.77 : 0.36)
              : wy + dihedral(f) + r * (prop ? -0.14 : -0.78);
      const z = centerline
        ? l * (duct ? 0.354 : 0.39)
        : small
          ? -0.465 * l
          : jet
            ? 0.375 * l
            : rear
              ? (il62 ? 0.316 : id === 12 ? 0.224 : 0.29) * l
              : delta
                ? 0.193 * l
                : pos(f) - (prop ? 0.09 * l : chord(f) * 0.43 + r * 0.32);
      const a =
        r *
        (small
          ? 0.59
          : jet
            ? 0.63
            : id === 12
              ? 0.69
              : rear
                ? il62
                  ? 0.44
                  : 0.52
                : prop
                  ? 0.395
                  : n >= 4
                    ? 0.51
                    : [1, 4, 5, 16].includes(id)
                      ? 0.71
                      : 0.61);
      const parent = centerline
        ? 4
        : jet || rear
          ? 3
          : small
            ? 1
            : parts.findIndex((q) => q.side === s && q.kind === "wing") +
              Math.floor(f * 3);
      const mountNeighbors =
        !centerline && !jet && !prop && !delta && !rear ? [-1, parent] : [];
      const { put, tube } = tools();
      let rotor: T.Mesh | undefined;
      function makeRotor(start: number, cx: number, cy: number) {
        const blades = new T.Group();
        for (const child of group.children.slice(start)) blades.add(child);
        const result = batch(blades, true);
        result.geometry.translate(-cx, -cy, 0);
        result.position.set(cx, cy, 0);
        return result;
      }
      const axialScale = il62 ? 1.95 : il76 ? 1.42 : 1;
      function nacelle(
        profile: [number, number][],
        color: number,
        finish: Finish,
        offset = 0,
      ) {
        put(
          new T.LatheGeometry(
            profile.map(
              ([radial, axial]) =>
                new T.Vector2(radial * a, axial * a * axialScale),
            ),
            36,
          ),
          color,
          x,
          y,
          z + offset,
          finish,
        ).rotation.x = Math.PI / 2;
      }
      if (jet) {
        nacelle(
          [
            [0.99, -1.13],
            [1, -0.98],
            [0.94, -0.61],
            [0.92, 0.33],
            [0.8, 0.92],
            [0.72, 1.04],
            [0.59, 1.03],
            [0.56, 0.85],
            [0.55, 0.31],
          ],
          0x758088,
          "steel",
        );
        tube(
          0x262a2d,
          x,
          y,
          z + a * 0.34,
          a * 0.56,
          a * 0.56,
          a * 0.035,
          26,
          "lining",
        );
        for (let j = 0; j < 16; j++) {
          const theta = (Math.PI * 2 * j) / 16;
          const rib = put(
            new T.BoxGeometry(a * 0.053, a * 0.07, a * 1.11),
            0x525c60,
            x + Math.sin(theta) * a * 0.89,
            y + Math.cos(theta) * a * 0.89,
            z + a * 0.38,
            "alloy",
          );
          rib.rotation.set(0, 0, -theta);
          rib.rotateX(-0.17);
        }
        const ix = n === 1 ? 0 : s * r * 0.98;
        const iy = n === 1 ? -0.71 * r : -0.27 * r;
        const intakeZ = -0.155 * l;
        const intake = (u: number, v: number) => {
          const theta = -2 * Math.PI * u;
          const sin = Math.sin(theta),
            cos = Math.cos(theta);
          const power = id === 8 ? 0.77 : 0.28;
          return new V(
            ix +
              r * (0.71 - 0.08 * v) * Math.sign(sin) * Math.abs(sin) ** power,
            iy + r * (0.47 + 0.1 * v) * Math.sign(cos) * Math.abs(cos) ** power,
            intakeZ +
              l * (0.22 * v + (id === 10 || id === 11 ? cos * 0.015 : 0)),
          );
        };
        put(surface(intake, 40, 8, true), white);
        const inlet = (u: number, v: number) => {
          const p = intake(u, 0);
          return new V(
            T.MathUtils.lerp(p.x, ix, 0.97 * v),
            T.MathUtils.lerp(p.y, iy, 0.97 * v),
            p.z + r * (v < 0.13 ? v * 2.92 : 0.38 + v * 0.2),
          );
        };
        put(surface(inlet, 40, 12), 0x26323a, 0, 0, 0, "lining");
        if (id === 10) {
          const shield = put(
            new T.SphereGeometry(1, 24, 12),
            white,
            x,
            y + 0.41 * a,
            z - 1.03 * a,
          );
          shield.scale.set(1.22 * a, 0.62 * a, 2.2 * a);
        }
      } else if (prop) {
        const blades = id === 13 ? 4 : id === 21 ? 4 : 2;
        const length = a * (id === 13 ? 2.98 : small ? 2.48 : 2.83);
        nacelle(
          [
            [0.018, -1.6],
            [0.35, -1.56],
            [0.76, -1.42],
            [0.94, -1.2],
            [1, -0.6],
            [0.99, 0.45],
            [0.85, 1.32],
            [0.53, 1.83],
            [0.03, 2.05],
          ],
          white,
          small ? "paint" : "matte",
        );
        nacelle(
          [
            [0.012, -2.02],
            [0.15, -1.99],
            [0.29, -1.85],
            [0.39, -1.63],
            [0.41, -1.56],
          ],
          small ? metal : 0x7b878d,
          "alloy",
        );
        const bladeStart = group.children.length;
        for (let j = 0; j < blades; j++) {
          const theta = ((j + 0.23) * Math.PI * 2) / blades;
          const blade = (u: number, v: number) => {
            const radial = a * 0.32 + v * (length - a * 0.32);
            const width = a * (0.09 + 0.22 * Math.sin(Math.PI * v * 0.84));
            const tangential = a * 0.31 * v ** 2 + (u - 0.5) * width;
            return new V(
              x + Math.sin(theta) * radial + Math.cos(theta) * tangential,
              y + Math.cos(theta) * radial - Math.sin(theta) * tangential,
              z -
                a * (1.67 + 0.24 * v + (u - 0.5) * 0.16) -
                0.025 * a * Math.sin(Math.PI * u),
            );
          };
          for (const reverse of [false, true]) {
            put(
              surface((u, v) => blade(u, v * 0.9), 4, 10, reverse),
              0x333c43,
              0,
              0,
              0,
              "matte",
            );
            put(
              surface((u, v) => blade(u, 0.9 + v * 0.1), 4, 2, reverse),
              id === 13 ? 0xc4b575 : 0xe4dfce,
              0,
              0,
              0,
              "matte",
            );
          }
        }
        rotor = makeRotor(bladeStart, x, y);
      } else if (delta) {
        const duct = (u: number, v: number, inner = false) => {
          const theta = u * 2 * Math.PI;
          const sin = Math.sin(theta),
            cos = Math.cos(theta);
          const axial = inner ? -2.66 + v * 0.94 : -2.66 + v * 5.26;
          const taper = 1 - 0.29 * smooth((v - 0.65) / 0.35);
          const rim = a * (inner ? 0.85 : 1) * taper;
          return new V(
            x + 1.05 * rim * Math.sign(sin) * Math.abs(sin) ** 0.24,
            y + 0.91 * rim * Math.sign(cos) * Math.abs(cos) ** 0.24,
            z + a * axial,
          );
        };
        put(surface(duct, 40, 16), white);
        put(
          surface((u, v) => duct(u, v, true), 40, 5, true),
          0x38424a,
          0,
          0,
          0,
          "steel",
        );
        put(
          surface((u, v) => duct(u, 0).lerp(duct(u, 0, true), v), 40, 1, true),
          metal,
          0,
          0,
          0,
          "alloy",
        );
        const floor = tools().box(
          0x202b33,
          x,
          y,
          z - 1.72 * a,
          a * 1.78,
          a * 1.53,
          a * 0.08,
          "lining",
        );
        floor.rotation.x = 0.045;
        nacelle(
          [
            [0.7, -0.1],
            [0.68, 0.77],
            [0.57, 1.25],
            [0.47, 1.23],
            [0.43, 0.83],
          ],
          0x71808a,
          "steel",
          2.24 * a,
        );
        tube(
          0x26333d,
          x,
          y,
          z + 3.03 * a,
          a * 0.445,
          a * 0.42,
          a * 0.04,
          22,
          "lining",
        );
      } else {
        const [wx, wingY, wz, wc] = wing(f);
        const attachment = rear
          ? new V(s * r * 0.78, y * 0.57, z + a * 0.27)
          : new V(wx, wingY + r * 0.06, Math.max(z + 0.82 * a, wz - wc * 0.39));
        const casing = new V(x, y + (rear ? 0 : a * 0.68), z + a * 0.3);
        if (duct) {
          // The low inlet feeds a curved duct to the exhaust in the tail cone.
          const outlet = new V(0, r * 0.45, l * 0.51);
          const path = new T.CatmullRomCurve3([
            new V(0, y, z),
            new V(0, y * 0.93, z + a),
            new V(0, r * 0.49, l * 0.456),
            outlet,
          ]);
          put(
            new T.TubeGeometry(path, 24, a * 0.84, 32, false),
            white,
            0,
            0,
            0,
          );
          tube(
            metal,
            0,
            outlet.y,
            outlet.z,
            a * 0.85,
            a * 0.72,
            a * 0.62,
            32,
            "alloy",
          );
          tube(
            dark,
            0,
            outlet.y,
            outlet.z + a * 0.32,
            a * 0.65,
            a * 0.65,
            a * 0.03,
            32,
            "lining",
          );
        } else if (centerline) {
          // Straight-through nacelle carried above the fuselage at the fin root.
          const fairing = put(
            new T.SphereGeometry(1, 24, 16),
            blue,
            0,
            r * 1.15,
            z + a * 0.48,
          );
          fairing.scale.set(a * 0.42, r * 0.94, a * 0.94);
        } else if (rear) {
          const center = casing.clone().lerp(attachment, 0.5);
          const mount = put(
            new T.SphereGeometry(1, 18, 10),
            white,
            center.x,
            center.y,
            center.z,
          );
          mount.scale.set(
            casing.distanceTo(attachment) * 0.74,
            a * 0.27,
            a * 1.14,
          );
        } else {
          foil(
            (f) => {
              const point = casing.clone().lerp(attachment, f);
              return [
                point.x,
                point.y,
                point.z,
                a * (1.57 + 0.54 * f),
                a * (0.25 - 0.07 * f),
              ];
            },
            0,
            1,
            white,
            s,
            true,
            [],
            mountNeighbors,
          );
        }
        nacelle(
          [
            [0.998, -1.05],
            [1.03, -0.79],
            [1.05, -0.24],
            [1.026, 0.36],
            [0.96, 0.89],
            [0.82, 1.23],
            [0.77, 1.3],
          ],
          id === 12 || (!livery && custom?.airline && ["EK", "LH", "QF", "SQ", "CX", "TK"].includes(custom.airline))
            ? white
            : blue,
          "paint",
        );
        nacelle(
          [
            [0.84, -0.88],
            [0.85, -1.09],
            [0.88, -1.23],
            [0.92, -1.26],
            [0.965, -1.19],
            [0.998, -1.05],
          ],
          metal,
          "alloy",
        );
        nacelle(
          [
            [0.81, -0.28],
            [0.82, -0.61],
            [0.84, -0.88],
          ],
          0x3c4b56,
          "steel",
        );
        nacelle(
          [
            [0.77, 1.3],
            [0.65, 1.53],
            [0.55, 1.7],
            [0.49, 1.72],
            [0.45, 1.58],
            [0.42, 1.44],
          ],
          0x7f8e98,
          "steel",
        );
        tube(
          0x212c33,
          x,
          y,
          z + a * 1.44 * axialScale,
          a * 0.43,
          a * 0.42,
          a * 0.035,
          28,
          "lining",
        );
        tube(
          0x293641,
          x,
          y,
          z - a * 0.27 * axialScale,
          a * 0.817,
          a * 0.817,
          a * 0.04,
          36,
          "lining",
        );
        const bladeStart = group.children.length;
        for (let j = 0; j < 22; j++) {
          const theta = (Math.PI * 2 * j) / 22;
          const blade = (u: number, v: number) => {
            const phi = theta + 0.48 * v ** 2 + (u - 0.5) * (0.32 - 0.13 * v);
            const distance = a * (0.22 + 0.594 * v);
            return new V(
              x + Math.sin(phi) * distance,
              y + Math.cos(phi) * distance,
              z + a * axialScale * (-0.63 + 0.19 * v + 0.13 * u),
            );
          };
          put(
            surface(blade, 3, 5),
            j % 2 ? 0x586873 : 0x677883,
            0,
            0,
            0,
            "steel",
          );
        }
        rotor = makeRotor(bladeStart, x, y);
        nacelle(
          [
            [0.013, -1.02],
            [0.1, -0.98],
            [0.19, -0.88],
            [0.26, -0.73],
            [0.28, -0.28],
          ],
          0x525f68,
          "alloy",
        );
        nacelle(
          [
            [0.16, -0.869],
            [0.18, -0.854],
            [0.198, -0.845],
          ],
          0xc5ced4,
          "paint",
        );
      }
      finish(
        "engine",
        parent,
        centerline ? 0 : s,
        mountNeighbors,
        n === 3 || il76 ? [x, y, z, a] : undefined,
        rotor,
      );
    }
  }
  for (const s of [0, 1, -1]) {
    const { put } = tools();
    const x = s * r * (il76 ? 1.12 : small ? 1.79 : 1.75);
    const z = l * (s ? 0.069 : -0.32);
    const wheel =
      r * (il76 ? (s ? 0.26 : 0.23) : small ? 0.258 : s ? 0.28 : 0.238);
    const axleY = il76 ? wheel - p.groundHeight : -2.42 * r;
    const strut = (
      from: T.Vector3,
      to: T.Vector3,
      radius: number,
      color: number,
      finish: Finish,
    ) => {
      const mid = from.clone().lerp(to, 0.5);
      const m = put(
        new T.CylinderGeometry(radius, radius, from.distanceTo(to), 16),
        color,
        mid.x,
        mid.y,
        mid.z,
        finish,
      );
      m.quaternion.setFromUnitVectors(new V(0, 1, 0), from.sub(to).normalize());
    };
    const axle = new V(x, axleY, z);
    const stroke = axle.clone().add(new V(0, r * 0.43, 0));
    const mount = new V(
      small ? x * 0.35 : x,
      -r * (s ? 0.56 : 0.63),
      z + r * 0.12,
    );
    strut(mount, stroke, r * (small ? 0.055 : 0.112), metal, "steel");
    strut(stroke, axle, r * 0.071, 0xaeb9c2, "alloy");
    strut(
      new V(mount.x * 0.85, mount.y - r * 0.17, z - 0.48 * r),
      axle.clone().add(new V(0, r * 0.22, 0)),
      r * 0.033,
      0x7c8b96,
      "steel",
    );
    const bogies = s && [3, 15].includes(id) ? 3 : s && l > 45 ? 2 : 1;
    let outerTire: (typeof parts)[number]["outerTire"];
    const tires = il76 ? [-3, -1, 1, 3] : small ? [0] : [-1, 1];
    for (let j = 0; j < bogies; j++) {
      const wz = z + 0.58 * r * j;
      if (bogies > 1)
        strut(
          axle.clone(),
          new V(x, axleY - 0.022 * r, wz + 0.17 * r),
          0.09 * r,
          metal,
          "steel",
        );
      for (const b of tires) {
        const tx = x + b * (il76 ? wheel * 0.42 : r * 0.135);
        const rim = (
          profile: [number, number][],
          color: number,
          finish: Finish,
        ) => {
          const mesh = put(
            new T.LatheGeometry(
              profile.map(
                ([radial, axial]) =>
                  new T.Vector2(radial * wheel, axial * wheel),
              ),
              24,
            ),
            color,
            tx,
            axleY,
            wz,
            finish,
          );
          mesh.rotation.z = -Math.PI / 2;
          if (
            s &&
            !j &&
            (small || b === s * (il76 ? 3 : 1)) &&
            finish === "rubber"
          ) {
            // batch() concatenates the gear meshes in construction order.
            let start = 0;
            for (const child of group.children) {
              if (child === mesh) break;
              if (child instanceof T.Mesh)
                start += child.geometry.attributes.position.count;
            }
            outerTire = {
              center: mesh.position.clone(),
              radius: wheel,
              start,
              end: start + mesh.geometry.attributes.position.count,
            };
          }
        };
        rim(
          [
            [0.49, -0.32],
            [0.78, -0.38],
            [0.94, -0.29],
            [1, -0.16],
            [1, 0.16],
            [0.94, 0.29],
            [0.78, 0.38],
            [0.49, 0.32],
          ],
          0x292d30,
          "rubber",
        );
        rim(
          [
            [0.06, -0.34],
            [0.5, -0.33],
            [0.56, -0.27],
            [0.56, 0.27],
            [0.5, 0.33],
            [0.06, 0.34],
          ],
          0x99a2a8,
          "alloy",
        );
        rim(
          [
            [0.02, -0.405],
            [0.17, -0.405],
            [0.19, -0.28],
            [0.19, 0.28],
            [0.17, 0.405],
            [0.02, 0.405],
          ],
          0x515e67,
          "steel",
        );
      }
    }
    const gear =
      parts[
        finish(
          "gear",
          s ? 0 : 2,
          s,
          [],
          il76 ? [x, -r * 0.99, z, wheel] : undefined,
        )
      ];
    if (outerTire) {
      outerTire.center.sub(gear.home);
      gear.outerTire = outerTire;
    }
  }
  return parts;
}
