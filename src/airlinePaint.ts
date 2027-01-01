import type { Airline } from "./airlines";
import type { Livery, PaintLayer } from "./livery";

type Context = CanvasRenderingContext2D;
const white = "#ffffff",
  red = "#df1735",
  blue = "#133777";

export function drawAirline(
  ctx: Context,
  airline: Airline,
  paint: Livery,
  layer: PaintLayer,
  aircraft: number,
) {
  const { primary, accent } = paint;
  if (layer === "body") {
    // Each half runs from crown to keel. Keep the lettering upright on both sides.
    for (const reverse of [false, true]) {
      ctx.save();
      if (reverse) {
        ctx.translate(0, 512);
        ctx.scale(1, -1);
      }
      const path = (color: string, d: string) => {
        ctx.fillStyle = color;
        ctx.fill(new Path2D(d));
      };
      const band = (color: string, y: number, height: number) => {
        ctx.fillStyle = color;
        ctx.fillRect(0, y, 2048, height);
      };
      switch (airline.style) {
        case "wrap":
          path(primary, "M1480 0 H2048 V256 H1840 Q1620 180 1480 0");
          path(accent, "M1440 0 H1480 Q1620 180 1840 256 Q1600 190 1440 0");
          break;
        case "sweep":
          path(primary, "M0 185 Q1400 202 1840 0 H2048 V100 Q1400 235 0 202");
          path(accent, "M0 206 Q1450 240 2048 110 V143 Q1400 245 0 212");
          break;
        case "line":
          band(airline.ink, 132, 14);
          band(airline.ink, 151, 5);
          break;
        case "ribbon":
          band(primary, 107, 50);
          band(accent, 101, 6);
          band(accent, 157, 7);
          if (airline.id === "SQ") band(accent, 139, 8);
          break;
        case "sky":
          band(white, 143, 113);
          if (airline.id === "CX") band("#b5dadd", 136, 23);
          else if (airline.id !== "QR") band(blue, 140, 4);
          break;
        case "belly":
          band(primary, 166, 90);
          if (["FR", "RJ", "AM", "BR", "VN"].includes(airline.id))
            band(accent, 159, 7);
          break;
        case "red":
          band(red, 163, 93);
          band(accent, 157, 6);
          break;
      }
      const title = airline.title;
      const width = Math.min(720, Math.max(270, title.length * 45));
      // Start behind the 747 hump and above the A380 upper window row.
      const start = aircraft === 2 ? 690 : 322;
      ctx.translate(reverse ? start + width : start, aircraft === 3 ? 66 : 93);
      if (aircraft === 3) ctx.scale(1, 0.76);
      if (reverse) ctx.scale(-1, 1);
      ctx.fillStyle = airline.ink;
      ctx.font = `900 64px ${["EK", "SQ", "QR", "BA"].includes(airline.id) ? "Georgia,serif" : "Arial,sans-serif"}`;
      ctx.scale(width / ctx.measureText(title).width, 1);
      ctx.fillText(title, 0, 0);
      ctx.restore();
    }
  } else if (layer.startsWith("fin:")) {
    // The fin UV wraps around both faces. Undo the sweep and approximate
    // the chord's cosine mapping, leaving text readable from either side.
    for (const face of [0, 1]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(face * 256, 0, 256, 512);
      ctx.clip();
      ctx.translate(face * 256, 0);
      ctx.scale(2.56, 5.12);
      ctx.fillStyle = primary;
      ctx.fillRect(0, 0, 100, 100);
      const flip =
        face === 0 &&
        (/^[A-Z]/.test(airline.mark) ||
          ["tap", "klm", "jal"].includes(airline.mark));
      if (face === 1 || flip) {
        ctx.translate(100, 0);
        ctx.scale(-1, 1);
      }
      ctx.translate(50, 45);
      ctx.transform(0.72, 0, flip ? -0.58 : 0.58, 0.68, 0, 0);
      ctx.translate(-50, -50);
      emblem(ctx, airline.mark, primary, accent);
      ctx.restore();
    }
  }
}

function emblem(c: Context, mark: string, bg: string, ink: string) {
  function shape(d: string, color = ink) {
    c.fillStyle = color;
    c.fill(new Path2D(d), "evenodd");
  }
  function disk(x: number, y: number, r: number, color = ink) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  function repeat(count: number, draw: (i: number) => void) {
    c.save();
    c.translate(50, 50);
    for (let i = 0; i < count; i++) {
      draw(i);
      c.rotate((Math.PI * 2) / count);
    }
    c.restore();
  }
  function label(text: string, color = ink, y = 66) {
    c.font = "italic 900 48px Arial";
    c.textAlign = "center";
    c.fillStyle = color;
    c.fillText(text, 50, y, 96);
  }
  switch (mark) {
    case "roo":
      shape(
        "M-25 12 Q8 44 35 43 Q52 25 66 36 L77 19 L73 9 L84 15 L96 20 L90 24 L84 24 Q82 47 73 52 L89 75 L74 70 L62 58 L44 66 L66 82 L41 78 L27 60 L39 52 Q5 48 -25 12",
      );
      break;
    case "singapore":
      shape(
        "M5 79 L43 79 L89 9 L84 35 L56 88 H0 Z M13 70 H37 L77 10 L68 38 L42 76 H7 Z M19 61 H31 L64 11 L57 34 L35 67 H14 Z M62 88 L89 42 L83 67 L74 80 H96 L86 88 Z",
      );
      break;
    case "maple":
      shape(
        "M50 1 L60 22 L69 17 L65 44 L81 30 L83 39 L98 36 L92 54 L98 58 L71 77 L74 84 L53 81 L53 99 H47 V81 L26 84 L29 77 L2 58 L8 54 L2 36 L17 39 L19 30 L35 44 L31 17 L40 22 Z",
      );
      break;
    case "cross":
      shape("M36 5H64V36H95V64H64V95H36V64H5V36H36Z");
      break;
    case "brush":
      shape("M-4 61 Q48 44 101 14 Q72 37 53 48 L86 88 L39 55Z");
      break;
    case "delta":
      shape("M-30 64 L48 -25 L130 64 L49 37Z M-30 70 L49 45 L125 70 L48 96Z");
      break;
    case "emirates":
      shape("M-160 115 L230 -80 V200 H-160Z", white);
      shape("M-160 150 L230 -45 V200 H-160Z", "#141414");
      shape("M-160 185 L230 -10 V200 H-160Z");
      break;
    case "france":
      shape(
        "M-80 170 L53 -40 H84 L-49 170Z M-40 170 L93 -40 H121 L-12 170Z",
        blue,
      );
      shape("M-4 170 L129 -40 H159 L26 170Z");
      break;
    case "union":
      shape(
        "M-100 0 Q58 95 180 -30 L180 10 Q50 132 -100 35Z M-40 150 L110 -30 L145 -30 L-5 150Z",
        white,
      );
      shape(
        "M-100 7 Q58 102 180 -23 L180 0 Q50 120 -100 26Z M-30 150 L120 -30 H136 L-14 150Z",
      );
      break;
    case "usa":
      for (let i = -2; i < 8; i++)
        shape(`M-10 ${i * 22}h180v13h-180Z`, i % 2 ? white : ink);
      shape("M-100 -80 H30 L62 130 H-100Z", bg);
      break;
    case "wave":
    case "southwest":
    case "ethiopia":
    case "flag":
    case "italy":
    case "africa":
      shape(
        "M-100 58 Q54 109 160 -60 V180 H-100Z",
        mark === "italy" ? white : ink,
      );
      shape(
        "M-100 87 Q54 138 160 -31 V180 H-100Z",
        mark === "flag" ? "#068758" : mark === "wave" ? white : red,
      );
      if (mark === "africa") {
        shape("M-20 0 L52 52 L-20 106Z", "#ffbf11");
        shape("M-20 12 L37 52 L-20 91Z", "#171717");
      }
      break;
    case "klm":
      for (let i = 0; i < 4; i++) disk(20 + i * 20, 31, 8);
      shape("M13 42H87V51H13Z M46 0H54V7H62V14H54V21H46V14H38V7H46Z");
      label("KLM", ink, 89);
      break;
    case "yin":
      disk(50, 50, 45);
      shape("M5 50 C5 20 50 20 50 50 S95 80 95 50 A45 45 0 0 1 5 50", blue);
      break;
    case "koru":
      shape(
        "M-15 92 Q9 23 50 20 C114 16 110 94 60 88 C21 84 39 39 63 54 C44 58 57 83 73 69 C94 45 53 20 29 59 L6 98 Z",
      );
      break;
    case "globe":
      disk(50, 50, 54);
      for (let i = -2; i <= 2; i++) {
        c.strokeStyle = bg;
        c.lineWidth = 4;
        c.beginPath();
        c.ellipse(50, 50, 12 + Math.abs(i) * 15, 54, 0.48, 0, Math.PI * 2);
        c.stroke();
        shape(`M-5 ${48 + i * 17}h110v3H-5Z`, bg);
      }
      break;
    case "jal":
      disk(50, 50, 46);
      shape(
        "M5 17 Q30 52 45 48 L57 23 L73 26 L62 30 L57 50 Q80 40 96 12 L78 63 L24 63Z",
        white,
      );
      c.scale(1, 0.51);
      label("JAL", white, 165);
      break;
    case "stork":
    case "moon":
    case "crane":
      disk(50, 50, 48);
      disk(
        mark === "moon" ? 62 : 50,
        mark === "moon" ? 40 : 50,
        mark === "moon" ? 39 : 43,
        bg,
      );
      if (mark !== "moon")
        shape("M3 38 L29 41 L26 26 L76 55 L94 49 Q75 71 57 63 L30 46Z");
      break;
    case "dots":
    case "mosaic":
    case "squares":
      for (let i = 0; i < 9; i++) {
        const x = 19 + (i % 3) * 30,
          y = 19 + Math.floor(i / 3) * 30;
        if (mark === "dots") disk(x, y, 11);
        else if (mark === "mosaic" || i % 2 === 0)
          shape(
            `M${x - 14} ${y - 14}h28v28h-28Z`,
            mark === "mosaic" ? [red, ink, "#ffca12", "#50bb56"][i % 4] : ink,
          );
      }
      break;
    case "flower":
    case "clover":
    case "sun":
    case "rays":
    case "lotus":
      if (mark === "rays") shape("M-10 110 L85 -30 H160 V160Z", red);
      if (mark === "lotus") {
        for (let i = -2; i <= 2; i++)
          shape(
            `M50 90 Q${20 + 18 * i} 65 ${50 + 24 * i} ${6 + Math.abs(i) * 17} Q${80 + 18 * i} 65 50 90`,
          );
        break;
      }
      repeat(mark === "flower" ? 5 : mark === "clover" ? 3 : 12, () => {
        if (mark === "flower" || mark === "clover") disk(0, -25, 20);
        else shape("M-6 -18L0 -52L6 -18Z");
      });
      disk(
        50,
        50,
        mark === "flower" ? 9 : 18,
        mark === "flower" ? "#ffbf34" : ink,
      );
      break;
    case "star":
    case "david":
      shape(
        mark === "star"
          ? "M50 2L80 93L2 37H98L20 93Z"
          : "M50 2L95 80H5Z M50 98L5 20H95Z",
      );
      break;
    case "cedar":
    case "palm":
      shape("M50 0L78 35H64L90 54H72L99 74H56V96H44V74H1L28 54H10L36 35H22Z");
      break;
    case "oryx":
    case "horse":
      shape("M93 0L50 40L83 3L38 41L16 67L29 73L49 64Q46 79 21 95H86L62 48Z");
      break;
    case "vista":
      shape("M-15 100 L61 0 H115 L49 100Z M17 85L65 13H92L45 85Z");
      break;
    case "facets":
      repeat(6, (i) =>
        shape(
          "M0 0L-55 -96H55Z",
          [ink, "#e6ba67", "#9a6235", "#f8eecd", "#765338", "#dcb06b"][i],
        ),
      );
      break;
    case "tap":
      label("TAP", ink);
      break;
    case "crown":
      shape("M6 22L29 48L50 12L71 48L94 22L82 74H18Z M19 81H81V89H19Z");
      break;
    case "arrow":
    case "wing":
      shape("M0 25L98 50L0 75L29 51Z");
      break;
    case "horus":
      shape("M5 46Q3 19 38 24Q63 15 98 35L77 87L48 69L59 47L36 36L14 36Z");
      disk(34, 30, 5, white);
      shape("M45 38L12 98L54 48Z", "#248aca");
      break;
    case "harp":
      shape("M2 27Q41 47 88 6Q74 46 90 83L75 88L26 50Z M34 46L75 30L73 78Z");
      for (let i = 0; i < 4; i++)
        shape(`M${43 + i * 8} 35v${22 + i * 6}h3V35Z`);
      break;
    case "peacock":
      shape("M8 28Q25 36 16 62Q38 51 97 0Q82 57 23 75Z");
      shape("M22 77Q61 64 98 36Q79 77 22 85Z", red);
      shape("M22 88Q62 81 95 68Q72 96 22 96Z", "#ff9c24");
      break;
    case "gull":
    case "bird":
    case "eagle":
    case "swallow":
    case "phoenix":
    case "kite":
      shape("M-5 23 Q32 28 49 53 Q64 18 107 9 Q71 33 52 79 Q28 45 -5 23");
      if (mark === "swallow" || mark === "kite")
        shape("M6 85L41 55L85 75L48 69Z", blue);
      break;
    default:
      label(mark);
  }
}
