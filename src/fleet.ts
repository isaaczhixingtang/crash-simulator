import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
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
];
export const fleet = rows.map(
  ([name, l, w, d, n, stall, max, type, sweep], id) => ({
    id,
    name,
    l,
    w,
    r: d / 2,
    n,
    stall,
    max,
    type,
    sweep,
  }),
);
export type Plane = (typeof fleet)[number];
export function batch(root: T.Group) {
  const gs: T.BufferGeometry[] = [];
  root.updateMatrixWorld();
  root.traverse((m) => {
    if (m instanceof T.Mesh) {
      const g = m.geometry.index
        ? m.geometry.toNonIndexed()
        : m.geometry.clone();
      g.deleteAttribute("uv");
      g.applyMatrix4(m.matrixWorld);
      const c = m.material.color,
        a = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
      g.setAttribute("color", new T.BufferAttribute(a, 3));
      gs.push(g);
      m.geometry.dispose();
      m.material.dispose();
    }
  });
  const geo = mergeGeometries(gs)!;
  const mesh = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
  );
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
  ) {
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: c }));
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
  ) {
    return put(new T.BoxGeometry(a, b, d), c, x, y, z);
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
  ) {
    const m = put(new T.CylinderGeometry(b, a, d, k), c, x, y, z);
    m.rotation.x = Math.PI / 2;
    return m;
  }
  return { box, tube, put };
}
export function model(p: Plane) {
  const { l, w, r, n, id, sweep } = p,
    jet = p.type === "Military" && id !== 12,
    prop = [13, 17, 18, 21].includes(id),
    small = id === 17 || id === 18,
    high = [13, 14, 15, 17].includes(id),
    rear = [12, 19, 20].includes(id),
    delta = id === 7;
  const white =
      p.type === "Military"
        ? 0x8799a7
        : id === 13 || id === 14
          ? 0x77828a
          : 0xf5f8ff,
    blue = jet ? 0x344553 : [0x1244ad, 0x00868e, 0xb62032, 0x184578][id % 4],
    dark = 0x102335,
    metal = 0x98aabb;
  const parts = [] as {
    mesh: ReturnType<typeof batch>;
    home: T.Vector3;
    kind: string;
    parent: number;
    side: number;
    radius: number;
    hp: number;
    vel: T.Vector3;
    spin: T.Vector3;
    loose: boolean;
    heat: number;
  }[];
  let group = new T.Group();
  function finish(kind: string, parent: number, side = 0) {
    const mesh = batch(group),
      g = mesh.geometry;
    g.computeBoundingBox();
    const bounds = g.boundingBox!,
      home = bounds.getCenter(new V()),
      size = bounds.getSize(new V());
    g.translate(-home.x, -home.y, -home.z);
    mesh.position.copy(home);
    parts.push({
      mesh,
      home,
      kind,
      parent,
      side,
      radius: Math.min(size.x, size.y, size.z) / 2,
      hp: 1,
      vel: new V(),
      spin: new V(),
      loose: false,
      heat: 0,
    });
    group = new T.Group();
    return parts.length - 1;
  }
  const tools = () => builder(group);
  const sections = [
    [-0.13, 0.14],
    [-0.5, -0.32],
    [-0.32, -0.13],
    [0.14, 0.33],
    [0.33, 0.5],
  ];
  function profile(t: number) {
    return t < -0.36
      ? Math.sqrt(Math.max(0.002, 1 - ((t + 0.36) / 0.14) ** 2))
      : t > 0.29
        ? 1 - (t - 0.29) * 4.5
        : 1;
  }
  for (const [i, [a, b]] of sections.entries()) {
    const { tube, box, put } = tools();
    const count = i === 1 ? 16 : 6;
    for (let j = 0; j < count; j++) {
      const t = a + ((b - a) * j) / count,
        u = t + (b - a) / count;
      tube(
        white,
        0,
        Math.max(0, t - 0.29) * r * 2,
        (l * (t + u)) / 2,
        profile(t) * r,
        profile(u) * r,
        l * (u - t) + 0.002,
      );
    }
    if (i === 1) {
      if (jet || small) {
        const canopy = put(
          new T.SphereGeometry(1, 32, 16),
          dark,
          0,
          r * (jet ? 0.85 : 0.46),
          -l * 0.411,
        );
        canopy.scale.set(
          r * 0.89,
          r * (jet ? 0.63 : 0.213),
          l * (jet ? 0.098 : 0.057),
        );
      } else {
        for (const side of [-1, 1])
          for (let j = 0; j < 3; j++) {
            const panel = new T.PlaneGeometry(1, 1, 6, 3),
              a = panel.attributes.position;
            for (let k = 0; k < a.count; k++) {
              const t = (j + 0.05 + (a.getX(k) + 0.5) * 0.9) / 3,
                y = 0.32 + (a.getY(k) + 0.5) * 0.31;
              const angle = t * 1.27,
                radial = Math.sqrt(1 - y * y) * 1.012;
              a.setXYZ(
                k,
                side * r * radial * Math.sin(angle),
                r * y,
                l * (-0.36 - 0.14 * radial * Math.cos(angle)),
              );
            }

            panel.computeVertexNormals();
            put(panel, dark, 0, 0, 0);
            if (side === 1) {
              const ix = panel.index!;
              for (let k = 0; k < ix.count; k += 3) {
                const a = ix.getX(k);
                ix.setX(k, ix.getX(k + 2));
                ix.setX(k + 2, a);
              }
              panel.computeVertexNormals();
            }
          }
      }
    }
    if (id === 2 && i <= 2) {
      const hump = put(
        new T.SphereGeometry(1, 32, 16),
        white,
        0,
        r * 0.64,
        -l * 0.29,
      );
      hump.scale.set(0.86 * r, 0.83 * r, 0.164 * l);
    }
    for (const s of [-1, 1]) {
      if (p.type === "Cargo" && i === 2) {
        box(metal, s * r, 0, -0.223 * l, 0.03 * r, 1.16 * r, 0.112 * l);
        box(white, s * 1.02 * r, 0, -0.223 * l, 0.02 * r, 1.07 * r, 0.109 * l);
        for (let j = 0; j < 3; j++)
          box(
            dark,
            s * 1.04 * r,
            -0.37 * r,
            0.023 * l * j - 0.256 * l,
            0.02 * r,
            0.044 * r,
            0.013 * l,
          );
      }
      if (!jet && id !== 12) {
        for (let j = 0; j < (id === 3 ? 2 : 1); j++) {
          const y = j ? 0.55 : 0.13;
          for (
            let t = -0.345;
            t < 0.312;
            t += (r * (small || id === 21 ? 0.99 : rear ? 0.75 : 0.33)) / l
          )
            if (t >= a && t < b && p.type !== "Cargo") {
              const m = put(
                new T.SphereGeometry(1, 10, 8),
                dark,
                s * r * Math.sqrt(1 - y * y),
                r * y,
                l * t,
              );
              m.scale.set(
                0.04 * r,
                (small ? 0.35 : 0.12) * r,
                (small ? 0.42 : rear ? 0.18 : 0.082) * r,
              );
            }
        }
        const start = Math.max(a, -0.36),
          end = Math.min(b, 0.3);
        if (end > start)
          for (const [y, h, c] of [
            [-0.24, 0.13, blue],
            [-0.35, 0.038, 0xf67123],
          ])
            box(
              c,
              s * r * Math.sqrt(1 - y * y),
              y * r,
              (l * (start + end)) / 2,
              r * 0.04,
              h * r,
              l * (end - start),
            );
        for (const t of [-0.313, 0.265])
          if (t > a && t < b && !small) {
            box(metal, s * r, 0, t * l, 0.03 * r, r * 1.02, r * 0.5);
            box(white, s * 1.02 * r, 0, t * l, 0.025 * r, r * 0.96, r * 0.44);
            box(
              dark,
              s * 1.04 * r,
              0.18 * r,
              t * l,
              0.02 * r,
              0.19 * r,
              0.15 * r,
            );
          }
      }
    }
    finish(
      i === 0 ? "core" : i === 1 ? "nose" : i === 4 ? "tail" : "hull",
      [-1, 2, 0, 0, 3][i],
    );
  }
  function foil(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    chord: number,
    end: number,
    color: number,
    vertical = false,
  ) {
    const g = new T.BoxGeometry(
      vertical ? 0.14 * r : 1,
      vertical ? 1 : 0.16 * r,
      1,
    );
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const f = (vertical ? a.getY(i) : a.getX(i)) + 0.5;
      a.setXYZ(
        i,
        vertical ? a.getX(i) : dx * f,
        vertical ? dy * f : a.getY(i) + dy * f,
        dz * f + a.getZ(i) * (chord + (end - chord) * f),
      );
    }
    if (dx < 0 && !vertical) {
      const index = g.index!;
      for (let i = 0; i < index.count; i += 3) {
        const first = index.getX(i);
        index.setX(i, index.getX(i + 2));
        index.setX(i + 2, first);
      }
    }
    g.computeVertexNormals();
    tools().put(g, color, x, y, z);
  }
  const wy = high ? 0.7 * r : jet ? 0 : -0.55 * r;
  for (const s of [-1, 1]) {
    let parent = 0;
    const chord = (f: number) =>
      l *
      ((delta ? 0.64 : jet ? 0.43 : small ? 0.22 : 0.207) * (1 - f) +
        0.045 * f);
    const pos = (f: number) =>
      l * ((delta ? -0.04 : -0.035) + sweep * f * 0.62);
    for (let j = 0; j < 3; j++) {
      const f = j / 3;
      foil(
        (s * w * f) / 2,
        wy + f * r,
        pos(f),
        (s * w) / 6,
        r / 3,
        pos(f + 1 / 3) - pos(f),
        chord(f),
        chord(f + 1 / 3),
        j === 0 ? white : 0xc6d2de,
      );
      foil(
        (s * w * f) / 2,
        wy + f * r + 0.09 * r,
        pos(f) + chord(f) * 0.34,
        (s * w) / 6,
        r / 3,
        pos(f + 1 / 3) - pos(f) + (chord(f + 1 / 3) - chord(f)) * 0.34,
        0.032 * r,
        0.032 * r,
        metal,
      );
      if (j === 2 && !jet && !prop && !delta && id !== 12)
        foil(
          (s * w) / 2,
          wy + r,
          pos(1),
          0,
          r * 1.34,
          r * 0.64,
          chord(1),
          r * 0.29,
          blue,
          true,
        );
      if (j === 2) {
        const { put } = tools();
        put(
          new T.SphereGeometry(0.065 * r, 8, 6),
          s < 0 ? 0xe42522 : 0x17b571,
          s * w * 0.5,
          wy + r,
          pos(1) - chord(1) * 0.4,
        );
      }
      if (j === 0 && jet) {
        foil(
          s * r * 0.55,
          wy,
          -l * 0.128,
          s * w * 0.107,
          0.1 * r,
          0.101 * l,
          0.34 * l,
          0.205 * l,
          white,
        );
      }
      if (j === 0 && id === 17) {
        const strut = tools().box(
          metal,
          s * w * 0.112,
          0.1 * r,
          0,
          0.07 * r,
          Math.hypot(w * 0.16, 1.6 * r),
          0.1 * r,
        );
        strut.rotation.z = -s * Math.atan2(w * 0.16, 1.6 * r);
      }
      parent = finish("wing", parent, s);
    }
    const twin = [9, 10, 11, 12, 15].includes(id),
      ty = [14, 19, 20].includes(id) ? r * 3.1 : r * 0.39;
    foil(
      0,
      ty,
      l * 0.401,
      s * w * 0.191,
      r * 0.39,
      l * 0.07,
      l * 0.123,
      l * 0.035,
      white,
    );
    finish("stabilizer", 4, s);
    if (s === 1 || twin) {
      const x = twin ? s * w * 0.115 : 0,
        h = twin ? 2.2 * r : 3.45 * r;
      foil(
        x,
        r * 0.31,
        l * 0.393,
        0,
        h,
        0.104 * l,
        0.164 * l,
        0.055 * l,
        blue,
        true,
      );
      for (const k of [-1, 1])
        for (const j of [0, 1])
          foil(
            x + k * r * 0.074,
            r * 0.31 + h * (0.4 + j * 0.14),
            l * (0.421 + j * 0.015),
            0,
            h * 0.08,
            l * 0.019,
            l * 0.092,
            l * 0.083,
            j ? white : 0xff7525,
            true,
          );
      finish("fin", 4, s);
    }
    if (n === 1 && s === 1) continue;
    for (let k = 0; k < Math.ceil(n / 2); k++) {
      const f = 0.327 + 0.237 * k,
        x = small
          ? 0
          : jet
            ? s * (n === 1 ? 0 : 0.69 * r)
            : rear
              ? s * r * 1.46
              : (s * w * f) / 2,
        y = small
          ? 0
          : jet
            ? -0.28 * r
            : rear
              ? 0.36 * r
              : wy - r * 0.69 + f * r,
        z = small
          ? -0.48 * l
          : jet
            ? 0.375 * l
            : rear
              ? 0.29 * l
              : pos(f) - 0.11 * l;
      const { tube, box } = tools(),
        a =
          r *
          (small
            ? 0.6
            : jet
              ? 0.63
              : rear
                ? 0.46
                : prop
                  ? 0.39
                  : n >= 4
                    ? 0.49
                    : 0.635);
      if (jet) {
        tube(0x596876, x, y, 0.14 * l, a * 1.22, a, 0.47 * l);
        const intakeX = n === 1 ? 0 : s * r * 0.92;
        box(metal, intakeX, -0.59 * r, -0.118 * l, 1.15 * r, r, 0.18 * l);
        box(
          dark,
          intakeX,
          -0.59 * r,
          -0.209 * l,
          0.98 * r,
          0.81 * r,
          0.012 * l,
        );
      }
      if (!jet && !small)
        box(metal, x, y + a * 0.68, z + 0.65 * a, 0.24 * a, 1.58 * a, 2.4 * a);
      tube(jet ? metal : blue, x, y, z, a, a * 0.87, 2.42 * a);
      tube(metal, x, y, z - 1.2 * a, a * 0.98, a, 0.17 * a);
      tube(dark, x, y, z - 1.3 * a, a * 0.88, a * 0.88, 0.04 * a);
      tube(metal, x, y, z + 1.46 * a, 0.78 * a, 0.46 * a, 0.65 * a);
      tube(dark, x, y, z + 1.81 * a, 0.37 * a, 0.37 * a, 0.06 * a);
      for (let b = 0; b < (prop ? 4 : 22); b++) {
        const t = (b * Math.PI * 2) / (prop ? 4 : 22),
          d = prop ? 1.3 : 0.49;
        box(
          prop ? dark : 0x475769,
          x + Math.sin(t) * a * d,
          y + Math.cos(t) * a * d,
          z - a * 1.34,
          0.067 * a,
          d * 1.53 * a,
          0.064 * a,
        ).rotation.z = -t;
      }
      tube(metal, x, y, z - 1.42 * a, 0.09 * a, 0.24 * a, 0.25 * a);
      finish(
        "engine",
        jet
          ? 3
          : rear
            ? 3
            : small
              ? 1
              : parts.findIndex((q) => q.side === s && q.kind === "wing") +
                Math.floor(f * 3),
        s,
      );
    }
  }
  for (const s of [0, 1, -1]) {
    const { tube, box } = tools(),
      x = s * r * 1.75,
      z = l * (s ? 0.069 : -0.32);
    box(metal, x, -1.45 * r, z, r * 0.135, r * 2.19, 0.14 * r);
    for (const b of [-1, 1])
      for (let j = 0; j < (s && l > 45 ? 2 : 1); j++) {
        const m = tube(
          0x19212a,
          x + b * r * 0.13,
          -2.42 * r,
          z + j * r * 0.6,
          0.28 * r,
          0.28 * r,
          r * 0.22,
          16,
        );
        m.rotation.y = Math.PI / 2;
        tube(
          metal,
          x + b * r * 0.25,
          -2.42 * r,
          z + j * r * 0.6,
          0.13 * r,
          0.13 * r,
          r * 0.022,
          12,
        ).rotation.y = Math.PI / 2;
      }
    finish("gear", s ? 0 : 2, s);
  }
  return parts;
}
