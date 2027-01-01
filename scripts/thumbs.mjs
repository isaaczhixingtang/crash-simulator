import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const page = await b.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
await page.goto(process.env.GAME_URL ?? "http://localhost:5173");
try {
  const mode = process.argv.includes("--maps-only")
    ? "maps"
    : process.argv.includes("--planes-only") ? "planes" : "all";
  const images = await page.evaluate(async (mode) => {
    const T = await import("/node_modules/three/build/three.module.js");
    const { model, fleet } = await import("/src/fleet.ts"),
      { sky, world, maps } = await import("/src/world.ts");
    const r = new T.WebGLRenderer({ alpha: true, antialias: true }),
      c = new T.PerspectiveCamera(44, 2, 0.1, 7000);
    r.setSize(480, 240);
    const out = {};
    for (let i = 0; mode !== "planes" && i < maps.length; i++) {
      const s = new T.Scene();
      sky(s);
      s.add(world(i).root);
      c.position.set(
        ...[
          [195, 152, 420],
          [180, 228, 120],
          [320, 323, 380],
          [200, 480, 370],
          [49, 28, 449],
        ][i],
      );
      c.lookAt(
        ...[
          [-40, 0, -80],
          [0, 73, -340],
          [-100, 60, -180],
          [50, 0, -555],
          [102, 2, 400],
        ][i],
      );
      r.render(s, c);
      out["map" + i + ".jpg"] = r.domElement.toDataURL("image/jpeg", 0.94);
    }
    r.setSize(560, 280);
    const camera = new T.OrthographicCamera(-1, 1, 0.5, -0.5, 0.1, 1200);
    for (const p of mode === "maps" ? [] : fleet) {
      const s = new T.Scene();
      const sun = new T.DirectionalLight(0xfff4e1, 2.05);
      sun.position.set(4, 8, -5);
      const parts = model(p);
      const meshes = parts
        .filter((q) => q.kind !== "gear")
        .map((q) => q.mesh);
      s.add(sun, new T.HemisphereLight(0xe2f0ff, 0x9a9da5, 1.32), ...meshes);
      camera.position.set(0.85, 0.34, -0.62).multiplyScalar(300);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      s.updateMatrixWorld(true);

      // Fit the actual silhouette in camera space so long fuselages and wide wings both fill the tile.
      const bounds = new T.Box3(),
        vertex = new T.Vector3();
      for (const mesh of meshes) {
        const view = camera.matrixWorldInverse
          .clone()
          .multiply(mesh.matrixWorld);
        const positions = mesh.geometry.attributes.position;
        for (let i = 0; i < positions.count; i++) {
          bounds.expandByPoint(
            vertex.fromBufferAttribute(positions, i).applyMatrix4(view),
          );
        }
      }
      const center = bounds.getCenter(new T.Vector3());
      const size = bounds.getSize(new T.Vector3());
      const halfHeight = Math.max(size.x / 4, size.y / 2) * 1.09;
      camera.left = center.x - 2 * halfHeight;
      camera.right = center.x + 2 * halfHeight;
      camera.top = center.y + halfHeight;
      camera.bottom = center.y - halfHeight;
      camera.updateProjectionMatrix();
      r.render(s, camera);
      out["plane" + p.id + ".png"] = r.domElement.toDataURL();
      for (const { mesh } of parts) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
    r.dispose();
    return out;
  }, mode);
  if (errors.length) throw new Error(errors.join("\n"));
  for (const [name, data] of Object.entries(images))
    writeFileSync("public/" + name, Buffer.from(data.split(",")[1], "base64"));
  console.log("Wrote", Object.keys(images).length, "thumbnails.");
} finally {
  await b.close();
}
