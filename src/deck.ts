import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Plane } from "./fleet";
import { crowd, figure, stations } from "./occupants";
import type { Deck } from "./interior";

// Paint the instrument faces once, in a single texture for the active aircraft.
function fascia(p: Plane, d: Deck) {
  const canvas = document.createElement("canvas");
  canvas.width = 3072;
  canvas.height = 640;
  const c = canvas.getContext("2d")!;
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const disc = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  const label = (
    x: number,
    y: number,
    text: string,
    size = 16,
    color = "#edead6",
  ) => {
    c.fillStyle = color;
    c.font = "bold " + size + "px monospace";
    c.textAlign = "center";
    c.fillText(text, x, y);
  };
  const face = "#" + d.panel.toString(16).padStart(6, "0");
  rect(0, 0, 3072, 640, face);
  for (let i = 0; i < 80000; i++)
    rect((i * 211) % 3072, (i * i * 17) % 641, 2, 2, "#ffffff08");
  const n = d.solo
    ? [3, 5, 4, 3, 3][p.id - 8]
    : d.screens || Math.round(d.width * 9);
  const span = 2880 / n;
  for (let i = 0; i < n; i++) {
    const x = 96 + (i + 0.5) * span;
    c.save();
    c.translate(x, 315);
    if (
      !d.screens ||
      (p.id === 9 && i !== 2) ||
      ((p.id === 8 || p.id === 12) && i === 1)
    ) {
      const r = Math.min(92, span * 0.44);
      if (d.solo) c.scale(2.6, 1);
      for (let j = -1; j <= 1; j++) {
        c.save();
        c.translate(0, j * r * 2.08);
        disc(0, 0, r, "#1a2023");
        disc(0, 0, r * 0.94, "#889193");
        disc(0, 0, r * 0.9, "#11161b");
        if (i % 4 === 1 && !j) {
          c.save();
          c.beginPath();
          c.arc(0, 0, r * 0.72, 0, 7);
          c.clip();
          rect(-r, -r, 2 * r, r, "#3880b3");
          rect(-r, 0, 2 * r, r, "#955534");
          rect(-r, -2, 2 * r, 4, "white");
          c.restore();
        }
        for (let k = 0; k < 40; k++) {
          c.rotate(Math.PI / 20);
          rect(-1, -r * 0.85, 2, k % 4 ? 5 : 12, "white");
          if (k % 4 === 0) label(0, -r * 0.58, String(k / 4), r * 0.18);
        }
        c.rotate(i * 2 + j + p.id);
        rect(-2, -r * 0.76, 4, r, "#fffde7");
        disc(0, 0, 7, "#888");
        c.restore();
      }
    } else {
      const w = Math.min(span - 26, d.solo ? 880 : 510);
      rect(-w / 2 - 10, -231, w + 20, 462, "#11161a");
      rect(-w / 2, -222, w, 444, "#343c40");
      rect(-w / 2 + 17, -200, w - 34, 400, "#050e17");
      c.save();
      c.scale((w - 42) / 400, 0.96);
      if (d.solo && (i !== 1 || p.id !== 10)) {
        const green = p.id === 10 ? "#60e6ff" : "#60ff84";
        c.strokeStyle = green;
        c.lineWidth = 2;
        for (let k = 1; k <= 4; k++) {
          c.beginPath();
          c.arc(0, 106, k * 65, Math.PI * 1.17, Math.PI * 1.83);
          c.stroke();
        }
        for (let k = -3; k <= 3; k++) {
          c.beginPath();
          c.moveTo(0, 106);
          c.lineTo(k * 55, -122);
          c.stroke();
        }
        label(
          0,
          -172,
          i % 2 ? "NAV   135   TAC" : "RDR   040   NORM",
          21,
          green,
        );
        label(0, 156, "STBY    1.0    20 NM", 19, green);
        label(34, -59, "◇", 26, green);
      } else if (i === 0 || i === n - 1) {
        rect(-130, -156, 260, 158, "#2388d7");
        rect(-130, 2, 260, 145, "#97552f");
        rect(-130, -2, 260, 4, "white");
        for (let j = -6; j <= 6; j++) {
          rect(j % 2 ? -18 : -37, j * 19, j % 2 ? 36 : 74, 2, "white");
          if (j % 2 === 0) label(54, j * 19 + 6, String(Math.abs(j * 5)));
        }
        for (const s of [-1, 1]) {
          rect(s * 161 - 28, -148, 56, 296, "#425365");
          for (let j = -4; j <= 4; j++)
            label(
              s * 161,
              6 + j * 34,
              String((s < 0 ? 240 : 350) - 10 * j),
              19,
            );
          rect(s * 161 - 34, -17, 68, 34, "black");
          label(s * 161, 8, s < 0 ? "240" : "350", 23, "#80ff75");
          rect(s * 85 - 33, -3, 66, 7, "#ffdb3a");
        }
        label(0, -171, "SPD   |   LNAV   |   ALT", 19, "#73ff8f");
      } else if (i === 1 || i === n - 2) {
        for (let j = 1; j < 5; j++) {
          c.strokeStyle = "#95adb7";
          c.beginPath();
          c.arc(0, 134, j * 77, Math.PI, Math.PI * 2);
          c.stroke();
        }
        for (let j = -7; j < 8; j++) {
          c.save();
          c.translate(0, 134);
          c.rotate(j * 0.086);
          rect(-1, -310, 2, 12, "white");
          if (!(j % 2)) label(0, -315, String(180 + j * 5));
          c.restore();
        }
        c.strokeStyle = "#ff58fb";
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(0, 134);
        c.lineTo(-54, -41);
        c.lineTo(41, -180);
        c.stroke();
        label(-54, -50, "◇  DME", 16, "#71e9ff");
        label(0, 135, "▲", 28);
        label(0, 186, "HDG   180   MAG", 19, "#85ffd1");
      } else {
        for (const s of [-1, 1])
          for (let j = 0; j < 3; j++) {
            disc(s * 91, -126 + 116 * j, 49, "#53666b");
            disc(s * 91, -126 + 116 * j, 45, "#132429");
            label(
              s * 91,
              -119 + 116 * j,
              ["89.6", "645", "97.1"][j],
              23,
              "#70ff97",
            );
            label(0, -120 + 116 * j, ["N1", "EGT", "N2"][j], 18);
          }
        label(0, 183, "FUEL    L    /    R", 18, "#55ecfc");
      }
      c.restore();
      for (let j = -3; j <= 3; j++)
        for (const s of [-1, 1])
          rect(j * w * 0.12 - 10, s * 211 - 6, 20, 12, "#929b9c");
    }
    c.restore();
  }
  for (let j = 0; j < 24; j++) {
    const x = 64 + 128 * j;
    rect(x - 58, 556, 116, 70, "#20272b");
    label(x, 580, ["NAV", "COM", "ADF", "ALT", "VOR", "HDG"][j % 6]);
    label(x, 611, String(10800 + ((j * 175) % 2500)), 23, "#ffb453");
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Fold the scorched lining inward, leaving a narrow exposed metal edge.
// A local seed keeps the tear identical across camera and occupant rebuilds.
function tornLining({ half, back }: Pick<Deck, "half" | "back">) {
  const vertices: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  let seed = 71;
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  function strip(x: number, y: number, dx: number, dy: number) {
    const length = Math.hypot(dx, dy);
    const count = Math.ceil(length / 0.15);
    for (let i = 0; i <= count; i++) {
      const base = vertices.length / 3;
      function point(inset: number, depth: number, color: number) {
        vertices.push(
          x + (dx * i) / count - (dy * inset) / length,
          y + (dy * i) / count + (dx * inset) / length,
          back - depth,
        );
        colors.push(...new T.Color(color).toArray());
      }
      const fold = 0.08 + random() ** 2 * 0.37;
      const depth = random() * 0.54 - 0.26;
      point(0.046, 0.36 + random() * 0.72, 0x695546);
      point(0.06, 0.22, 0x201d1c);
      point(fold, depth, random() < 0.5 ? 0x443e39 : 0x282729);
      point(fold + 0.025, depth + 0.012, 0xb4b9b8);
      if (i)
        for (let j = base; j < base + 3; j++)
          indices.push(j - 4, j, j + 1, j - 4, j + 1, j - 3);
    }
  }
  strip(-half, 0, 2 * half, 0);
  strip(half, 0, 0, 2);
  strip(half, 2, -2 * half, 0);
  strip(-half, 2, 0, -2);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      flatShading: true,
    }),
  );
}

export function buildDeck(
  p: Plane,
  d: Deck,
  missing: Set<number> | null = new Set(),
) {
  const root = new T.Group(),
    deck = new T.Group();
  root.add(deck);
  const { width: w, solo, light, back, cloth, panel, seat, scale, cargo } = d;
  deck.scale.setScalar(scale);
  deck.position.set(0, d.floor, -d.station * p.l);
  const black = 0x171c21,
    metal = 0x87969d,
    trim = 0xd3d3c9,
    amber = 0xffad48;
  const dummy = new T.Object3D();
  type Instance = [T.Matrix4, number];
  const boxes: Instance[] = [],
    pads: Instance[] = [],
    knobs: Instance[] = [];
  let elevation = 0;
  function box(
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    h: number,
    color: number,
    rx = 0,
    ry = 0,
    rz = 0,
    list = boxes,
  ) {
    dummy.position.set(x, y + elevation, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(a, b, h);
    dummy.updateMatrix();
    list.push([dummy.matrix.clone(), color]);
  }
  function pad(
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    h: number,
    color: number,
    rx = 0,
    rz = 0,
  ) {
    box(x, y, z, a, b, h, color, rx, 0, rz, pads);
  }
  function wheel(x: number, y: number, z: number, r: number, color: number) {
    box(x, y, z, r, 0.04, r, color, Math.PI / 2, 0, 0, knobs);
  }
  let index = 0;
  function seatAt(x: number, z: number, width: number, pilot = false) {
    if (missing?.has(index++)) return;
    const top = pilot ? 1.32 : 1.16;
    box(x, 0.23, z, width * 0.7, 0.4, 0.34, black);
    pad(x, 0.45, z, width * 0.94, 0.15, 0.49, cloth);
    pad(x, 0.79, z + 0.18, width * 0.96, 0.72, 0.13, cloth, -0.09);
    pad(
      x,
      top - 0.1,
      z + 0.21,
      width * 0.76,
      0.24,
      0.15,
      pilot ? 0x33383d : cloth,
    );
    for (const s of [-1, 1]) {
      pad(x + s * width * 0.46, 0.64, z, 0.046, 0.055, 0.42, black);
      if (pilot)
        box(
          x + s * 0.12,
          0.88,
          z + 0.09,
          0.045,
          0.62,
          0.018,
          0x5c6061,
          -0.09,
          0,
          s * 0.12,
        );
    }
    if (!pilot) {
      pad(x, 0.84, z + 0.252, width * 0.79, 0.34, 0.026, 0x7e878b, -0.09);
      box(x, 0.98, z + 0.29, 0.08, 0.02, 0.02, metal);
    }
  }
  const roof = solo ? 1.57 : light ? 1.52 : 1.96;
  const end = light || solo ? back : 1.55;
  box(0, 0, (end - 1.4) / 2, w * 2, 0.08, end + 1.4, 0x252b33);
  box(0, roof, (end - 0.64) / 2, 2 * w, 0.065, end + 0.64, panel);
  box(0, 0.44, -0.99, 2 * w, 0.93, 0.49, panel);
  pad(0, 0.976, -0.953, 2 * w, 0.078, 0.61, black);
  box(0, 0.89, -0.702, 2 * w, 0.102, 0.121, panel);
  const display = new T.Mesh(
    new T.PlaneGeometry(w * 1.96, 0.425),
    new T.MeshBasicMaterial({ map: fascia(p, d) }),
  );
  display.position.set(0, 0.627, -0.733);
  deck.add(display);
  // Recessed annunciators, rotaries and engraved mode legends on the glare shield.
  const strip = document.createElement("canvas");
  strip.width = 4096;
  strip.height = 192;
  const ctx = strip.getContext("2d")!;
  const count = Math.round(w * (solo ? 15 : light ? 10 : d.screens ? 11 : 14));
  const step = strip.width / count;
  const modes = solo
    ? ["UHF", "IFF", "RDR", "TACAN", "NAV", "STBY"]
    : light
      ? ["FUEL", "VAC", "ALT", "RPM", "NAV", "COM"]
      : d.control === "side"
        ? [
            "FD",
            "LS",
            "CSTR",
            "WPT",
            "SPD",
            "HDG",
            "ALT",
            "V/S",
            "AP 1",
            "AP 2",
          ]
        : [
            "COURSE",
            "FD",
            "VOR",
            "IAS / MACH",
            "HEADING",
            "ALTITUDE",
            "VERT SPEED",
            "CMD",
            "APP",
          ];
  for (let i = 0; i < count; i++) {
    const x = i * step;
    const g = ctx.createLinearGradient(0, 0, 0, 192);
    g.addColorStop(0, "#161b1e");
    g.addColorStop(0.46, "#4d5353");
    g.addColorStop(1, "#262a2c");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, step, 192);
    ctx.strokeStyle = "#15191e";
    ctx.strokeRect(x + 2, 3, step - 4, 187);
    ctx.textAlign = "center";
    ctx.fillStyle = "#e8e2cb";
    ctx.font = "bold 21px monospace";
    ctx.fillText(modes[i % modes.length], x + step / 2, 28);
    ctx.fillStyle = "#0c1112";
    ctx.fillRect(x + step * 0.12, 38, step * 0.76, 47);
    ctx.font = "37px monospace";
    ctx.fillStyle = d.control === "side" ? "#ffb854" : "#ffeed1";
    ctx.fillText(
      ["108.50", "042", "250", "180", "3000", "+000"][i % 6],
      x + step / 2,
      74,
    );
    for (let j = 0; j < 13; j++) {
      const a = (j * Math.PI) / 8 - 0.79;
      ctx.fillStyle = "#e8e1cb";
      ctx.fillRect(
        x + step / 2 - 2 - 48 * Math.cos(a),
        143 - 48 * Math.sin(a),
        4,
        5,
      );
    }
  }
  const map = new T.CanvasTexture(strip);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const modesPanel = new T.Mesh(
    new T.PlaneGeometry(w * 2, 0.101),
    new T.MeshBasicMaterial({ map }),
  );
  modesPanel.position.set(0, 0.89, -0.64);
  deck.add(modesPanel);
  for (let i = 0; i < count; i++) {
    const x = (((i + 0.5) / count) * 2 - 1) * w;
    wheel(x, 0.865, -0.632, 0.018, i % 3 ? black : metal);
    box(x + 0.061, 0.862, -0.638, 0.022, 0.006, 0.01, i % 4 ? 0x90cab6 : amber);
    box(x, 0.865, -0.609, 0.003, 0.018, 0.003, trim, 0, 0, i * 0.6);
  }
  // Individual windshield seals, grab handles and demister slots.
  for (let i = -9; i <= 9; i++)
    box(i * w * 0.099, 1.016, -1.057, w * 0.076, 0.004, 0.042, 0x080b0c);
  for (const s of [-1, 1]) {
    pad(s * (w - 0.082), 0.83, -0.32, 0.172, 0.18, 1.15, panel);
    for (let j = 0; j < 10; j++)
      box(
        s * (w - 0.075),
        0.935,
        -0.695 + j * 0.077,
        0.052,
        0.028,
        0.046,
        j === 3 ? amber : black,
      );
  }
  const rake = Math.atan2(0.57, roof - 1);
  for (const s of [-1, 1]) {
    box(s * w, 0.47, (end - 1.22) / 2, 0.07, 0.98, end + 1.22, panel);
    box(s * w, 1.245, 0.42, 0.078, 1.5, 0.086, black);
    box(
      s * w,
      1.35,
      (end + 0.43) / 2,
      0.073,
      1.25,
      Math.max(0.01, end - 0.42),
      panel,
    );
    pad(s * w, 0.962, -0.36, 0.12, 0.071, 1.65, black);
    if (!solo) {
      const post = w * (0.72 + d.post * 0.43);
      box(
        s * post,
        (roof + 1) / 2,
        -0.932,
        0.068,
        Math.hypot(0.57, roof - 1) + 0.08,
        0.082,
        black,
        rake,
        0,
        s * 0.14,
      );
      box(
        s * post,
        (roof + 1) / 2,
        -0.891,
        0.044,
        Math.hypot(0.57, roof - 1),
        0.048,
        panel,
        rake,
        0,
        s * 0.14,
      );
    }
    box(s * w, roof - 0.05, -0.09, 0.15, 0.13, 1.25, panel);
    if (solo && s === 1) continue;
    const x = s * seat;
    seatAt(x, 0, Math.min(0.49, w * 0.62), true);
    const stick = d.control === "stick" || d.control === "side";
    const cx = d.control === "side" ? (solo ? 1 : s) * (w - 0.145) : x;
    const z = d.control === "side" ? -0.235 : -0.47;
    pad(cx, 0.45, z, 0.064, 0.56, 0.071, black, -0.16);
    if (stick) {
      pad(cx, 0.747, z - 0.03, 0.068, 0.207, 0.084, black, 0.2);
      wheel(cx, 0.81, z + 0.016, 0.017, 0xb63525);
    } else {
      const v = d.control === "horn" ? 0.095 : 0.049;
      pad(x, 0.688, z, 0.13, 0.097, 0.11, black);
      for (const a of [-1, 1]) {
        pad(
          x + a * 0.102,
          0.686 + v * 0.33,
          z,
          0.197,
          0.038,
          0.042,
          black,
          0,
          a * v * 5,
        );
        pad(
          x + a * 0.185,
          0.755 + v * 0.35,
          z,
          0.043,
          0.144,
          0.049,
          black,
          0,
          -a * 0.16,
        );
        wheel(
          x + a * 0.184,
          0.81 + v * 0.35,
          z + 0.023,
          0.012,
          a === 1 ? metal : 0xca3827,
        );
      }
      box(x, 0.69, z + 0.06, 0.067, 0.036, 0.006, metal);
    }
  }
  if (solo && p.id !== 8) {
    // Segmented canopy bow.
    for (let i = -8; i <= 8; i++) {
      const angle = (i * Math.PI) / 16;
      box(
        (w - 0.035) * Math.sin(angle),
        1 + (roof - 1) * Math.cos(angle),
        -0.79,
        w * 0.216,
        0.043,
        0.057,
        black,
        0,
        0,
        -angle,
      );
    }
  }
  if (!solo && !light) {
    box(
      0,
      (roof + 1) / 2,
      -0.932,
      0.076,
      Math.hypot(0.57, roof - 1) + 0.04,
      0.084,
      black,
      rake,
    );
    box(
      0,
      (roof + 1) / 2,
      -0.891,
      0.049,
      Math.hypot(0.57, roof - 1),
      0.055,
      panel,
      rake,
    );
    box(0, roof - 0.087, -0.19, 0.68, 0.15, 1.14, black, -0.13);
    for (let i = -5; i <= 5; i++)
      for (let j = 0; j < 12; j++) {
        const z = -0.69 + j * 0.084;
        box(
          i * 0.055,
          roof - 0.17 + z * 0.13,
          z,
          0.037,
          0.035,
          0.04,
          (i + j) % 7 ? metal : amber,
        );
      }
  } else if (solo) {
    const combiner = new T.Mesh(
      new T.PlaneGeometry(0.305, 0.224),
      new T.MeshBasicMaterial({
        color: 0x68e2ae,
        transparent: true,
        opacity: 0.105,
        depthWrite: false,
      }),
    );
    combiner.position.set(0, 1.1, -0.68);
    combiner.rotation.x = -0.22;
    deck.add(combiner);
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++)
        box(s * 0.068, 1.09 + i * 0.034, -0.65, 0.042, 0.002, 0.003, 0x80fdab);
    for (const s of [-1, 1])
      box(s * 0.158, 1.1, -0.68, 0.012, 0.22, 0.018, black, -0.22);
  }
  if (light) {
    pad(
      0,
      0.895,
      -1.39,
      w * 1.67,
      0.21,
      0.74,
      p.id === 17 ? 0xcacbcc : 0x993028,
    );
    box(0, 1.48, -0.759, 0.035, 0.102, 0.22, black);
    box(0, 1.398, -0.855, 0.121, 0.092, 0.1, black);
    wheel(0, 1.398, -0.8, 0.038, metal);
  }
  if (!solo) {
    pad(0, 0.315, -0.26, Math.min(0.38, w * 0.36), 0.605, 0.94, panel);
    for (let i = 0; i < p.n; i++) {
      const x = (i - (p.n - 1) / 2) * 0.049;
      box(x, 0.665, -0.34, 0.018, 0.16, 0.025, metal, 0.36);
      pad(x, 0.746, -0.31, 0.046, 0.053, 0.083, black);
    }
    for (let i = -2; i <= 2; i++)
      for (let j = 0; j < 6; j++)
        box(
          i * 0.043,
          0.627,
          -0.194 + j * 0.054,
          0.032,
          0.018,
          0.035,
          (i + j) % 5 ? black : trim,
        );
  }
  const lining = cargo ? 0x747c78 : 0xc6c6bb;
  const stairs = d.stairs;
  if (stairs) {
    const { start, run, rise, half } = stairs;
    const count = 14,
      tread = run / count,
      step = rise / count;
    const top = Math.max(0, rise),
      bottom = Math.min(0, rise);
    const highZ = rise > 0 ? start + run : start;
    const lowZ = rise > 0 ? start : start + run;
    const mid = start + run / 2;
    for (let i = 0; i < count; i++) {
      const z = start + (i + 0.5) * tread,
        y = (i + 0.5) * step;
      box(0, y - 0.05, z, 2 * half, 0.18, tread, 0x394859);
      box(
        0,
        y + 0.043,
        z - Math.sign(rise) * (tread / 2 - 0.025),
        2 * half,
        0.009,
        0.045,
        0xf9d08a,
      );
    }
    box(0, bottom + 1, highZ, 2 * half, 2, 0.06, lining);
    box(0, top + 0.5, lowZ, 2 * half, 1, 0.05, trim);
    box(0, top + 1, lowZ, 2 * half, 0.06, 0.07, 0x70452f);
    for (const side of [-1, 1]) {
      const x = side * half;
      box(x, bottom + 1.08, mid, 0.06, 2.16, run, lining);
      for (let i = 0; i <= count; i += 2)
        box(x, top + 0.5, start + i * tread, 0.045, 1, 0.045, metal);
      box(x, top + 1, mid, 0.07, 0.06, run, 0x70452f);
      box(x, top + 0.48, mid, 0.025, 0.04, run, metal);
      for (const h of [0.2, 0.93])
        box(
          x - side * 0.07,
          rise / 2 + h,
          mid,
          0.055,
          0.055,
          Math.hypot(rise, run),
          h > 0.5 ? 0x70452f : metal,
          -Math.atan2(rise, run),
        );
    }
  }
  for (const cabin of [d, d.other]) {
    if (!cabin) continue;
    const { half, back } = cabin;
    elevation = (cabin.floor - d.floor) / scale;
    if (cabin === d.other) index = d.otherIndex;
    if (cabin.breached) {
      const tear = tornLining(cabin);
      tear.position.y = elevation;
      deck.add(tear);
      // Loose wiring trails from the broken overhead light channels.
      for (const side of [-1, 1]) {
        const x = side * half * 0.56;
        const drop = side === 1 ? 0.72 : 0.49;
        const cable = new T.CatmullRomCurve3([
          new T.Vector3(x, elevation + 2, back - 0.65),
          new T.Vector3(x, elevation + 1.87, back - 0.46),
          new T.Vector3(x - side * 0.16, elevation + 2 - drop, back - 0.23),
          new T.Vector3(x - side * 0.11, elevation + 1.9 - drop, back + 0.08),
        ]);
        deck.add(
          new T.Mesh(
            new T.TubeGeometry(cable, 16, 0.013, 6),
            new T.MeshStandardMaterial({
              color: side === 1 ? black : 0x873929,
            }),
          ),
        );
      }
    } else
      box(0, roof / 2, back, half * 2, d.other ? 2.12 : roof, 0.07, lining);
    if (!solo && !light) {
      if (cabin === d.other) box(0, 1, 1.55, half * 2, 2.1, 0.09, lining);
      else
        for (const s of [-1, 1]) {
          box((s * (half + 0.4)) / 2, 1, 1.55, half - 0.4, 2, 0.09, lining);
          box(s * 0.4, 1, 1.55, 0.04, 2, 0.13, metal);
        }
      const length = back - 1.55,
        mid = 1.55 + length / 2;
      const upper =
        stairs && (stairs.rise > 0 ? cabin === d.other : cabin === d);
      for (const y of [0, 2.04]) {
        const color = y ? lining : 0x353b45;
        if (!stairs || !!upper !== (y === 0)) {
          box(0, y, mid, half * 2, 0.08, length, color);
          continue;
        }
        const { start, run, half: edge } = stairs;
        const end = start + run;
        box(0, y, (1.55 + start) / 2, half * 2, 0.08, start - 1.55, color);
        box(0, y, (back + end) / 2, half * 2, 0.08, back - end, color);
        for (const side of [-1, 1])
          box(
            (side * (half + edge)) / 2,
            y,
            start + run / 2,
            half - edge,
            0.08,
            run,
            color,
          );
      }
      for (const s of [-1, 1]) {
        box(s * half, 0.5, mid, 0.08, 1, length, lining);
        box(s * half, 1.77, mid, 0.08, 0.6, length, lining);
        if (!cargo)
          pad(s * (half - 0.195), 1.839, mid, 0.41, 0.35, length, trim);
        box(s * half * 0.56, 1.98, mid, 0.085, 0.03, length, 0xfff0c2);
        const bays = Math.ceil(length / 0.8),
          bay = length / bays;
        for (let i = 0; i < bays; i++) {
          const z = 1.55 + bay * (i + 0.5);
          box(s * half, 1.235, z, 0.08, 0.51, cargo ? bay : bay - 0.31, lining);
          if (cargo) box(s * (half - 0.05), 1, z, 0.09, 2, 0.054, 0x343b40);
          else box(s * (half - 0.2), 1.665, z, 0.28, 0.009, 0.02, metal);
        }
      }
      for (const r of cabin.rows) {
        if (!cargo) seatAt(r.x, r.z, r.w);
        else {
          box(r.x, 0.105, r.z, r.w, 0.13, r.d, metal);
          pad(r.x, 0.774, r.z, r.w, 1.23, r.d, 0x907854);
          for (const f of [-0.32, 0, 0.32])
            box(r.x + r.w * f, 0.77, r.z, 0.046, 1.265, r.d + 0.008, 0xb5924b);
        }
      }
    } else for (const r of cabin.rows) seatAt(r.x, r.z, r.w);
  }
  function add(list: Instance[], geometry: T.BufferGeometry) {
    const pixels = new Uint8Array(128 * 128 * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      const grain = 210 + ((Math.imul(i >> 2, 2654435761) >>> 16) % 46);
      pixels.set([grain, grain, grain, 255], i);
    }
    const grain = new T.DataTexture(pixels, 128, 128);
    grain.wrapS = grain.wrapT = T.RepeatWrapping;
    grain.repeat.set(3, 3);
    grain.generateMipmaps = true;
    grain.minFilter = T.LinearMipmapLinearFilter;
    grain.needsUpdate = true;
    const mesh = new T.InstancedMesh(
      geometry,
      new T.MeshStandardMaterial({ roughness: 0.68, map: grain }),
      list.length,
    );
    list.forEach(([m, c], i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, new T.Color(c));
    });
    deck.add(mesh);
  }
  add(boxes, new T.BoxGeometry());
  add(pads, new RoundedBoxGeometry(1, 1, 1, 1, 0.14));
  add(knobs, new T.CylinderGeometry(1, 1, 1, 16));
  if (!missing) return root;
  const seats = stations(d);
  // Keep the camera clear of the captain's face and cull distant row groups.
  for (let start = 0; start < seats.length;) {
    const end =
      start === 0
        ? 1
        : start < 2
          ? 2
          : Math.min(
              start + 24,
              start < d.otherIndex ? d.otherIndex : seats.length,
            );
    const center = seats[start].z;
    const shapes = seats
      .slice(start, end)
      .flatMap(({ x, z, w, pilot, id, elevation }) => {
        if (missing.has(id)) return [];
        const offset = new T.Matrix4().makeTranslation(
          x,
          0.6 + elevation,
          z - center,
        );
        return figure(id, pilot, w).map((shape) => ({
          ...shape,
          matrix: shape.matrix.premultiply(offset),
        }));
      });
    if (shapes.length) {
      if (start) {
        const rows = new T.LOD();
        rows.position.z = center;
        rows.addLevel(crowd(shapes, true), 0);
        rows.addLevel(
          crowd(
            shapes.filter((s) => s.surface || s.bone === 0),
            false,
          ),
          8,
          0.1,
        );
        deck.add(rows);
      } else {
        // Keep arms and legs visible when looking down from the pilot seat.
        deck.add(
          crowd(
            shapes.filter((shape) => shape.bone >= 2),
            true,
          ),
        );
        const captain = crowd(
          shapes.filter((shape) => shape.bone < 2),
          true,
        );
        captain.name = "captain";
        deck.add(captain);
      }
    }
    start = end;
  }
  root.userData.missing = missing.size;
  return root;
}
