import * as T from "three";
import type { Case } from "./history";
// Project the titles onto the curved forward shell and the emblem onto the fin.
export function markings(
  c: Case,
  tail: boolean,
  mesh: T.Mesh,
  point: (u: number, v: number, side: number) => T.Vector3,
) {
  if (typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width = tail ? 384 : 1024;
  canvas.height = tail ? 384 : 160;
  const ctx = canvas.getContext("2d")!;
  const [base, primary, accent] = c.paint.map(
    (x) => "#" + x.toString(16).padStart(6, "0"),
  );
  const title = c.flight.slice(0, c.flight.lastIndexOf(" "));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (!tail) {
    ctx.font = "bold 115px Arial";
    ctx.fillStyle =
      base === "#ffffff" ||
      (parseInt(base.slice(1, 3), 16) > 180 && c.id !== 29)
        ? primary
        : "#fff";
    ctx.fillText(title.toUpperCase(), 512, 80, 990);
  } else {
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, 384, 384);
    const stripe = (y: number, color: string, w = 62) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(384, y - 165);
      ctx.lineTo(384, y - 165 + w);
      ctx.lineTo(0, y + w);
      ctx.fill();
    };
    const disc = (color: string, r = 94) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(192, 185, r, 0, 7);
      ctx.fill();
    };
    if ([1, 2, 3, 4, 6, 11, 14, 15, 16, 17, 23, 28].includes(c.id)) {
      stripe(250, base, 95);
      stripe(316, accent, 86);
      if (title === "Southwest") stripe(398, "#ffbd37", 50);
      if (c.id === 3) stripe(208, "#151719", 48);
    } else if (c.id === 0) {
      for (let i = 0; i < 5; i++) stripe(207 + i * 33, "white", 16);
      ctx.fillStyle = primary;
      ctx.fillRect(80, 111, 103, 86);
    } else if (c.id === 8) {
      disc("#fff", 135);
      ctx.fillStyle = primary;
      ctx.font = "175px Arial";
      ctx.fillText("✡", 192, 190);
    } else if (c.id === 10) {
      disc(accent);
      ctx.fillStyle = "#184a9e";
      ctx.beginPath();
      ctx.arc(192, 185, 94, 0, Math.PI);
      ctx.fill();
    } else if (c.id === 19 || c.id === 20 || c.id === 5 || c.id === 26) {
      for (let i = 0; i < 12; i++) {
        ctx.save();
        ctx.translate(192, 192);
        ctx.rotate((i * Math.PI) / 6);
        ctx.fillStyle = i % 2 ? base : accent;
        ctx.beginPath();
        ctx.ellipse(0, -76, 23, 75, 0, 0, 7);
        ctx.fill();
        ctx.restore();
      }
      disc(primary, 34);
    } else {
      const code = [
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "JAL",
        "",
        "CAL",
        "",
        "",
        "ups",
        "N",
        "",
        "",
        "",
        "",
        "AA",
        "",
        "",
        "TK",
        "P",
        "",
        "Lion",
        "BM",
        "",
        "TAM",
        "",
        "AirAsia",
        "PIA",
        "LH",
        "KLM",
        "ET",
        "Lion",
        "TWA",
        "CAL",
        "Flash",
      ][c.id];
      disc(c.id === 12 || c.id === 31 ? accent : base, 119);
      ctx.fillStyle = primary;
      ctx.font = "italic bold 100px Arial";
      ctx.fillText(title === "Pan Am" ? "PAN AM" : code, 192, 192, 213);
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  for (const side of [-1, 1]) {
    const g = new T.PlaneGeometry(1, 1, 32, 12),
      a = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < a.count; i++) {
      const p = point(
        side === 1 ? 1 - uv.getX(i) : uv.getX(i),
        uv.getY(i),
        side,
      ).sub(mesh.position);
      a.setXYZ(i, p.x, p.y, p.z);
    }
    g.computeVertexNormals();
    mesh.add(
      new T.Mesh(
        g,
        new T.MeshBasicMaterial({ map, side: T.DoubleSide, alphaTest: 0.4 }),
      ),
    );
  }
}
