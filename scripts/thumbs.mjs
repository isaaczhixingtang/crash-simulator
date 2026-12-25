import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const page = await b.newPage();
page.on("pageerror", console.error);
await page.goto("http://localhost:5173");
const images = await page.evaluate(async () => {
  const T = await import("/node_modules/three/build/three.module.js");
  const { model, fleet } = await import("/src/fleet.ts"),
    { sky, world } = await import("/src/world.ts");
  const r = new T.WebGLRenderer({ alpha: true, antialias: true }),
    c = new T.PerspectiveCamera(44, 2, 0.1, 7000);
  r.setSize(480, 240);
  const out = {};
  for (let i = 0; i < 5; i++) {
    const s = new T.Scene();
    sky(s);
    s.add(world(i).root);
    c.position.set(
      ...[
        [38, 43, 200],
        [180, 228, 120],
        [320, 323, 380],
        [320, 170, 455],
        [81, 84, -192],
      ][i],
    );
    c.lookAt(
      ...[
        [-40, 0, -80],
        [0, 73, -340],
        [-100, 60, -180],
        [190, 0, -10],
        [0, 13, -420],
      ][i],
    );
    r.render(s, c);
    out["map" + i + ".jpg"] = r.domElement.toDataURL("image/jpeg", 0.94);
  }
  r.setSize(280, 140);
  for (const p of fleet) {
    const s = new T.Scene(),
      sun = new T.DirectionalLight(0xffffff, 2.3);
    sun.position.set(4, 10, -4);
    s.add(
      sun,
      new T.HemisphereLight(0xffffff, 0x9faece, 1.8),
      ...model(p)
        .filter((q) => q.kind !== "gear")
        .map((q) => q.mesh),
    );
    c.position.set(0.84, 0.45, -0.44).multiplyScalar(Math.max(p.l, p.w * 0.83));
    c.lookAt(0, 0, 0);
    r.render(s, c);
    out["plane" + p.id + ".png"] = r.domElement.toDataURL();
  }
  return out;
});
for (const [name, data] of Object.entries(images))
  writeFileSync("public/" + name, Buffer.from(data.split(",")[1], "base64"));
await b.close();
