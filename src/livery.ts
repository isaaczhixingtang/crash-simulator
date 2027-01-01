import { byId } from "./airlines";
import { drawAirline } from "./airlinePaint";
import * as T from "three";

export const patterns = ["Factory", "None", "Stripe", "Sweep"] as const;
export type Pattern = (typeof patterns)[number];
type Point = [number, number];
export type PaintLayer =
  "body" | `wing:${number}` | `stabilizer:${number}` | `fin:${number}`;
export type Segment = { layer: PaintLayer; points: Point[] };
export type Stroke = { color: string; size: number; segments: Segment[] };
export type Livery = {
  airline?: string;
  base: string;
  primary: string;
  accent: string;
  pattern: Pattern;
  strokes: Stroke[];
};

export const presets: Record<string, Omit<Livery, "strokes">> = {
  "No livery": {
    base: "#f1f2f0",
    primary: "#f1f2f0",
    accent: "#f1f2f0",
    pattern: "None",
  },
  Classic: {
    base: "#e8edf1",
    primary: "#234480",
    accent: "#bc843d",
    pattern: "Stripe",
  },
  Ocean: {
    base: "#e5f5f4",
    primary: "#087c85",
    accent: "#52c9bf",
    pattern: "Sweep",
  },
  Sunset: {
    base: "#fff3e6",
    primary: "#d45432",
    accent: "#f4b547",
    pattern: "Stripe",
  },
  Stealth: {
    base: "#69757d",
    primary: "#303c49",
    accent: "#a2b0b6",
    pattern: "Sweep",
  },
  Blank: {
    base: "#f1f2f0",
    primary: "#295b92",
    accent: "#e49d37",
    pattern: "None",
  },
};

const color = /^#[0-9a-f]{6}$/i;

export function loadLivery(id: number): Livery | undefined {
  try {
    const stored = localStorage.getItem(`impact-livery-${id}`);
    if (!stored) return;
    const value = JSON.parse(stored) as Livery;
    if (
      ![value.base, value.primary, value.accent].every((c) => color.test(c)) ||
      !patterns.includes(value.pattern) ||
      !Array.isArray(value.strokes)
    )
      return;
    if (value.airline && !byId.has(value.airline)) delete value.airline;
    value.strokes = value.strokes.filter(
      (stroke) =>
        stroke &&
        color.test(stroke.color) &&
        stroke.size >= 0.01 &&
        stroke.size <= 0.15 &&
        Array.isArray(stroke.segments) &&
        stroke.segments.every(
          (segment) =>
            segment &&
            typeof segment.layer === "string" &&
            Array.isArray(segment.points) &&
            segment.points.every(
              (point: Point) =>
                Array.isArray(point) &&
                point.length === 2 &&
                point.every((n) => Number.isFinite(n) && n >= 0 && n <= 1),
            ),
        ),
    );
    return value;
  } catch {
    return undefined;
  }
}

export function saveLivery(id: number, value: Livery | undefined) {
  try {
    const key = `impact-livery-${id}`;
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export type LiveryLayer = NonNullable<ReturnType<typeof makeLayer>>;

export function makeLayer(value: Livery, layer: PaintLayer, aircraft: number) {
  if (typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  const w = (canvas.width = layer === "body" ? 2048 : 512);
  const h = (canvas.height = 512);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshStandardMaterial({
    map: texture,
    roughness: 0.46,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  function redraw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (
      layer === "body" &&
      (value.pattern === "Stripe" || value.pattern === "Sweep")
    ) {
      // The fuselage unwraps from the crown, around the belly, to the crown.
      for (const mirror of [false, true]) {
        ctx.save();
        if (mirror) {
          ctx.translate(0, h);
          ctx.scale(1, -1);
        }
        const sweep = value.pattern === "Sweep" ? 0.19 : 0;
        ctx.fillStyle = value.primary;
        ctx.beginPath();
        ctx.moveTo(0, h * 0.31);
        ctx.lineTo(w, h * (0.31 - sweep));
        ctx.lineTo(w, h * (0.41 - sweep));
        ctx.lineTo(0, h * 0.41);
        ctx.fill();
        ctx.strokeStyle = value.accent;
        ctx.lineWidth = h * 0.025;
        ctx.beginPath();
        ctx.moveTo(0, h * 0.43);
        ctx.lineTo(w, h * (0.43 - sweep));
        ctx.stroke();
        ctx.restore();
      }
    }
    const airline = value.airline && byId.get(value.airline);
    if (airline) drawAirline(ctx, airline, value, layer, aircraft);
    for (const stroke of value.strokes) {
      ctx.strokeStyle = ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.size * h;
      ctx.lineCap = ctx.lineJoin = "round";
      for (const segment of stroke.segments) {
        if (segment.layer !== layer || !segment.points.length) continue;
        // Repeat across the unwrap seam so a brush centered on it still covers both sides.
        const offsets =
          layer === "body"
            ? [
                [0, -h],
                [0, 0],
                [0, h],
              ]
            : [
                [-w, 0],
                [0, 0],
                [w, 0],
              ];
        for (const [dx, dy] of offsets) {
          const [[u, v], ...rest] = segment.points;
          const x = u * w + dx,
            y = (1 - v) * h + dy;
          ctx.beginPath();
          if (rest.length) {
            ctx.moveTo(x, y);
            for (const [u, v] of rest) ctx.lineTo(u * w + dx, (1 - v) * h + dy);
            ctx.stroke();
          } else {
            ctx.arc(x, y, ctx.lineWidth / 2, 0, 2 * Math.PI);
            ctx.fill();
          }
        }
      }
    }
    texture.needsUpdate = true;
  }
  redraw();
  return { layer, material, redraw };
}

export function attachLayer(
  layer: LiveryLayer,
  parent: T.Mesh,
  skin: T.BufferGeometry,
  columns: number,
  rows: number,
  uv: (u: number, v: number) => Point,
) {
  const geometry = new T.BufferGeometry();
  for (const name of ["position", "normal"]) {
    geometry.setAttribute(name, skin.getAttribute(name).clone());
  }
  geometry.setIndex(skin.getIndex()!.clone());
  geometry.translate(
    -parent.position.x,
    -parent.position.y,
    -parent.position.z,
  );
  const coordinates = [];
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column <= columns; column++)
      coordinates.push(...uv(column / columns, row / rows));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(coordinates, 2));
  const overlay = new T.Mesh(geometry, layer.material);
  overlay.userData.paintLayer = layer;
  parent.add(overlay);
}
